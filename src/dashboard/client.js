(function(){
window.__gmstDashboardBooted=true;
const $=id=>document.getElementById(id);let token='';let current='overview';let selectedChat=null;let selectedGroup=null;let selectedGroupData=null;
function showApp(){$('app').classList.remove('hidden')}
async function api(path,method,body){const headers={};if(body!==undefined)headers['Content-Type']='application/json';const r=await fetch(path,{method:method||'GET',credentials:'same-origin',headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});const d=await r.json().catch(()=>({error:'Unreadable server response'}));if(!r.ok)throw new Error(d.error||'Request failed');return d}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function table(headers,rows){if(!rows.length)return '<div class="empty">No records yet.</div>';return '<div class="tablewrap"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'}
function setHead(title,sub){$('pageTitle').textContent=title;$('pageSub').textContent=sub}
async function load(){
try{
if(current==='overview'){
const s=await api('/api/dashboard/summary');$('sideState').textContent='WhatsApp: '+s.whatsapp.state;setHead('Overview','Live operational snapshot of your GMST assistant.');
$('content').innerHTML='<div class="cards">'+[['WhatsApp chats',s.chats],['Groups',s.groups],['Contacts',s.contacts],['Messages',s.messages],['Quizzes',s.quizzes],['Scheduled jobs',s.jobs],['Active groups',s.activeGroups],['WhatsApp',s.whatsapp.state]].map(x=>'<div class="card"><div class="k">'+x[0]+'</div><div class="v">'+esc(x[1])+'</div></div>').join('')+'</div><section class="section"><div class="notice">Phase B core operations are connected to live Neon records. Use the navigation to inspect chats, contacts, groups, welcome settings and moderation history.</div></section>'+table(['Recent conversation','Type','Last activity'],s.recentChats.map(x=>'<tr class="recent-chat-row" data-recent-chat="'+esc(x.id)+'" tabindex="0" role="button"><td><button class="text-link" type="button" data-recent-chat="'+esc(x.id)+'">'+esc(x.name||x.jid)+'</button></td><td>'+esc(x.type)+'</td><td>'+esc(x.lastMessageAt||'—')+'</td></tr>'));
}else if(current==='chats'){
setHead('Chats','Your WhatsApp conversations');const d=await api('/api/dashboard/chats');
window.gmstChatItems=d.items||[];
$('content').innerHTML='<div class="chat-layout" id="chatLayout"><aside class="chat-list"><div class="chat-list-head"><h2>Chats</h2><input id="chatSearch" class="chat-search" placeholder="Search conversations"></div><div class="chat-items" id="chatItems">'+d.items.map(x=>'<button class="chat-item" data-chat="'+esc(x.id)+'">'+(x.profilePictureUrl?'<img class="avatar" src="'+esc(x.profilePictureUrl)+'" alt="" onerror="this.style.display=\'none\'">':'<div class="avatar">'+esc((x.name||x.jid||'?').slice(0,1).toUpperCase())+'</div>')+'<div class="chat-item-main"><div class="chat-item-top"><span class="chat-item-name">'+esc(x.name||x.jid)+'</span><span class="chat-item-time">'+esc(x.lastMessageAt?new Date(x.lastMessageAt).toLocaleDateString(): '')+'</span></div><div class="chat-item-preview">'+esc(x.lastMessage||x.jid)+'</div></div></button>').join('')+'</div></aside><section class="chat-window" id="chatWindow"><div class="chat-empty">Select a conversation to view messages.</div></section></div>';
$('chatSearch').addEventListener('input',e=>{const q=e.target.value.toLowerCase();$('chatItems').querySelectorAll('.chat-item').forEach(el=>el.style.display=el.textContent.toLowerCase().includes(q)?'flex':'none')});
}else if(current==='contacts'){
setHead('Contacts','Search and browse contacts synchronised from WhatsApp.');const d=await api('/api/dashboard/contacts');$('content').innerHTML='<div class="row"><input class="control" id="contactSearch" placeholder="Search name or phone number"><button class="btn secondary" id="contactSearchBtn">Search</button></div>'+table(['Name','WhatsApp number','JID','Business','Last synced'],d.items.map(x=>'<tr><td>'+esc(x.name||x.pushName||'Unknown')+'</td><td>'+esc(x.phone||'—')+'</td><td>'+esc(x.jid)+'</td><td>'+((x.isBusiness)?'Yes':'No')+'</td><td>'+esc(x.lastSyncedAt||'—')+'</td></tr>'));
}else if(current==='groups'){
setHead('Groups','Open a group to manage participants, welcome messages and moderation settings.');const d=await api('/api/dashboard/groups');$('content').innerHTML=table(['Group','Participants','Welcome','Anti-link','Updated','Action'],d.items.map(x=>'<tr><td>'+esc(x.name||x.jid)+'</td><td>'+esc(x.participants)+'</td><td><span class="pill">'+(x.welcome?'On':'Off')+'</span></td><td><span class="pill">'+(x.antiLink?'On':'Off')+'</span></td><td>'+esc(x.updatedAt||'—')+'</td><td><button class="click" data-group="'+esc(x.id||'')+'">Manage</button></td></tr>'));
}else if(current==='welcome'){
setHead('Welcome system','Choose a group to edit welcome, goodbye and rules messages.');const d=await api('/api/dashboard/groups');$('content').innerHTML=table(['Group','Welcome','Anti-link','Action'],d.items.map(x=>'<tr><td>'+esc(x.name||x.jid)+'</td><td>'+((x.welcome)?'Enabled':'Off')+'</td><td>'+((x.antiLink)?'Enabled':'Off')+'</td><td><button class="click" data-group="'+esc(x.id||'')+'">Edit messages</button></td></tr>'));
}else if(current==='moderation'){
setHead('Moderation','Review recorded violations and enforcement outcomes.');const d=await api('/api/dashboard/moderation');$('content').innerHTML=table(['Group','Offender','Violation','Action','Status','Time'],d.items.map(x=>'<tr><td>'+esc(x.groupName)+'</td><td>'+esc(x.offender)+'</td><td>'+esc(x.type)+'</td><td>'+esc(x.action)+'</td><td>'+esc(x.status)+'</td><td>'+esc(x.createdAt||'—')+'</td></tr>'));
}else if(current==='connection'){
setHead('WhatsApp connection','Connection state and database health.');const s=await api('/api/status');const h=await api('/api/health/database');$('content').innerHTML='<div class="cards"><div class="card"><div class="k">WhatsApp state</div><div class="v">'+esc(s.state)+'</div></div><div class="card"><div class="k">Database</div><div class="v">Connected</div><div class="k">'+esc(h.database_name)+'</div></div></div><section class="section"><div class="notice">Pairing and confirmed logout remain available from the secure connection portal.</div><p><a href="/pair" style="color:#c5c9c8">Open WhatsApp pairing portal ↗</a></p></section>';
}
}catch(e){if(e.message.includes('Incorrect password')||e.message.includes('Unauthorized')){window.location.replace('/pair');return}$('content').innerHTML='<div class="notice">Could not load this view: '+esc(e.message)+'</div>'}
}
let gmstMediaGallery = [];
let gmstMediaIndex = 0;
let selectedReply = null;
let selectedMentions = [];
let mentionParticipants = [];
function renderChatMessage(m,chat){
 const time=m.sentAt?new Date(m.sentAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'';
 const sender=!m.fromMe&&chat.type==='group'?'<div class="bubble-sender">'+esc(m.senderName||m.sender||'Participant')+'</div>':'';
 const caption=m.caption||((m.type==='image'||m.type==='video'||m.type==='audio'||m.type==='file')?'':m.body||'');
 let media='';
 const idx=gmstMediaGallery.indexOf(m);
 if(m.mediaUrl&&m.type==='image') media='<button class="chat-media-open" type="button" data-media-index="'+idx+'" aria-label="View image"><img class="chat-media-thumb" src="'+esc(m.mediaUrl)+'" alt="'+esc(m.fileName||'Image')+'" loading="lazy"></button>';
 else if(m.mediaUrl&&m.type==='video') media='<button class="chat-media-open chat-video-open" type="button" data-media-index="'+idx+'" aria-label="View video"><video class="chat-media-video" preload="metadata" muted playsinline src="'+esc(m.mediaUrl)+'"></video><span class="chat-video-play">▶</span></button>';
 else if(m.mediaUrl&&m.type==='audio') media='<button class="chat-media-audio-open" type="button" data-media-index="'+idx+'">♫ '+esc(m.fileName||'Voice note')+' · Play</button>';
 else if(m.mediaUrl&&m.type==='file') media='<button class="chat-media-file-open" type="button" data-media-index="'+idx+'">▤ '+esc(m.fileName||'Open attachment')+'</button>';
 else if(m.type==='image'||m.type==='video'||m.type==='audio'||m.type==='file') media='<div class="chat-media-missing">'+esc(m.body||'Attachment unavailable')+'</div>';
 const quote=m.quotedMessageId?'<div class="bubble-quoted"><strong>'+esc(m.quotedSenderName||'Reply')+'</strong><span>'+esc(m.quotedMessageBody||'Original message')+'</span></div>':'';
 return '<div class="bubble-row '+(m.fromMe?'mine':'')+'" data-message-id="'+esc(m.id)+'"><div class="bubble">'+sender+quote+media+(caption?'<div class="bubble-caption">'+esc(caption)+'</div>':'')+'<div class="bubble-footer"><button type="button" class="bubble-reply-action" aria-label="Reply to message" title="Reply">↶</button><span class="bubble-time">'+esc(time)+(m.fromMe?' ✓':'')+'</span></div></div></div>';
}
function closeMediaViewer(){document.getElementById('gmstMediaViewer')?.remove()}
function showMediaViewer(index){
 if(!gmstMediaGallery.length)return;
 gmstMediaIndex=(index+gmstMediaGallery.length)%gmstMediaGallery.length;
 const item=gmstMediaGallery[gmstMediaIndex],kind=item.type;
 let content='';
 if(kind==='image')content='<img class="media-viewer-image" src="'+esc(item.mediaUrl)+'" alt="'+esc(item.fileName||'Image')+'">';
 else if(kind==='video')content='<video class="media-viewer-video" src="'+esc(item.mediaUrl)+'" controls autoplay playsinline></video>';
 else if(kind==='audio')content='<div class="media-viewer-audio"><div class="media-viewer-file-icon">♫</div><div>'+esc(item.fileName||'Audio')+'</div><audio src="'+esc(item.mediaUrl)+'" controls autoplay></audio></div>';
 else content='<div class="media-viewer-file"><div class="media-viewer-file-icon">▤</div><div>'+esc(item.fileName||'Attachment')+'</div><a href="'+esc(item.mediaUrl)+'" target="_blank" rel="noopener">Open or download file</a></div>';
 let layer=document.getElementById('gmstMediaViewer');
 if(!layer){layer=document.createElement('div');layer.id='gmstMediaViewer';layer.className='media-viewer-overlay';document.body.appendChild(layer)}
 layer.innerHTML='<button type="button" class="media-viewer-close" aria-label="Close media">×</button><button type="button" class="media-viewer-nav media-viewer-prev" aria-label="Previous media">‹</button><div class="media-viewer-stage">'+content+'</div><button type="button" class="media-viewer-nav media-viewer-next" aria-label="Next media">›</button><div class="media-viewer-count">'+(gmstMediaIndex+1)+' / '+gmstMediaGallery.length+'</div>';
 layer.querySelector('.media-viewer-close').addEventListener('click',closeMediaViewer);
 layer.querySelector('.media-viewer-prev').addEventListener('click',()=>showMediaViewer(gmstMediaIndex-1));
 layer.querySelector('.media-viewer-next').addEventListener('click',()=>showMediaViewer(gmstMediaIndex+1));
}
document.addEventListener('click',e=>{const trigger=e.target.closest('[data-media-index]');if(trigger){e.preventDefault();showMediaViewer(Number(trigger.dataset.mediaIndex))}});
document.addEventListener('keydown',e=>{if(!document.getElementById('gmstMediaViewer'))return;if(e.key==='Escape')closeMediaViewer();else if(e.key==='ArrowLeft')showMediaViewer(gmstMediaIndex-1);else if(e.key==='ArrowRight')showMediaViewer(gmstMediaIndex+1)});
let selectedAttachment = null;
let activeRecorder = null;
async function fileAsBase64(file){
 return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');reader.onerror=()=>reject(new Error('Could not read the selected file.'));reader.readAsDataURL(file)});
}
function setComposerAction(){
 const button=$('composerAction'), input=$('sendText');
 if(!button||activeRecorder?.state==='recording')return;
 const sending=Boolean(input?.value.trim()||selectedAttachment);
 button.innerHTML=sending?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.2 21 12 3.4 3.8l-.1 6.4 12.1 1.8-12.1 1.8z" fill="currentColor"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19 11a7 7 0 0 1-14 0M12 18v4m-4 0h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
 button.setAttribute('aria-label',sending?'Send message':'Record voice note');
}
async function sendComposerPayload(payload){
 const status=$('sendStatus');status.textContent='Sending…';
 try{
  if(selectedReply)payload.quotedMessageId=selectedReply.id;
  if(selectedMentions.length)payload.mentions=selectedMentions;
  await api('/api/dashboard/chats/'+encodeURIComponent(selectedChat)+'/messages','POST',payload);
  status.textContent='Sent';selectedAttachment=null;selectedReply=null;selectedMentions=[];await openChat(selectedChat)
 }catch(err){status.textContent=err.message}
}
function setReply(message){
 if(!message)return;
 selectedReply=message;
 const preview=$('replyPreview');
 if(preview){preview.innerHTML='<div><strong>Replying to '+esc(message.senderName|| (message.fromMe?'You':'Participant'))+'</strong><span>'+esc(message.caption||message.body||({image:'[Image]',video:'[Video]',audio:'[Voice note]',file:'[File]'}[message.type]||'[Message]'))+'</span></div><button type="button" id="cancelReply" aria-label="Cancel reply">×</button>';preview.classList.add('visible');}
 $('sendText')?.focus();
}
function clearReply(){selectedReply=null;const p=$('replyPreview');if(p){p.classList.remove('visible');p.innerHTML='';}}
function updateMentionSuggestions(){
 const input=$('sendText'), box=$('mentionSuggestions');
 if(!input||!box)return;
 const cursor=input.selectionStart??input.value.length, before=input.value.slice(0,cursor), match=before.match(/@([^\\s@]*)$/);
 const atIndex=match?before.length-match[0].length:-1;
 if(!match||(atIndex>0&&/[A-Za-z0-9_]/.test(before[atIndex-1]))||!mentionParticipants.length){box.classList.remove('visible');box.innerHTML='';return;}
 const query=match[1].toLowerCase();
 const matches=mentionParticipants.filter(p=>{
  const name=String(p.name||'').toLowerCase(),phone=String(p.phone||'').replace(/[^0-9]/g,'');
  return (name&&name.includes(query))||(phone&&phone.includes(query));
 });
 box.innerHTML=matches.map(p=>{
  const displayName=p.name||'WhatsApp participant',phone=String(p.phone||'').replace(/[^0-9]/g,'');
  return '<button type="button" class="mention-option" data-mention-jid="'+esc(p.jid)+'" data-mention-phone="'+esc(phone)+'" data-mention-name="'+esc(displayName)+'"><strong>'+esc(displayName)+'</strong><small>'+esc(phone?'+'+phone:'Name not available')+'</small></button>';
 }).join('');
 box.classList.toggle('visible',matches.length>0);
}
async function startVoiceRecording(){
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){$('sendStatus').textContent='Voice recording is not supported in this browser.';return}
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});
  const preferred=['audio/ogg;codecs=opus','audio/webm;codecs=opus','audio/webm'].find(type=>MediaRecorder.isTypeSupported(type));
  const recorder=preferred?new MediaRecorder(stream,{mimeType:preferred}):new MediaRecorder(stream);
  activeRecorder=recorder;const chunks=[];
  recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};
  recorder.onerror=()=>{$('sendStatus').textContent='Recording failed. Please try again.';stream.getTracks().forEach(track=>track.stop());activeRecorder=null;setComposerAction()};
  recorder.onstop=async()=>{
   stream.getTracks().forEach(track=>track.stop());activeRecorder=null;
   const blob=new Blob(chunks,{type:recorder.mimeType||'audio/webm'});
   if(!blob.size){$('sendStatus').textContent='No audio was recorded.';setComposerAction();return}
   if(blob.size>10*1024*1024){$('sendStatus').textContent='Voice note exceeds the 10 MB limit.';setComposerAction();return}
   const file=new File([blob],'voice-note.'+(blob.type.includes('ogg')?'ogg':'webm'),{type:blob.type});
   const data=await fileAsBase64(file);
   await sendComposerPayload({kind:'audio',fileName:file.name,mimeType:file.type,data});
   setComposerAction();
  };
  recorder.start();$('sendStatus').textContent='Recording… Tap the stop button to finish and send.';
  $('composerAction').innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>';
  $('composerAction').setAttribute('aria-label','Stop and send voice note');
 }catch(err){$('sendStatus').textContent=err.name==='NotAllowedError'?'Microphone permission was denied.':err.message}
}
async function submitComposer(){
 if(activeRecorder?.state==='recording'){activeRecorder.stop();return}
 const text=$('sendText').value.trim();
 if(!text&&!selectedAttachment){await startVoiceRecording();return}
 if(selectedAttachment){
  const file=selectedAttachment;
  if(file.size>10*1024*1024){$('sendStatus').textContent='Files must be 10 MB or smaller.';return}
  const kind=file.type.startsWith('image/')?'image':file.type.startsWith('video/')?'video':'file';
  const data=await fileAsBase64(file);
  await sendComposerPayload({kind,fileName:file.name,mimeType:file.type||'application/octet-stream',data,caption:text});
 }else await sendComposerPayload({kind:'text',text});
}
async function openChat(id){
 selectedChat=id;selectedAttachment=null;activeRecorder=null;
 const layout=$('chatLayout');if(!layout)return;const win=$('chatWindow');
 win.innerHTML='<div class="chat-empty">Loading conversation…</div>';layout.classList.add('conversation-open');
 try{
  const d=await api('/api/dashboard/chats/'+encodeURIComponent(id)+'/messages');
  gmstMediaGallery=d.items.filter(m=>m.mediaUrl&&['image','video','audio','file'].includes(m.type));const chat=(window.gmstChatItems||[]).find(x=>x.id===id)||{};const name=chat.name||chat.jid||'Conversation';
  $('chatWindow').innerHTML='<header class="chat-head"><button class="btn secondary chat-back" id="backChatList">←</button>'+(chat.profilePictureUrl?'<img class="avatar small" src="'+esc(chat.profilePictureUrl)+'" alt="">':'<div class="avatar small">'+esc(name.slice(0,1).toUpperCase())+'</div>')+'<button class="chat-profile-trigger" type="button" id="openChatInfo"><span class="chat-head-name">'+esc(name)+'</span><span class="chat-head-sub">'+esc(chat.type==='group'?'WhatsApp group':chat.jid||'WhatsApp conversation')+'</span></button></header><div class="chat-messages" id="chatMessages">'+(d.items.map(m=>renderChatMessage(m,chat)).join('')||'<div class="chat-empty">No messages stored for this conversation yet.</div>')+'</div><form class="chat-compose" id="sendForm"><input id="attachmentInput" type="file" hidden accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.txt"><button class="composer-attach" type="button" id="attachButton" aria-label="Attach file"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8.5 12.5 7.2-7.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button><textarea class="control" id="sendText" rows="1" maxlength="4000" placeholder="Message"></textarea><div class="reply-preview" id="replyPreview"></div><div class="mention-suggestions" id="mentionSuggestions"></div><button class="composer-action" id="composerAction" type="button" aria-label="Record voice note"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19 11a7 7 0 0 1-14 0M12 18v4m-4 0h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button><span class="muted" id="sendStatus"></span><div class="attachment-preview" id="attachmentPreview"></div></form>';
  selectedReply=null;selectedMentions=[];
  mentionParticipants=[];
  if(chat.type==='group'){
   api('/api/dashboard/groups/'+encodeURIComponent(id)).then(groupData=>{
    mentionParticipants=(groupData.participants||[]).filter(p=>!p.removedAt&&p.jid);
    updateMentionSuggestions();
   }).catch(err=>{$('sendStatus').textContent='Could not load group participants: '+err.message});
  }
  $('sendText').addEventListener('input',()=>{setComposerAction();updateMentionSuggestions()});
  ['keyup','click','focus'].forEach(type=>$('sendText').addEventListener(type,updateMentionSuggestions));
  $('mentionSuggestions').addEventListener('click',e=>{
   const option=e.target.closest('[data-mention-jid]');if(!option)return;
   const jid=option.dataset.mentionJid, name=option.dataset.mentionName||'WhatsApp participant', phone=option.dataset.mentionPhone||'', input=$('sendText');
   const cursor=input.selectionStart, before=input.value.slice(0,cursor), after=input.value.slice(cursor);
   const start=before.lastIndexOf('@');if(start<0)return;
   const tag='@'+(phone||jid.split('@')[0])+' ';
   input.value=before.slice(0,start)+tag+after;
   if(!selectedMentions.includes(jid))selectedMentions.push(jid);
   input.focus();const next=start+tag.length;input.setSelectionRange(next,next);
   $('mentionSuggestions').classList.remove('visible');$('mentionSuggestions').innerHTML='';setComposerAction();
  });
  $('replyPreview').addEventListener('click',e=>{if(e.target.id==='cancelReply')clearReply()});
  $('chatMessages').addEventListener('click',e=>{
   const row=e.target.closest('.bubble-row');if(!row||e.target.closest('[data-media-index]'))return;
   const message=d.items.find(item=>String(item.id)===row.dataset.messageId);if(message&&e.target.closest('.bubble-reply-action'))setReply(message);
  });
  let swipeStart=null;
  const resetSwipe=()=>{
   if(swipeStart?.row){swipeStart.row.classList.remove('swiping');swipeStart.row.style.removeProperty('--swipe-offset')}
   swipeStart=null;
  };
  $('chatMessages').addEventListener('touchstart',e=>{
   const touch=e.touches[0],row=e.target.closest('.bubble-row');
   if(!row||e.target.closest('button,a,input,textarea,video,audio'))return;
   resetSwipe();
   swipeStart={id:row.dataset.messageId,x:touch.clientX,y:touch.clientY,row};
  },{passive:true});
  $('chatMessages').addEventListener('touchmove',e=>{
   if(!swipeStart)return;
   const touch=e.touches[0],dx=touch.clientX-swipeStart.x,dy=touch.clientY-swipeStart.y;
   if(Math.abs(dy)>Math.abs(dx)*1.1){resetSwipe();return}
   if(dx>0){
    const offset=Math.min(dx,88);
    swipeStart.row.classList.add('swiping');
    swipeStart.row.style.setProperty('--swipe-offset',offset+'px');
   }
  },{passive:true});
  document.addEventListener('touchend',e=>{
   if(!swipeStart)return;
   const touch=e.changedTouches[0],start=swipeStart,dx=touch.clientX-start.x,dy=touch.clientY-start.y;
   const shouldReply=dx>=64&&Math.abs(dy)<70;
   resetSwipe();
   if(shouldReply){
    const message=d.items.find(item=>String(item.id)===start.id);
    if(message)setReply(message);
   }
  },{passive:true});
  document.addEventListener('touchcancel',resetSwipe,{passive:true});
  $('chatMessages').addEventListener('contextmenu',e=>{
   const row=e.target.closest('.bubble-row');if(!row)return;
   const message=d.items.find(item=>String(item.id)===row.dataset.messageId);if(message){e.preventDefault();setReply(message);}
  });
  $('attachButton').addEventListener('click',()=>$('attachmentInput').click());
  $('attachmentInput').addEventListener('change',e=>{
   const file=e.target.files?.[0];if(!file)return;
   if(file.size>10*1024*1024){$('sendStatus').textContent='Files must be 10 MB or smaller.';e.target.value='';return}
   selectedAttachment=file;const preview=$('attachmentPreview');
   preview.innerHTML=(file.type.startsWith('image/')?'<img alt="Attachment preview" src="'+URL.createObjectURL(file)+'">':'<span>'+esc(file.name)+'</span>')+'<button type="button" id="removeAttachment" aria-label="Remove attachment">×</button>';
   preview.classList.add('visible');setComposerAction();
  });
  $('attachmentPreview').addEventListener('click',e=>{if(e.target.id==='removeAttachment'){selectedAttachment=null;$('attachmentInput').value='';$('attachmentPreview').classList.remove('visible');$('attachmentPreview').innerHTML='';setComposerAction()}});
  $('composerAction').addEventListener('click',submitComposer);
  $('sendForm').addEventListener('submit',e=>{e.preventDefault();submitComposer()});
  const messages=$('chatMessages');messages.scrollTop=messages.scrollHeight;
  const active=$('chatItems')?.querySelector('[data-chat="'+CSS.escape(id)+'"]');
  $('chatItems')?.querySelectorAll('.chat-item').forEach(el=>el.classList.toggle('active',el===active));
 }catch(err){win.innerHTML='<div class="chat-empty">Could not open this conversation: '+esc(err.message)+'<br><button class="btn secondary" id="backChatList">Back to chats</button></div>'}
}
async function openGroup(id){selectedGroup=id;selectedGroupData=await api('/api/dashboard/groups/'+encodeURIComponent(id));const g=selectedGroupData.group;setHead(g.name||'Group settings','Participants, welcome/goodbye templates and moderation settings.');$('content').innerHTML='<button class="btn secondary" id="backGroups">← Back to groups</button><section class="section panel"><h2 style="font-size:14px">Group settings</h2><form id="groupForm"><div class="formgrid"><label>Welcome message<textarea class="control" id="welcomeMessage" rows="3">'+esc(g.welcomeMessage)+'</textarea></label><label>Group rules<textarea class="control" id="rulesMessage" rows="3">'+esc(g.rulesMessage)+'</textarea></label><label>Goodbye message<textarea class="control" id="goodbyeMessage" rows="3">'+esc(g.goodbyeMessage)+'</textarea></label><label>Allowed link domains (comma separated)<input class="control" id="allowedDomains" value="'+esc((g.allowedDomains||[]).join(', '))+'"></label></div><label class="check"><input type="checkbox" id="welcomeEnabled" '+(g.welcomeEnabled?'checked':'')+'> Enable welcome messages</label><label class="check"><input type="checkbox" id="goodbyeEnabled" '+(g.goodbyeEnabled?'checked':'')+'> Enable goodbye messages</label><label class="check"><input type="checkbox" id="antiLinkEnabled" '+(g.antiLinkEnabled?'checked':'')+'> Enable anti-link moderation</label><label class="check"><input type="checkbox" id="deleteLinksImmediately" '+(g.deleteLinksImmediately?'checked':'')+'> Delete prohibited links immediately</label><label class="check"><input type="checkbox" id="warnBeforeSanction" '+(g.warnBeforeSanction?'checked':'')+'> Warn before sanction (setting only)</label><button class="btn">Save group settings</button><span class="muted" id="groupStatus"></span></form></section><section class="section"><div class="sectionhead"><h2>Participants ('+selectedGroupData.participants.length+')</h2></div>'+table(['Participant','WhatsApp JID','Role','State'],selectedGroupData.participants.map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+esc(p.jid)+'</td><td>'+esc(p.role)+'</td><td>'+(p.removedAt?'Left/removed':'Active')+'</td></tr>'))+'</section>'}
function showChatInfo(){const chat=(window.gmstChatItems||[]).find(x=>x.id===selectedChat)||{};const name=chat.name||chat.jid||'Conversation';const phone=(chat.jid||'').split('@')[0].split(':')[0];const messages=$('chatMessages')?.querySelectorAll('.bubble-row').length||0;const layer=document.createElement('div');layer.id='chatInfoLayer';layer.className='chat-info-shade';layer.innerHTML='<section class="chat-info-panel" role="dialog" aria-modal="true" aria-label="Conversation information"><button class="chat-info-close" id="closeChatInfo" type="button" aria-label="Close">×</button>'+(chat.profilePictureUrl?'<img class="chat-info-avatar" src="'+esc(chat.profilePictureUrl)+'" alt="">':'<div class="chat-info-avatar">'+esc(name.slice(0,1).toUpperCase())+'</div>')+'<h2>'+esc(name)+'</h2><p class="muted">'+esc(chat.type==='group'?'WhatsApp group':'WhatsApp contact')+'</p><div class="chat-info-section"><div><small>Phone / WhatsApp ID</small><strong>'+esc(phone||chat.jid||'Not available')+'</strong></div><div><small>Conversation type</small><strong>'+esc(chat.type||'WhatsApp chat')+'</strong></div><div><small>Messages loaded</small><strong>'+messages+'</strong></div><div><small>Last activity</small><strong>'+esc(chat.lastMessageAt?new Date(chat.lastMessageAt).toLocaleString():'Not available')+'</strong></div></div><div class="chat-info-section"><label for="chatInfoSearchInput">Search in conversation</label><input class="control" id="chatInfoSearchInput" placeholder="Search messages"><p class="muted">Use the search field to filter messages in this chat.</p></div><button class="btn secondary" id="closeChatInfoBottom" type="button">Close</button></section>';layer.addEventListener('click',e=>{if(e.target===layer||e.target.id==='closeChatInfo'||e.target.id==='closeChatInfoBottom')layer.remove();if(e.target.id==='chatInfoSearchInput'){}});layer.querySelector('#chatInfoSearchInput').addEventListener('input',e=>{const q=e.target.value.toLowerCase();$('chatMessages')?.querySelectorAll('.bubble-row').forEach(row=>row.style.display=row.textContent.toLowerCase().includes(q)?'flex':'none')});document.body.appendChild(layer);}
function navigate(v){current=v;document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===v));$('mobileNav').value=v;return load()}
document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.view)));$('mobileNav').addEventListener('change',e=>navigate(e.target.value));$('refresh').addEventListener('click',async()=>{const b=$('refresh');const chatId=current==='chats'?selectedChat:null;b.disabled=true;b.textContent='Refreshing…';try{await load();if(chatId&&current==='chats')await openChat(chatId)}finally{b.disabled=false;b.textContent='Refresh'}});
$('content').addEventListener('click',async e=>{const c=e.target.closest('[data-chat]');const g=e.target.closest('[data-group]');if(c)await openChat(c.dataset.chat);const recent=e.target.closest('[data-recent-chat]');if(recent){const id=recent.dataset.recentChat;await navigate('chats');await openChat(id);}if(g)await openGroup(g.dataset.group);if(e.target.id==='backChats')navigate('chats');if(e.target.id==='backChatList')$('chatLayout').classList.remove('conversation-open');if(e.target.closest('#openChatInfo'))showChatInfo();if(e.target.id==='closeChatInfo'||e.target.id==='chatInfoShade')$('chatInfoLayer')?.remove();if(e.target.id==='chatInfoSearch'){const q=$('chatInfoSearchInput')?.value?.toLowerCase()||'';$('chatMessages')?.querySelectorAll('.bubble-row').forEach(row=>row.style.display=row.textContent.toLowerCase().includes(q)?'flex':'none');}if(e.target.id==='backGroups')navigate('groups');if(e.target.id==='contactSearchBtn'){const q=$('contactSearch').value;const d=await api('/api/dashboard/contacts?q='+encodeURIComponent(q));$('content').innerHTML='<div class="row"><input class="control" id="contactSearch" value="'+esc(q)+'" placeholder="Search name or phone number"><button class="btn secondary" id="contactSearchBtn">Search</button></div>'+table(['Name','WhatsApp number','JID','Business','Last synced'],d.items.map(x=>'<tr><td>'+esc(x.name||x.pushName||'Unknown')+'</td><td>'+esc(x.phone||'—')+'</td><td>'+esc(x.jid)+'</td><td>'+(x.isBusiness?'Yes':'No')+'</td><td>'+esc(x.lastSyncedAt||'—')+'</td></tr>'))}});
$('content').addEventListener('submit',async e=>{e.preventDefault();if(e.target.id==='groupForm'){const status=$('groupStatus');status.textContent='Saving…';const domains=$('allowedDomains').value.split(',').map(x=>x.trim()).filter(Boolean);try{await api('/api/dashboard/groups/'+encodeURIComponent(selectedGroup)+'/settings','PATCH',{welcomeEnabled:$('welcomeEnabled').checked,goodbyeEnabled:$('goodbyeEnabled').checked,antiLinkEnabled:$('antiLinkEnabled').checked,deleteLinksImmediately:$('deleteLinksImmediately').checked,warnBeforeSanction:$('warnBeforeSanction').checked,welcomeMessage:$('welcomeMessage').value,rulesMessage:$('rulesMessage').value,goodbyeMessage:$('goodbyeMessage').value,allowedDomains:domains});status.textContent='Saved successfully.'}catch(err){status.textContent=err.message}}});
$('logout').addEventListener('click',async()=>{const b=$('logout');b.disabled=true;b.textContent='Signing out…';try{await api('/api/dashboard/logout','POST');window.location.replace('/pair')}catch(e){b.disabled=false;b.textContent='Sign out';$('content').innerHTML='<div class="notice">Sign out failed: '+esc(e.message)+'</div>'}});
showApp();load();
setInterval(()=>{if(document.visibilityState==='visible'&&current!=='chats'&&!document.querySelector('#content form:focus-within'))load()},15000);
window.__gmstDashboardBooted=true;
})();
