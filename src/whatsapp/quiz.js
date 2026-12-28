import {
  getAggregateVotesInPollMessage,
  updateMessageWithPollUpdate,
  proto
} from '@whiskeysockets/baileys';
import { getDatabasePool } from '../config/database.js';
import { generateAIReply } from '../ai/client.js';

const db = () => getDatabasePool();
const activePolls = new Map();
const questionTimers = new Map();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const DEFAULT_QUESTION_MINUTES = 5;

function encode(value) {
  if (value instanceof Uint8Array) return { __bytes: Array.from(value) };
  if (Array.isArray(value)) return value.map(encode);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k, encode(v)]));
  return value;
}
function decode(value) {
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value === 'object') {
    if (Array.isArray(value.__bytes)) return Uint8Array.from(value.__bytes);
    return Object.fromEntries(Object.entries(value).map(([k,v]) => [k, decode(v)]));
  }
  return value;
}
function restorePoll(row) {
  const data = decode(row.poll_data);
  if (!data?.key || !data?.message) return null;
  data.message = proto.Message.fromObject(data.message);
  return { quizId: row.quiz_id, questionId: row.id, poll: data };
}
function parseJson(text) {
  const cleaned = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  return JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned);
}

async function publishQuestion(sock, quizId, chatJid, questionId) {
  const result = await db().query(
    `SELECT qq.id,qq.question_text,qq.question_order,qq.poll_closes_at,
            array_agg(qo.option_text ORDER BY qo.option_order) AS options
     FROM quiz_questions qq JOIN quiz_options qo ON qo.question_id=qq.id
     WHERE qq.id=$1 GROUP BY qq.id`, [questionId]
  );
  if (!result.rowCount) throw new Error('Quiz question was not found.');
  const q = result.rows[0];
  const closesAt = new Date(Date.now() + DEFAULT_QUESTION_MINUTES * 60000);
  await sock.sendMessage(chatJid, {
    text: `📝 *Question ${q.question_order}*\nYou have ${DEFAULT_QUESTION_MINUTES} minutes to vote. Choose one option in the poll below.`
  });
  const sent = await sock.sendMessage(chatJid, {
    poll: { name: `Q${q.question_order}. ${q.question_text}`.slice(0,255), values: q.options, selectableCount: 1 }
  });
  if (!sent?.key?.id) throw new Error('WhatsApp did not return a poll message ID.');
  const pollData = encode({ key: sent.key, message: sent.message, messageTimestamp: sent.messageTimestamp });
  await db().query(
    'UPDATE quiz_questions SET poll_message_id=$1,poll_data=$2::jsonb,poll_opened_at=now(),poll_closes_at=$3,revealed_at=NULL WHERE id=$4',
    [sent.key.id, JSON.stringify(pollData), closesAt, questionId]
  );
  activePolls.set(sent.key.id, {
    quizId, questionId, poll: sent,
    closesAt: closesAt.toISOString(), chatJid
  });
  scheduleQuestion(sock, quizId, chatJid, questionId, closesAt);
  console.log(`Quiz ${quizId}: question ${q.question_order} published; voting closes at ${closesAt.toISOString()}.`);
}

function scheduleQuestion(sock, quizId, chatJid, questionId, closesAt) {
  const old = questionTimers.get(quizId);
  if (old) clearTimeout(old);
  const delay = Math.max(0, new Date(closesAt).getTime() - Date.now());
  const timer = setTimeout(() => revealAndAdvance(sock, quizId, chatJid, questionId)
    .catch(error => console.error('Quiz question progression failed:', error.message)), delay);
  timer.unref?.();
  questionTimers.set(quizId, timer);
}

async function revealAndAdvance(sock, quizId, chatJid, questionId) {
  const client = await db().connect();
  let q;
  try {
    await client.query('BEGIN');
    const lock = await client.query(
      `SELECT qq.id,qq.question_text,qq.explanation,qq.question_order,qq.quiz_id FROM quiz_questions qq JOIN quizzes q ON q.id=qq.quiz_id WHERE qq.id=$1 AND qq.revealed_at IS NULL AND q.status='open' FOR UPDATE OF qq`,
      [questionId]
    );
    if (!lock.rowCount) { await client.query('COMMIT'); return; }
    q = lock.rows[0];
    const correct = await client.query(
      'SELECT option_key,option_text FROM quiz_options WHERE question_id=$1 AND is_correct=true LIMIT 1',
      [questionId]
    );
    const totals = await client.query(
      `SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE qo.is_correct)::int AS correct
       FROM quiz_votes v JOIN quiz_options qo ON qo.id=v.option_id
       WHERE v.question_id=$1`, [questionId]
    );
    await client.query('UPDATE quiz_questions SET revealed_at=now() WHERE id=$1', [questionId]);
    q.correctKey = correct.rows[0]?.option_key || '—';
    q.correctText = correct.rows[0]?.option_text || 'Answer unavailable';
    q.votes = totals.rows[0];
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }

  await sock.sendMessage(chatJid, {
    text: `⏰ *Time is up for Question ${q.question_order}!*\n\n✅ *Correct answer: ${q.correctKey} — ${q.correctText}*\n\n💡 *Explanation:* ${q.explanation || 'This is the correct option based on the topic.'}\n\n📊 Votes recorded: ${q.votes.total}`
  });

  const next = await db().query(
    'SELECT id,question_order FROM quiz_questions WHERE quiz_id=$1 AND question_order>$2 ORDER BY question_order ASC LIMIT 1',
    [quizId, q.question_order]
  );
  if (next.rowCount) {
    await sleep(2500);
    await publishQuestion(sock, quizId, chatJid, next.rows[0].id);
    return;
  }
  await finishQuiz(sock, quizId, chatJid);
}

async function finishQuiz(sock, quizId, chatJid) {
  const result = await db().query(
    "UPDATE quizzes SET status='closed',updated_at=now() WHERE id=$1 AND status='open' RETURNING title",
    [quizId]
  );
  if (!result.rowCount) return;
  const scores = await db().query(
    `SELECT v.voter_jid,
       SUM(CASE WHEN o.is_correct THEN qq.points ELSE 0 END) AS score,
       COUNT(*) AS answered
     FROM quiz_votes v
     JOIN quiz_questions qq ON qq.id=v.question_id
     JOIN quiz_options o ON o.id=v.option_id
     WHERE qq.quiz_id=$1
     GROUP BY v.voter_jid
     ORDER BY score DESC,answered DESC
     LIMIT 20`, [quizId]
  );
  const total = await db().query('SELECT COUNT(*)::int AS count FROM quiz_questions WHERE quiz_id=$1',[quizId]);
  const lines = scores.rows.length
    ? scores.rows.map((r,i)=>`${i+1}. @${r.voter_jid.split('@')[0]} — ${Number(r.score)}/${Number(total.rows[0].count)} (${r.answered} answered)`)
    : ['No votes were recorded.'];
  await sock.sendMessage(chatJid, {
    text: `🏁 *Quiz completed: ${result.rows[0].title}*\n\n*Final leaderboard*\n${lines.join('\n')}`,
    mentions: scores.rows.map(r=>r.voter_jid)
  });
  for (const [id,entry] of activePolls) if (entry.quizId===quizId) activePolls.delete(id);
  const timer = questionTimers.get(quizId);
  if (timer) clearTimeout(timer);
  questionTimers.delete(quizId);
}

export async function createQuiz(sock, accountId, chatId, chatJid, prompt, options = {}) {
  const countMatch = prompt.match(/\b(\d{1,2})\s*(?:questions?|qns?)\b/i);
  const count = Math.min(20, Math.max(1, Number(countMatch?.[1] || 10)));
  const topic = prompt
    .replace(/^\s*(?:please\s+)?quiz\s+me\s+(?:on|about)\s*/i, '')
    .replace(/^.*?\b(?:create|make|set\s*up|prepare)\s+(?:a\s+)?quiz\s*(?:on|about|for)?\s*/i, '')
    .replace(/\b\d{1,2}\s*(?:questions?|qns?)\b/i, '').trim() || prompt;

  const raw = await generateAIReply(
    `Create a ${count}-question multiple-choice educational quiz about: ${topic}. Return ONLY valid JSON with shape {"title":"...","description":"...","questions":[{"question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"..."}]}. Exactly ${count} questions, exactly four distinct options each, correctIndex integer 0-3. Explanations must briefly teach why the correct answer is right. Make questions accurate, age-appropriate, and non-repetitive. Do not include markdown.`,
    [],
    { systemPrompt: 'You are a careful educational assessment author. Output valid JSON only.', timeoutMs: 60000, maxTokens: 5000, signal: options.signal }
  );
  const quiz = parseJson(raw);
  if (!Array.isArray(quiz.questions) || quiz.questions.length !== count) throw new Error('AI did not return the requested number of questions.');
  for (const q of quiz.questions) {
    if (typeof q.question !== 'string' || !Array.isArray(q.options) || q.options.length !== 4 ||
        new Set(q.options.map(x => String(x).trim())).size !== 4 ||
        !Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 3) {
      throw new Error('AI returned an invalid question or answer set.');
    }
    q.options = q.options.map(x => String(x).trim().slice(0,100));
    q.question = q.question.trim().slice(0,220);
    q.explanation = String(q.explanation || '').trim().slice(0,700);
  }

  const client = await db().connect();
  let quizId;
  const questions = [];
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      "INSERT INTO quizzes (title,description,chat_id,status,opens_at,closes_at,settings) VALUES ($1,$2,$3,'open',now(),now()+($4::text || ' minutes')::interval,$5::jsonb) RETURNING id",
      [String(quiz.title || topic).slice(0,200),quiz.description || null,chatId,count*DEFAULT_QUESTION_MINUTES,
       JSON.stringify({question_count:count,minutes_per_question:DEFAULT_QUESTION_MINUTES,source:'whatsapp',sequential:true})]
    );
    quizId = inserted.rows[0].id;
    for (let i=0;i<quiz.questions.length;i++) {
      const q = quiz.questions[i];
      const qr = await client.query(
        'INSERT INTO quiz_questions (quiz_id,question_text,explanation,question_order,points) VALUES ($1,$2,$3,$4,1) RETURNING id',
        [quizId,q.question,q.explanation,i+1]
      );
      const questionId = qr.rows[0].id;
      questions.push({id:questionId,order:i+1});
      for (let j=0;j<4;j++) {
        await client.query(
          'INSERT INTO quiz_options (question_id,option_text,option_key,is_correct,option_order) VALUES ($1,$2,$3,$4,$5)',
          [questionId,q.options[j],String.fromCharCode(65+j),j===q.correctIndex,j+1]
        );
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }

  await sock.sendMessage(chatJid, {
    text: `📚 *${quiz.title || topic}*\n${quiz.description || 'Your GMST AI interactive quiz is starting!'}\n\n📝 ${count} questions • 4 options per question\n⏱️ Each question stays open for 5 minutes.\n📣 After each question, I will reveal the correct answer and explain it before sending the next one.\n\nLet's begin!`
  });
  try {
    await publishQuestion(sock,quizId,chatJid,questions[0].id);
  } catch (error) {
    await db().query("UPDATE quizzes SET status='cancelled',updated_at=now() WHERE id=$1",[quizId]);
    throw error;
  }
  console.log(`Quiz ${quizId} started in sequential mode with ${count} questions.`);
}


export async function cancelActiveQuiz(sock, chatId, chatJid) {
  const result = await db().query(
    "UPDATE quizzes SET status='cancelled',updated_at=now() WHERE chat_id=$1 AND status='open' RETURNING id,title",
    [chatId]
  );
  for (const quiz of result.rows) {
    const timer = questionTimers.get(quiz.id);
    if (timer) clearTimeout(timer);
    questionTimers.delete(quiz.id);
    for (const [messageId, entry] of activePolls) {
      if (entry.quizId === quiz.id) activePolls.delete(messageId);
    }
  }
  if (result.rowCount) {
    await sock.sendMessage(chatJid, {
      text: result.rows.length === 1
        ? `⏹️ Quiz cancelled: *${result.rows[0].title}*. Voting and scoring for this quiz have stopped.`
        : `⏹️ Cancelled ${result.rowCount} active quizzes in this chat. Voting and scoring have stopped.`
    });
    return true;
  }
  return false;
}

export async function handleQuizPollUpdates(sock, updates) {
  for (const { key, update } of updates || []) {
    const entry = activePolls.get(key?.id);
    if (!entry || !update?.pollUpdates?.length) continue;
    if (Date.now() >= new Date(entry.closesAt).getTime()) continue;
    try {
      for (const vote of update.pollUpdates) updateMessageWithPollUpdate(entry.poll,vote);
      const aggregates = getAggregateVotesInPollMessage(entry.poll,sock.user?.id) || [];
      const client = await db().connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM quiz_votes WHERE question_id=$1',[entry.questionId]);
        for (const group of aggregates) {
          const option = await client.query(
            'SELECT id FROM quiz_options WHERE question_id=$1 AND option_text=$2',
            [entry.questionId,group.name]
          );
          if (!option.rowCount) continue;
          for (const voter of group.voters || []) {
            await client.query(
              'INSERT INTO quiz_votes (question_id,option_id,voter_jid,poll_vote_id) VALUES ($1,$2,$3,$4) ON CONFLICT (question_id,voter_jid) DO UPDATE SET option_id=EXCLUDED.option_id,poll_vote_id=EXCLUDED.poll_vote_id,voted_at=now()',
              [entry.questionId,option.rows[0].id,voter,key.id]
            );
          }
        }
        await client.query(
          'UPDATE quiz_questions SET poll_data=$1::jsonb WHERE id=$2',
          [JSON.stringify(encode(entry.poll)),entry.questionId]
        );
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    } catch (error) { console.error('Quiz vote processing failed:',error.message); }
  }
}

export async function resumeActiveQuizzes(sock) {
  const result = await db().query(
    `SELECT q.id AS quiz_id,c.whatsapp_chat_jid,qq.id,qq.poll_data,qq.poll_closes_at
     FROM quizzes q JOIN chats c ON c.id=q.chat_id
     JOIN quiz_questions qq ON qq.quiz_id=q.id
     WHERE q.status='open' AND qq.poll_message_id IS NOT NULL AND qq.revealed_at IS NULL`
  );
  for (const row of result.rows) {
    const entry = restorePoll(row);
    if (!entry?.poll?.key?.id) continue;
    entry.closesAt = row.poll_closes_at;
    entry.chatJid = row.whatsapp_chat_jid;
    activePolls.set(entry.poll.key.id,entry);
    scheduleQuestion(sock,row.quiz_id,row.whatsapp_chat_jid,row.id,row.poll_closes_at);
  }
}
