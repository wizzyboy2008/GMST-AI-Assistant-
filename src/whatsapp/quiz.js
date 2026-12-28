import {
  getAggregateVotesInPollMessage,
  updateMessageWithPollUpdate,
  proto
} from '@whiskeysockets/baileys';
import { getDatabasePool } from '../config/database.js';
import { generateAIReply } from '../ai/client.js';

const db = () => getDatabasePool();
const activePolls = new Map();
const closeTimers = new Map();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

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
function scheduleClose(sock, quizId, chatJid, closesAt) {
  clearTimeout(closeTimers.get(quizId));
  const delay = Math.max(0, new Date(closesAt).getTime() - Date.now());
  const timer = setTimeout(() => closeQuiz(sock, quizId, chatJid).catch(e => console.error('Quiz close failed:', e.message)), delay);
  timer.unref?.();
  closeTimers.set(quizId, timer);
}

export async function createQuiz(sock, accountId, chatId, chatJid, prompt) {
  const countMatch = prompt.match(/\b(\d{1,2})\s*(?:questions?|qns?)\b/i);
  const count = Math.min(20, Math.max(1, Number(countMatch?.[1] || 10)));
  const durationMatch = prompt.match(/\b(\d{1,3})\s*(?:minutes?|mins?)\b/i);
  const durationMinutes = Math.min(180, Math.max(5, Number(durationMatch?.[1] || 30)));
  const topic = prompt
    .replace(/^.*?\b(?:create|make|set\s*up|prepare)\s+(?:a\s+)?quiz\s*(?:on|about|for)?\s*/i, '')
    .replace(/\b\d{1,2}\s*(?:questions?|qns?)\b/i, '').trim() || prompt;

  const raw = await generateAIReply(
    `Create a ${count}-question multiple-choice educational quiz about: ${topic}. Return ONLY valid JSON with shape {"title":"...","description":"...","questions":[{"question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"..."}]}. Exactly ${count} questions, exactly four distinct options each, correctIndex integer 0-3. Make questions accurate, clear, age-appropriate, and non-repetitive. Do not include markdown.`,
    [],
    { systemPrompt: 'You are a careful educational assessment author. Output valid JSON only.', timeoutMs: 60000, maxTokens: 5000 }
  );
  const quiz = parseJson(raw);
  if (!Array.isArray(quiz.questions) || quiz.questions.length !== count) throw new Error('AI did not return the requested number of questions.');
  for (const q of quiz.questions) {
    if (typeof q.question !== 'string' || !Array.isArray(q.options) || q.options.length !== 4 ||
        new Set(q.options.map(x => String(x).trim())).size !== 4 ||
        !Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 3) {
      throw new Error('AI returned an invalid question or answer set.');
    }
    q.options = q.options.map(x => String(x).trim().slice(0, 100));
    q.question = q.question.trim().slice(0, 220);
  }

  const closesAt = new Date(Date.now() + durationMinutes * 60000);
  const client = await db().connect();
  let quizId;
  let questions = [];
  try {
    await client.query('BEGIN');
    const inserted = await client.query(
      "INSERT INTO quizzes (title,description,chat_id,status,opens_at,closes_at,settings) VALUES ($1,$2,$3,'open',now(),$4,$5::jsonb) RETURNING id",
      [String(quiz.title || topic).slice(0,200), quiz.description || null, chatId, closesAt, JSON.stringify({ question_count: count, duration_minutes: durationMinutes, source: 'whatsapp' })]
    );
    quizId = inserted.rows[0].id;
    for (let i=0;i<quiz.questions.length;i++) {
      const q = quiz.questions[i];
      const qr = await client.query(
        'INSERT INTO quiz_questions (quiz_id,question_text,explanation,question_order,points) VALUES ($1,$2,$3,$4,1) RETURNING id',
        [quizId,q.question,q.explanation || null,i+1]
      );
      const questionId = qr.rows[0].id;
      questions.push({ id: questionId, ...q, order: i+1 });
      for (let j=0;j<4;j++) {
        await client.query(
          'INSERT INTO quiz_options (question_id,option_text,option_key,is_correct,option_order) VALUES ($1,$2,$3,$4,$5)',
          [questionId,q.options[j],String.fromCharCode(65+j),j===q.correctIndex,j+1]
        );
      }
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally { client.release(); }

  await sock.sendMessage(chatJid, { text: `📚 *${quiz.title || topic}*\n${quiz.description || 'Your GMST AI quiz is starting now.'}\n\n📝 ${count} questions • 4 options each\n⏳ Voting closes in ${durationMinutes} minutes.\n\nSelect one answer in each WhatsApp poll. Your score will be shared when the quiz closes.` });
  let sentCount = 0;
  for (const q of questions) {
    try {
      const sent = await sock.sendMessage(chatJid, {
        poll: { name: `Q${q.order}. ${q.question}`.slice(0,255), values: q.options, selectableCount: 1 }
      });
      if (!sent?.key?.id) throw new Error('WhatsApp did not return a poll message ID.');
      const pollData = encode({ key: sent.key, message: sent.message, messageTimestamp: sent.messageTimestamp });
      await db().query('UPDATE quiz_questions SET poll_message_id=$1,poll_data=$2::jsonb WHERE id=$3',
        [sent.key.id, JSON.stringify(pollData), q.id]);
      activePolls.set(sent.key.id, { quizId, questionId: q.id, poll: sent });
      sentCount++;
      await sleep(1200);
    } catch (e) {
      console.error('Quiz poll send failed:', e.message);
    }
  }
  if (sentCount !== count) {
    await db().query("UPDATE quizzes SET status='cancelled',updated_at=now() WHERE id=$1", [quizId]);
    await sock.sendMessage(chatJid, { text: `⚠️ I could publish only ${sentCount} of ${count} polls. This quiz has been cancelled; please try again.` });
    throw new Error(`Only ${sentCount} of ${count} quiz polls were published.`);
  }
  scheduleClose(sock, quizId, chatJid, closesAt);
  console.log(`Quiz ${quizId} published: ${sentCount} native polls.`);
}

export async function handleQuizPollUpdates(sock, updates) {
  for (const { key, update } of updates || []) {
    const pollId = key?.id;
    const entry = activePolls.get(pollId);
    if (!entry || !update?.pollUpdates?.length) continue;
    try {
      for (const vote of update.pollUpdates) updateMessageWithPollUpdate(entry.poll, vote);
      const aggregates = getAggregateVotesInPollMessage(entry.poll, sock.user?.id) || [];
      const client = await db().connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM quiz_votes WHERE question_id=$1', [entry.questionId]);
        for (const group of aggregates) {
          const option = await client.query(
            'SELECT id FROM quiz_options WHERE question_id=$1 AND option_text=$2',
            [entry.questionId, group.name]
          );
          if (!option.rowCount) continue;
          for (const voter of group.voters || []) {
            await client.query(
              'INSERT INTO quiz_votes (question_id,option_id,voter_jid,poll_vote_id) VALUES ($1,$2,$3,$4) ON CONFLICT (question_id,voter_jid) DO UPDATE SET option_id=EXCLUDED.option_id,poll_vote_id=EXCLUDED.poll_vote_id,voted_at=now()',
              [entry.questionId,option.rows[0].id,voter,pollId]
            );
          }
        }
        await client.query('UPDATE quiz_questions SET poll_data=$1::jsonb WHERE id=$2',
          [JSON.stringify(encode(entry.poll)),entry.questionId]);
        await client.query('COMMIT');
      } catch (e) { await client.query('ROLLBACK'); throw e; }
      finally { client.release(); }
    } catch (e) { console.error('Quiz vote processing failed:', e.message); }
  }
}

export async function resumeActiveQuizzes(sock) {
  const result = await db().query(
    "SELECT q.id AS quiz_id,q.closes_at,c.whatsapp_chat_jid,qq.id,qq.poll_data FROM quizzes q JOIN chats c ON c.id=q.chat_id JOIN quiz_questions qq ON qq.quiz_id=q.id WHERE q.status='open' AND qq.poll_message_id IS NOT NULL"
  );
  const byQuiz = new Map();
  for (const row of result.rows) {
    const entry = restorePoll(row);
    if (entry) activePolls.set(row.poll_data?.key?.id || JSON.parse(JSON.stringify(row.poll_data)).key?.id, entry);
    if (!byQuiz.has(row.quiz_id)) byQuiz.set(row.quiz_id, { closesAt: row.closes_at, jid: row.whatsapp_chat_jid });
  }
  for (const [id, info] of byQuiz) scheduleClose(sock,id,info.jid,info.closesAt);
}

async function closeQuiz(sock, quizId, chatJid) {
  const result = await db().query("UPDATE quizzes SET status='closed',updated_at=now() WHERE id=$1 AND status='open' RETURNING title", [quizId]);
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
    text: `🏁 *Quiz closed: ${result.rows[0].title}*\n\n*Scores*\n${lines.join('\n')}`,
    mentions: scores.rows.map(r=>r.voter_jid)
  });
  for (const [id,entry] of activePolls) if (entry.quizId===quizId) activePolls.delete(id);
  closeTimers.delete(quizId);
}
