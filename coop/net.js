/* ================= Co-op test: the link between two phones =================
   Supabase Realtime (a public broadcast channel per room code) introduces the phones to each other. The game itself then runs over a direct
   WebRTC link: `r` is ordered and never loses anything, `u` is fast and may lose packets. If no direct link can be made, everything goes
   through Supabase instead ('relay': slower, fewer messages).
   Room messages are {k,from,to,...}: hi (guest looks for the host), full, offer, answer, ice, relay, d (relayed game data), bye. */
const COOPNET=(()=>{
const ICE=[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun.cloudflare.com:3478'}],DIRECT_MS=8000;
const LETTERS='ABCDEFGHJKMNPQRSTUVWXYZ23456789';// none that are easily mixed up
const pick=n=>Array.from(crypto.getRandomValues(new Uint32Array(n)),v=>LETTERS[v%LETTERS.length]).join('');
// everything from the other phone is data: markup characters go, because item names end up in the page's HTML
const parse=s=>JSON.parse(s,(k,v)=>k==='__proto__'?undefined:typeof v==='string'&&!SDP.has(k)?v.replace(/[<>&"]/g,''):v),SDP=new Set(['sdp','candidate']);

// one Supabase Realtime channel (Phoenix protocol, version 1.0.0)
function room(cfg,code,onMsg,onState){
 const topic='realtime:descent-coop-'+code;let ws,ref=0,beat=0,retry=0,closed=false,joined=false;
 const put=(t,event,payload)=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify({topic:t,event,payload,ref:String(++ref),join_ref:'1'}))};
 function open(){joined=false;ref=0;ws=new WebSocket(cfg.url.replace(/^http/,'ws').replace(/\/+$/,'')+'/realtime/v1/websocket?apikey='+encodeURIComponent(cfg.key)+'&vsn=1.0.0');
  ws.onopen=()=>{put(topic,'phx_join',{config:{broadcast:{ack:false,self:false},presence:{key:'',enabled:false},postgres_changes:[],private:false}});clearInterval(beat);beat=setInterval(()=>put('phoenix','heartbeat',{}),25000)};
  ws.onmessage=e=>{let m;try{m=parse(e.data)}catch(_){return}if(m.topic!==topic)return;
   if(m.event==='phx_reply'&&!joined){if(m.payload&&m.payload.status==='ok'){joined=true;retry=0;onState('joined')}else onState('refused')}
   else if(m.event==='broadcast'&&m.payload&&m.payload.payload)onMsg(m.payload.payload);
   else if(m.event==='phx_error'||m.event==='phx_close')ws.close()};
  ws.onclose=()=>{clearInterval(beat);if(closed)return;joined=false;onState('offline');setTimeout(()=>{if(!closed)open()},Math.min(8000,500*2**retry++))}}
 open();
 return{send:o=>put(topic,'broadcast',{type:'broadcast',event:'m',payload:o}),close(){closed=true;clearInterval(beat);if(ws)ws.close()}}}

/* open({cfg,code,host,ver,on}): on.room(state), on.full(), on.old(), on.up(mode), on.down(), on.msg(obj). `up` comes again after a link was lost
   and made anew, and then the game sends its whole state again. */
function open({cfg,code,host,ver,on}){
 const me=pick(10);let peer=null,pc=null,R=null,U=null,mode='',ice=[],hiT=0,dirT=0,dead=false,remote=false;
 const say=o=>rm.send(Object.assign({from:me,to:peer},o));
 const up=m=>{if(mode===m||dead)return;mode=m;clearTimeout(dirT);clearInterval(hiT);on.up(m)};
 const drop=()=>{const p=pc;pc=R=U=null;remote=false;ice=[];if(p){p.onconnectionstatechange=p.onicecandidate=p.ondatachannel=null;p.close()}};
 function lost(){if(dead||!mode&&!pc)return;const was=mode;drop();mode='';if(was)on.down();if(host){if(peer){say({k:'relay'});up('relay')}}else hello()}
 function wire(ch){if(ch.label==='r')R=ch;else U=ch;ch.onmessage=e=>{let o;try{o=parse(e.data)}catch(_){return}on.msg(o)};ch.onopen=()=>{if(R&&U&&R.readyState==='open'&&U.readyState==='open')up('direct')};ch.onclose=()=>{if(ch===R)lost()}}
 function link(){drop();if(typeof RTCPeerConnection==='undefined')return false;pc=new RTCPeerConnection({iceServers:ICE});const mine=pc;
  pc.onicecandidate=e=>{if(e.candidate)say({k:'ice',c:e.candidate.toJSON()})};
  pc.onconnectionstatechange=()=>{if(pc===mine&&pc.connectionState==='failed'&&mode==='direct')lost()};pc.ondatachannel=e=>wire(e.channel);return true}
 async function flushIce(){remote=true;for(const c of ice.splice(0))try{await pc.addIceCandidate(c)}catch(_){}}
 async function offer(){if(!link()){say({k:'relay'});up('relay');return}const mine=pc;wire(pc.createDataChannel('r'));wire(pc.createDataChannel('u',{ordered:false,maxRetransmits:0}));
  clearTimeout(dirT);dirT=setTimeout(()=>{if(pc===mine&&mode!=='direct'){drop();say({k:'relay'});up('relay')}},DIRECT_MS);
  try{await pc.setLocalDescription(await pc.createOffer());if(pc===mine)say({k:'offer',sdp:pc.localDescription.sdp})}catch(_){}}
 async function got(m){if(dead||!m||m.from===me||m.to&&m.to!==me)return;
  if(m.k==='hi'&&host){if(m.ver!==ver){rm.send({k:'old',from:me,to:m.from});return}
   if(peer===m.from&&pc)return;if(peer&&peer!==m.from&&mode&&!on.idle()){rm.send({k:'full',from:me,to:m.from});return}
   if(mode){mode='';on.down()}peer=m.from;offer();return}
  if(!host&&!peer&&(m.k==='full'||m.k==='old')){clearInterval(hiT);on[m.k]();return}
  if(!host&&!peer&&(m.k==='offer'||m.k==='relay'))peer=m.from;
  if(m.from!==peer)return;
  try{if(m.k==='offer'&&!host){if(!link())return;mode='';await pc.setRemoteDescription({type:'offer',sdp:m.sdp});await flushIce();await pc.setLocalDescription(await pc.createAnswer());say({k:'answer',sdp:pc.localDescription.sdp})}
   else if(m.k==='answer'&&host&&pc){await pc.setRemoteDescription({type:'answer',sdp:m.sdp});await flushIce()}
   else if(m.k==='ice'){if(pc&&remote)await pc.addIceCandidate(m.c);else ice.push(m.c)}
   else if(m.k==='relay'&&!host){drop();up('relay')}
   else if(m.k==='d'&&mode==='relay')for(const o of m.d)on.msg(o);
   else if(m.k==='bye')on.msg({k:'bye'})}catch(err){console.warn('co-op link',err)}}
 function hello(){peer=null;clearInterval(hiT);const f=()=>rm.send({k:'hi',from:me,ver});f();hiT=setInterval(f,1500)}
 const rm=room(cfg,code,got,s=>{on.room(s);if(s==='joined'&&!host&&!mode)hello()});
 let bag=[],bagT=0;const relay=o=>{bag.push(o);if(!bagT)bagT=setTimeout(()=>{bagT=0;const d=bag;bag=[];if(mode==='relay')say({k:'d',d})},0)};
 return{get mode(){return mode},
  send(o){if(mode==='direct'){if(R&&R.readyState==='open')R.send(JSON.stringify(o))}else if(mode==='relay')relay(o)},
  fast(o){if(mode==='direct'){if(U&&U.readyState==='open'&&U.bufferedAmount<16000)U.send(JSON.stringify(o))}else if(mode==='relay')relay(o)},
  close(){if(peer)say({k:'bye'});dead=true;clearTimeout(dirT);clearInterval(hiT);setTimeout(()=>{drop();rm.close()},150)}}}
return{open,code:()=>pick(6)}})();
