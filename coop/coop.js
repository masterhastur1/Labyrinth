/* ================= Co-op test: two players on one floor =================
   Added to the game by coop/build.mjs, inside the game's own script, so it can reach everything there. The game file itself does not change.
   The host's phone runs the whole game. The guest's phone builds the same floor from the seed, walks its own hero at once (and is corrected by
   the host), and shows everything else from what the host sends. On each phone run.players[0] is that phone's own hero.
   Nothing that happens in a co-op game is saved: saving is switched off when it starts, and leaving reloads the page. */
const CO=(()=>{
const CFG=/*COOP_CONFIG*/{url:'',key:''},VER=/*COOP_VERSION*/'dev';
const HERO_F=['lv','gear','deep','sk','eq','tsk','skRef','boons','attr','attrRef','clr'],BACK=5,SEE=20,HIDE=24;
const LISTS=['enemies','allies','proj','shots','zones','traps','haz','tele','bombs','pickups','art','fx'],ONCE=new Set(['art','fx']);
let net=null,host=false,on=false,live=false,mate=null,mateHero=null,ctx=0,cur=-1,frames=0,acc=0,last=0,tickT=0,lastIn=0,rtt=0,linkMsg='',code='',floorN=0;

/* ---- two heroes, one set of rules ----
   The rules look things up by class (save.gear[p.cls]...). `ctx` says whose hero that means: reading a hero's class sets it.
   `cur` is the hero whose part of the step is running (reading p.slot sets it), -1 for the rest of the step. */
function twoHeroes(){
 for(const f of HERO_F){const own=save[f]||{};save[f]=new Proxy(own,{get:(t,k)=>ctx&&mateHero&&k===mateHero.cls?mateHero.d[f]:t[k],set:(t,k,v)=>{if(ctx&&mateHero&&k===mateHero.cls)mateHero.d[f]=v;else t[k]=v;return true}})}
 let cls=save.cls,upg=save.up;Object.defineProperty(save,'cls',{get:()=>{ctx=0;return cls},set:v=>{cls=v}});
 Object.defineProperty(save,'up',{get:()=>ctx&&mateHero?mateHero.up:upg,set:v=>{upg=v}})}
function tag(p,i){const cls=p.cls;Object.defineProperty(p,'cls',{enumerable:true,get:()=>{ctx=i;return cls}});Object.defineProperty(p,'slot',{enumerable:true,get:()=>{cur=i;return i}});return p}
function myHero(){ctx=0;const c=save.cls,d={};for(const f of HERO_F)d[f]=save[f][c];return{cls:c,n:heroName(activeChar()),d,up:save.up,pn:run?run.pack.length:carried().length}}
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
function setMate(h){if(!h||!Object.hasOwn(CLASSES,h.cls)||!plain(h.d)||!plain(h.d.lv)||!plain(h.d.gear))return false;const D=blankHero(),d={};for(const f of HERO_F)d[f]=h.d[f]==null?D[f]:h.d[f];
 mateHero={cls:h.cls,n:cleanName(h.n)||'Friend',d,up:plain(h.up)?h.up:{}};composeHero(h.cls,d.gear);return true}
function newMate(){const p=tag(makePlayer(mateHero.cls),1);p.bag=supplies();return p}
const supplies=()=>({hpot:5,mpot:3,scroll:0,reveal:0});

/* ---- what the host tells the guest ---- */
const ids=new WeakMap(),byId=new Map();let nid=1,known=new Map(),pl=[null,null],sentWorld={},matePack=[];
const idOf=o=>{let i=ids.get(o);if(!i)ids.set(o,i=nid++);return i};
// counting down on both phones: sent only when they jump
const TIMER=new Set(['flash','atkT','slow','frz','stn','slw','mark','pin','swing','ifr','open','lunge','spin','berserk','draw','iceb','hooked','stun','frozen','ultT','revGlow','back','arm','t']),TMAP=new Set(['scd','pcd','b']);
const EPS={hp:.5,mana:.5,ult:.5,varm:.5};
const SKIP=new Set(['cd','frzImm','stnImm','frozenImm','stunImm','jx','jy','jt','slip','dotA','dotT','dotC','dotAcc','xp','gold','xpk','dmg','count','made','interval','px','py','way','path','tick','first','keep','each','fn','o','life','spin','hidT','lsBudget','tx','ty','tgap','lastHit','rel','goTo','eyeS','portalArm','delay','warned','pull','placed','seek','actT','brT','blT','infT','focT','boltT','hit','slot','cls','wayT','goT','taken','bite','reach','leap']);
const FIRST=new Set(['wob','life','spd','count','x','y','spin','reach']);// needed once, when it appears
// plain data only; other creatures become {$:id} and heroes {$p:n}
function enc(v,step,deep=0){if(v==null||typeof v==='boolean'||typeof v==='string')return v;if(typeof v==='number')return Number.isFinite(v)?Math.round(v/step)*step:v>0?1e9:v<0?-1e9:null;
 if(typeof v!=='object'||deep>5)return undefined;if(Array.isArray(v))return v.map(q=>{const r=enc(q,step,deep+1);return r===undefined?null:r});
 const i=run.players.indexOf(v);if(i>=0)return{$p:i};if(ids.has(v))return{$:ids.get(v)};if(Object.getPrototypeOf(v)!==Object.prototype)return undefined;
 const o={};for(const k in v)if(k[0]!=='_'){const r=enc(v[k],step,deep+1);if(r!==undefined)o[k]=r}return o}
// what changed on o since it was last sent; rec remembers that
function changes(o,rec,now){const out={};let any=false;
 for(const k in o){const isNew=!rec.has(k);if(k[0]==='_'||k==='x'&&!isNew||k==='y'&&!isNew||SKIP.has(k)&&!(FIRST.has(k)&&isNew)||FIRST.has(k)&&!isNew)continue;const v=o[k],was=rec.get(k);if(typeof v==='function')continue;let put;
  if(typeof v==='number'){if(was&&typeof was.v==='number'){const guess=TIMER.has(k)?was.v-(now-was.t):was.v,lim=TIMER.has(k)?(v>0)===(guess>0)?.12:.03:EPS[k]||.004;if(Math.abs(v-guess)<=lim||TIMER.has(k)&&v<=0&&guess<=.03)continue}put=enc(v,1e-4);rec.set(k,{v,t:now})}
  else if(TMAP.has(k)&&v){if(was&&Object.keys(v).every(q=>{const g=(was.v[q]||0)-(now-was.t);return typeof v[q]!=='number'||v[q]<=0&&g<=.05||Math.abs(v[q]-g)<.12}))continue;put=enc(v,1e-3);rec.set(k,{v:Object.assign({},v),t:now})}
  else{put=enc(v,k==='it'?1e-4:.01);if(put===undefined)continue;const s=v&&typeof v==='object'?JSON.stringify(enc(v,.1)):v;if(was&&was.v===s)continue;rec.set(k,{v:s,t:now})}
  out[k]=put;any=true}
 for(const k of rec.keys())if(!(k in o)){rec.delete(k);out[k]=null;any=true}
 return any?out:null}
const listOf=(r,n)=>r[n]||[];
function sendFloor(){const r=run;known=new Map();pl=[new Map(),new Map()];sentWorld={};inq.clear();inNext=0;
 net.send({k:'floor',n:++floorN,seed:r.seed,depth:r.depth,time:r.time,tot:r.spawnTot,you:{x:r.players[1].x,y:r.players[1].y},hero:myHero()})}
const world=()=>{const fl=run.fl;return{doors:Object.keys(fl.doorsOpen).filter(g=>fl.doorsOpen[g]).map(Number),chests:run.chestList.flatMap((c,i)=>c.open?[i]:[]),wells:(fl.wells||[]).flatMap((w,i)=>w.used?[i]:[]),sec:(fl.secrets||[]).map(s=>[fl.t[s.door.y*fl.w+s.door.x],s.found?1:0])}};
let full=0;
function hostTell(){const r=run,g=r.players[1],now=r.time,add=[],set=[],gone=[],seen=new Set(),pos=[];
 LISTS.forEach((n,li)=>{for(const o of listOf(r,n)){if(ids.has(o)&&ONCE.has(n)&&known.has(ids.get(o))){seen.add(ids.get(o));continue}
   const id=idOf(o),was=known.get(id);if(o.taken||o.dead)continue;if(!o.spawner&&!(hyp(o.x-g.x,o.y-g.y)<(was?HIDE:SEE)))continue;seen.add(id);byId.set(id,o);if(!was)known.set(id,{rec:new Map(),n,isNew:true})}});
 LISTS.forEach((n,li)=>{for(const o of listOf(r,n)){const id=ids.get(o),k=id&&seen.has(id)&&known.get(id);if(!k)continue;
   if(k.isNew){k.isNew=false;const c=changes(o,k.rec,now)||{};k.x=c.x=enc(o.x,.001);k.y=c.y=enc(o.y,.001);add.push([li,id,c])}
   else if(!ONCE.has(n)){let c=changes(o,k.rec,now);if(n==='pickups'?hyp(o.x-k.x,o.y-k.y)>.05:c&&('vx' in c||'vy' in c||'back' in c)){c=c||{};k.x=c.x=enc(o.x,.001);k.y=c.y=enc(o.y,.001)}if(c)set.push([id,c])}
   if((n==='enemies'||n==='allies')&&!o.spawner)pos.push(id,Math.round(o.x*100),Math.round(o.y*100))}});
 for(const[id,k]of known)if(!seen.has(id)){known.delete(id);if(!ONCE.has(k.n)){const o=byId.get(id);gone.push(k.n==='enemies'&&o&&o.hp<=0?-id:id)}byId.delete(id)}
 if(++full%40===0)pl=[new Map(),new Map()];// now and then everything about the heroes, so nothing stays wrong for long
 const m={k:'w',n:floorN};if(add.length)m.a=add;if(set.length)m.s=set;if(gone.length)m.x=gone;const ps=r.players.map((p,i)=>changes(p,pl[i],now));if(ps[0]||ps[1])m.p=ps;
 const w=world();for(const k in w){const s=JSON.stringify(w[k]);if(sentWorld[k]!==s){sentWorld[k]=s;(m.f=m.f||{})[k]=w[k]}}
 const st=JSON.stringify([mateHero.d.lv.l,Math.round(mateHero.d.lv.x*10)/10,golds[1]]);if(sentWorld.st!==st){sentWorld.st=st;m.st=JSON.parse(st)}
 ctx=0;cur=-1;if(Object.keys(m).length>2)net.send(m);
 const h=r.players[0],held=g.dash||g.shove||g.goTo||!g.alive||stuck(g)?1:0;
 net.fast({k:'p',n:floorN,t:Math.round(now*1000),a:inNext-1,g:[enc(g.x,.001),enc(g.y,.001),held],h:[enc(h.x,.001),enc(h.y,.001)],e:pos,c:pingEcho})}

/* ---- the guest's hero on the host: inputs arrive numbered, one is used per step ---- */
const inq=new Map();let inNext=0,mateActs=[],mateGo=null,pingEcho=0,lastAtk=0,inWait=true;
const stuck=p=>p.frozen>0||p.stun>0||p.iceb>0||p.hooked>0||!!p.shove;
function stepMove(p,c,dt){const m=hyp(c.mx,c.my);if(!(m>.12)||p.dash||stuck(p)||!p.alive)return;const s=Math.min(m,1)*Math.min(p.spdMax,p.spd*TR.pace(p))*(1-.1*p.chill.length)*dt;move(p,c.mx/m*s,c.my/m*s)}// same as in step()
function nextInput(){if(!inq.size){inWait=true;return null}if(inWait&&inq.size<2)return null;inWait=false;
 if(!inq.has(inNext)){inNext=Math.min(...inq.keys())}const c=inq.get(inNext);inq.delete(inNext);inNext++;return c}
function mateCmd(){const p=run.players[1];let c=nextInput();if(c)lastAtk=c.attack;while(inq.size>6){const e=nextInput();if(!e)break;if(c)stepMove(p,c,STEP);c=e;lastAtk=e.attack}
 const out={mx:c?c.mx:0,my:c?c.my:0,attack:!!lastAtk&&performance.now()-lastIn<400,acts:mateActs,go:mateGo};mateActs=[];mateGo=null;return out}
let golds=[0,0],handed=null;
const ACTS=new Set(['s0','s1','s2','ult','i0','i1','i2','i3']);
function fromGuest(m){lastIn=performance.now();if(m.k==='join'){pingEcho=0;live?resume(m.hero):startHost(m.hero);return}if(!live)return;const r=run,p=r.players[1];
 if(m.k==='i'){pingEcho=m.c;if(m.n!==floorN||!Array.isArray(m.i))return;m.i.forEach((q,j)=>{const s=m.s+j;if(s>=inNext&&inq.size<90)inq.set(s,{mx:cl1(q[0]/100),my:cl1(q[1]/100),attack:!!q[2]})})}
 else if(m.k==='act'&&ACTS.has(m.a)&&mateActs.length<8)mateActs.push(m.a);
 else if(m.k==='go'){const t=m.p?byId.get(m.p):null;if(t&&t.kind==='item')mateGo=t;else if(r.chestList[m.ch]){const c=r.chestList[m.ch];mateGo={x:c.x+.5,y:c.y+.5,chest:c}}else if((r.fl.wells||[])[m.w]){const w=r.fl.wells[m.w];mateGo={x:w.x+.5,y:w.y+.5,well:w}}}
 else if(m.k==='tap'){const P=r.players;r.players=[P[1],P[0]];cur=1;try{tapWorld(m.x|0,m.y|0)}finally{r.players=P;cur=-1;ctx=0}}
 else if(m.k==='drop'&&m.it&&Object.hasOwn(BASES,m.it.b)&&RN[m.it.r]&&Array.isArray(m.it.aff)){r.pickups.push({kind:'item',it:m.it,x:p.x+cl1(+m.dx||0),y:p.y+cl1(+m.dy||0),delay:2.5})}
 else if(m.k==='hero'){const lv=mateHero.d.lv;if(m.hero&&m.hero.cls===mateHero.cls&&setMate(m.hero)){mateHero.d.lv=lv;matePack.length=Math.max(0,Math.min(PACK_MAX,m.hero.pn|0));applyStats(p);ctx=0;cur=-1}}
 else if(m.k==='bye')gone()}
const cl1=v=>Math.max(-1,Math.min(1,+v||0));

function begin(){on=live=true;window.__xfer=true;/* the game's own switch: nothing is saved from here on */twoHeroes();FL.odds=0;
 menuEl.classList.add('hidden');campEl.classList.add('hidden');closeSheet();if(save.opt.landscape)tryLandscape();G.mode='play';G.paused=G.inv=false;input.joy=null;input.atk=null;input.acts=[];input.go=null;last=performance.now();acc=0;
 // the game menu: only what makes sense here, and a way out
 for(const k of['list','main','exit'])pauseEl.querySelector(`[data-pm=${k}]`).style.display='none';
 if(!document.getElementById('coLeave')){const b=document.createElement('button');b.id='coLeave';b.textContent='Leave the co-op test';b.onclick=()=>{setPause(false);leave()};pauseEl.querySelector('.pmenu').append(b)}}
// two heroes cannot share one backpack, purse or "am I inside" flag: each reads their own
function split(r){const packs=[carried(),matePack];let picks=r.pickups;Object.defineProperty(r,'pack',{get:()=>packs[cur===1?1:0],set(){}});Object.defineProperty(r,'gold',{get:()=>golds[cur===1?1:0],set:v=>{golds[cur===1?1:0]=v}});
 Object.defineProperty(r,'pickups',{get:()=>picks,set:v=>{picks=v;cur=-1}});matePack.push=it=>{Array.prototype.push.call(matePack,it);net.send({k:'got',it:enc(it,1e-4)});return matePack.length}}
function openFloor(){const r=run;enterFloor(null,0);if(r.sub)tougher(r.sub);r.fl.portal=null;for(const s of r.fl.secrets||[]){const pin=[!!s.pin,!!s.pin];Object.defineProperty(s,'pin',{get:()=>pin[cur===1?1:0],set:v=>{pin[cur===1?1:0]=v}})}ctx=0;cur=-1;sendFloor()}
function startHost(h){if(!setMate(h)){net.send({k:'bad'});return}
 begin();const p=tag(makePlayer(save.cls),0);p.bag=supplies();matePack.length=Math.max(0,Math.min(PACK_MAX,h.pn|0));
 const lv=Math.min(save.lv[p.cls].l,mateHero.d.lv.l);run=baseRun({players:[p,newMate()],depth:Math.max(1,lv|0),nextBoss:1e9});split(run);
 for(const q of run.players){applyStats(q);q.hp=q.maxhp;q.mana=q.maxmana}openFloor()}
// the guest came back after the link broke: same heroes, everything sent again
function resume(h){if(h&&h.cls===mateHero.cls)fromGuest({k:'hero',hero:h});else if(setMate(h)){const old=run.players[1],p=newMate();p.x=old.x;p.y=old.y;run.players[1]=p;run.allies=[];applyStats(p);p.hp=p.maxhp;p.mana=p.maxmana;ctx=0;cur=-1}sendFloor()}
function hostStep(dt){const r=run;const s0=r.shake,hurt=r.players[0].hp,idle=G.paused||needRotate();cur=ctx=0;
 const away=performance.now()-lastIn>3000;r.players[1].sanct=false;
 const cmds={0:idle?{}:readInput(),1:mateCmd()};if(away)r.players[1].ifr=Math.max(r.players[1].ifr,.1);// nobody at the controls: monsters can't hurt them
 step(dt,cmds);ctx=0;cur=-1;
 if(run!==r)return;for(const p of r.players)if(!p.alive&&(p.back-=dt)<=0)stand(p);
 if(r.shake>s0+.01&&r.players[0].hp>=hurt)net.send({k:'shake',v:enc(r.shake,.01)})}
function stand(p){const r=run,o=r.players.find(q=>q!==p&&q.alive),at=o||{x:r.fl.start.x+.5,y:r.fl.start.y+.5};p.alive=true;p.x=at.x;p.y=at.y;p.hp=p.maxhp;p.mana=p.maxmana;p.ifr=2;p.back=0;p.goTo=p.dash=null;fx({kind:'ring',x:p.x,y:p.y,col:'#8fd36a',t:.8,max:.8,rad:1.6})}

/* ---- the guest's phone ---- */
let objs=new Map(),clock=null,seq=0,pend=[],bx=0,by=0,offx=0,offy=0,held=0,unsent=0,quiet=false,heroSent='';
const at=i=>run.players[1-i];// heroes are numbered as the host sees them
function dec(v){if(!v||typeof v!=='object')return v;if(Array.isArray(v))return v.map(dec);if('$p' in v)return at(v.$p);if('$' in v)return objs.get(v.$)||null;const o={};for(const k in v)o[k]=dec(v[k]);return o}
function sprite(o){if(!o.sprK||SPR[o.sprK])return;const k=o.sprK,own=o.p&&SPR[o.p.sprK];SPR[k]=k==='ally_twin'&&own?own:k==='ally_giant'?SPR.colossus:k.startsWith('ally_')?SPR.hound:SPR[composeHero('warrior',{})]}
function fill(o,c){for(const k in c)o[k]=dec(c[k]);if(c.sprK)sprite(o)}
function guestFloor(m){if(!setMate(m.hero))return;const first=!live;if(first)begin();const old=run;ctx=0;
 const p=first?tag(makePlayer(save.cls),0):old.players[0],q=newMate();if(first)p.bag=supplies();
 run=baseRun({players:[p,q],pack:carried(),seed:m.seed,depth:m.depth,nextBoss:1e9});const r=run;r.time=m.time;r.gold=golds[0];floorN=m.n;
 const fl=genFloor((r.seed+r.depth*7919)>>>0,r.depth,null,0);r.fl=fl;r.enemies=[];TR.reset(r);r.pickups=[];r.chestList=fl.chests.map(c=>Object.assign({open:false},c));r.boss=r.sub=null;r.relics=[];r.cell=null;r.inv=[];
 fl.portal=null;r.explored=new Uint8Array(fl.w*fl.h);r.flow=null;r.flowT=1e9;mini.reset(fl);r.spawnTot=m.tot;r.spawnMet=false;
 for(const s of[p,q]){applyStats(s);if(first){s.hp=s.maxhp;s.mana=s.maxmana}}ctx=0;
 p.x=bx=m.you.x;p.y=by=m.you.y;q.x=p.x;q.y=p.y;q._b=[];cam.x=p.x;cam.y=p.y;offx=offy=0;objs=new Map();pend=[];seq=0;unsent=0;clock=null;held=0;hidePeek();
 toast(`Floor ${r.depth} · playing with ${mateHero.n}`,'#8fd36a')}
function guestWorld(m){const r=run,fl=r.fl;
 for(const[li,id]of m.a||[])objs.set(id,{_id:id,_n:LISTS[li]});
 for(const[li,id,c]of m.a||[]){const o=objs.get(id),n=LISTS[li];fill(o,c);if(n==='shots')o.hit=new Set();if(n==='enemies'||n==='allies')o._b=[];if(!ONCE.has(n)||o.t>0)r[n].push(o);if(ONCE.has(n))objs.delete(id)}
 for(const[id,c]of m.s||[]){const o=objs.get(id);if(!o)continue;const hp=o.hp;fill(o,c);if(o._n==='enemies'&&o.hp<hp)bleed(o)}
 for(const s of m.x||[]){const id=Math.abs(s),o=objs.get(id);if(!o)continue;objs.delete(id);const L=r[o._n],i=L.indexOf(o);if(i>=0)L.splice(i,1);if(s<0)gore(o,o.unstable?1.8:1)}
 if(m.p)m.p.forEach((c,i)=>{if(!c)return;const p=at(i),fl0=p.flash;fill(p,c);if(p===r.players[0]&&p.flash>.1&&!(fl0>.05))r.shake=.25});
 if(m.st){const L=save.lv[save.cls];L.l=m.st[0];L.x=m.st[1];r.gold=golds[0]=m.st[2]}
 const f=m.f;if(!f)return;
 if(f.doors)for(const g of f.doors)if(!fl.doorsOpen[g]){openDoors(g);r.msg=null}r.flowT=1e9;
 if(f.chests)for(const i of f.chests)r.chestList[i].open=true;if(f.wells)for(const i of f.wells)fl.wells[i].used=true;
 if(f.sec)f.sec.forEach(([t,found],i)=>{const s=fl.secrets[i];fl.t[s.door.y*fl.w+s.door.x]=t;if(found&&!s.found){s.found=true;revealSecret(s)}})}
function guestPos(m){const r=run,p=r.players[0],now=performance.now()/1000,t=m.t/1000;{const q=performance.now()-m.c;if(m.c&&q>=0&&q<9000)rtt=rtt?rtt*.9+q*.1:q}
 const o=t-now;if(clock==null||o>clock||clock-o>1)clock=o;else clock-=Math.min(.002,clock-o);
 if(guestPos.t>m.t&&guestPos.n===m.n)return;guestPos.t=m.t;guestPos.n=m.n;// came late
 const put=(e,x,y)=>{if(!e||!e._b)return;const b=e._b,l=b[b.length-1];if(l&&hyp(x-l[1],y-l[2])>2.5)b.length=0;b.push([t,x,y]);if(b.length>12)b.shift()};
 put(r.players[1],m.h[0],m.h[1]);for(let i=0;i<m.e.length;i+=3)put(objs.get(m.e[i]),m.e[i+1]/100,m.e[i+2]/100);
 while(pend.length&&pend[0].s<=m.a)pend.shift();held=m.g[2];const ox=p.x,oy=p.y;p.x=m.g[0];p.y=m.g[1];if(!held)for(const c of pend)stepMove(p,c,STEP);
 bx=p.x;by=p.y;offx=ox-bx;offy=oy-by;if(hyp(offx,offy)>3)offx=offy=0;p.x=bx+offx;p.y=by+offy}
function between(e,t){const b=e._b;if(!b||!b.length)return;while(b.length>2&&b[1][0]<=t)b.shift();const a=b[0],c=b[1];if(!c||t<=a[0]){e.x=a[1];e.y=a[2];return}const k=Math.min(1.15,(t-a[0])/(c[0]-a[0]));e.x=a[1]+(c[1]-a[1])*k;e.y=a[2]+(c[2]-a[2])*k}
function sendAct(c){for(const a of c.acts||[])net.send({k:'act',a});const g=c.go;if(!g)return;
 if(g.chest)net.send({k:'go',ch:run.chestList.indexOf(g.chest)});else if(g.well)net.send({k:'go',w:run.fl.wells.indexOf(g.well)});else if(g._id)net.send({k:'go',p:g._id})}
const age=(o,dt)=>{for(const k in o)if(TIMER.has(k)&&typeof o[k]==='number')o[k]-=dt};
function guestStep(dt){const r=run,p=r.players[0],c=G.paused||needRotate()?{mx:0,my:0}:readInput();sendAct(c);
 // walk at once; the host confirms it later
 const q={s:seq++,mx:Math.round(cl1(c.mx)*100)/100,my:Math.round(cl1(c.my)*100)/100,attack:!!c.attack};pend.push(q);if(pend.length>150)pend.shift();unsent++;
 const m=hyp(q.mx,q.my);if(m>.12&&p.alive&&!stuck(p)&&!p.dash)p.face={x:q.mx/m,y:q.my/m};
 if(!held){p.x=bx;p.y=by;stepMove(p,q,dt);bx=p.x;by=p.y}const k=Math.exp(-14*dt);offx*=k;offy*=k;p.x=bx+offx;p.y=by+offy;
 // everything that only counts down, flies or fades goes on by the game's own step, with nobody in it
 const keep={};for(const n of['players','enemies','allies','proj','haz','tele','bombs']){keep[n]=r[n];r[n]=[]}
 quiet=true;try{step(dt,{})}finally{quiet=false;for(const n in keep)r[n]=keep[n]}r.flowT=1e9;
 for(const e of r.enemies)age(e,dt);for(const h of r.players){age(h,dt);for(const n of TMAP)for(const j in h[n])if(h[n][j]>0)h[n][j]=Math.max(0,h[n][j]-dt);if(h.knife&&(h.knife.t-=dt)<=0)h.knife=null;if(h.bleed)trailBlood(h)}
 for(const n of['haz','tele','bombs'])for(const o of r[n])o.t=Math.max(.01,o.t-dt);
 for(const b of r.proj){const x=b.x+b.vx*dt,y=b.y+b.vy*dt;if(!wall(Math.floor(x),Math.floor(y))){b.x=x;b.y=y}}}
function guestSend(){const n=Math.min(pend.length,unsent+(net.mode==='direct'?5:0),60),L=pend.slice(-n);unsent=0;if(L.length)net.fast({k:'i',n:floorN,s:L[0].s,i:L.map(c=>[Math.round(c.mx*100),Math.round(c.my*100),c.attack?1:0]),c:Math.round(performance.now())})}
function tellHero(){const h=myHero(),s=JSON.stringify(h.d.gear)+JSON.stringify([h.d.sk,h.d.eq,h.d.tsk,h.d.attr,h.d.boons,h.pn]);if(s===heroSent)return;heroSent=s;net.send({k:'hero',hero:h})}
function fromHost(m){lastIn=performance.now();
 if(m.k==='floor'){guestFloor(m);return}if(m.k==='bye'){gone();return}if(m.k==='bad'){fail('That hero could not join.');return}if(!live)return;
 if(m.k==='w'&&m.n===floorN)guestWorld(m);else if(m.k==='p'&&m.n===floorN)guestPos(m);
 else if(m.k==='msg')toast(m.txt,m.col);else if(m.k==='shake')run.shake=Math.max(run.shake,Math.min(1,m.v));
 else if(m.k==='got'&&m.it){m.it.id=save.nid++;run.pack.push(m.it);tellHero()}
 else if(m.k==='hero'&&setMate(m.hero)){run.players[1].sprK=composeHero(mateHero.cls,mateHero.d.gear)}}

/* ---- co-op rules (KRA, 2026-12-28), all on the host ----
   Two heroes fight, so everything that fights back has more health than solo: RULES.hp times, Brutes RULES.brute times
   (KRA after the first test: 30% and, for Brutes, 40% off the first 2x. The solo Brute then lost 20%, so 1.5x that is still 40% off). Any item is equally likely, whatever the heroes' classes. Monsters whose item drop
   is a matter of luck get 5 more points of chance. Experience is not split: each hero gets all of it when they hurt the monster or are within XP_NEAR
   tiles of one who did. Heroes can't hurt each other: the game only ever aims a hero's attacks at monsters. */
const RULES={hp:1.4,brute:1.5,drop:.05},XP_NEAR=19*1.5;// the widest boss lair genFloor makes is 19 tiles (w=ri(15,19))
const tougher=e=>{const k=e.type==='brute'?RULES.brute:RULES.hp;e.hp*=k;e.maxhp*=k;return e};
let dying=null;const hurtBy=new WeakMap();// monster -> which heroes damaged it
function sharers(e){const P=run.players,by=e&&hurtBy.get(e);return P.map((p,i)=>p.alive&&(!e||(by&&by.size?by.has(i)||[...by].some(j=>hyp(P[j].x-p.x,P[j].y-p.y)<=XP_NEAR):hyp(e.x-p.x,e.y-p.y)<=XP_NEAR)))}
{const base={makeEnemy,makeSpawner,makeBoss,hitEnemy,gainXP,lootBase,lootItem,died:TR.died},rules=()=>on&&host&&live;
makeEnemy=(...a)=>{const e=base.makeEnemy(...a);return rules()?tougher(e):e};makeSpawner=(...a)=>{const e=base.makeSpawner(...a);return rules()?tougher(e):e};makeBoss=(...a)=>{const e=base.makeBoss(...a);return rules()?tougher(e):e};
hitEnemy=(e,amt,p,...a)=>{const hp=e.hp;base.hitEnemy(e,amt,p,...a);if(!rules()||!p||!(e.hp<hp))return;const i=run.players.indexOf(p);if(i<0)return;if(!hurtBy.has(e))hurtBy.set(e,new Set());hurtBy.get(e).add(i)};
TR.died=e=>{base.died(e);if(!rules())return;dying=e;if(!(e.spawner||e.boss||e.subboss||e.cond||e.minion||e.risen)&&Math.random()<RULES.drop)dropItem(e.x,e.y,e.elite?.4:0)};
gainXP=amt=>{if(!rules()){base.gainXP(amt);return}const r=run,P=r.players,S=sharers(dying);dying=null;try{P.forEach((p,i)=>{if(S[i]){cur=i;r.players=[p];base.gainXP(amt)}})}finally{r.players=P;cur=-1;ctx=0}};
lootBase=cls=>rules()?rand(Object.keys(BASES).filter(k=>!BASES[k].quest)):base.lootBase(cls);
// an item's level is that of either hero, by chance
lootItem=(d,cls,o)=>{if(!rules())return base.lootItem(d,cls,o);const own=save.cls;ctx=Math.random()<.5?1:0;try{return base.lootItem(d,ctx?mateHero.cls:own,o)}finally{ctx=0}}}

/* ---- the game's own functions, changed while a co-op game runs ---- */
{const base={frame,toast,fx,hurtPlayer,killPlayer,nextFloor,endRun,useItem,showFountain,tapWorld};
frame=now=>{if(!on){base.frame(now);return}requestAnimationFrame(frame);const dt=Math.min(.1,(now-last)/1000);last=now;if(!live)return;acc+=dt;
 while(acc>=STEP&&live){acc-=STEP;host?hostStep(STEP):guestStep(STEP)}
 const direct=net.mode==='direct';tickT+=dt;
 if(net.mode&&tickT>=(host?direct?1/20:1/8:direct?1/30:1/10)){tickT=0;host?hostTell():guestSend()}
 if(++frames%15===0&&net.mode)tellHero();
 if(!host){const t=now/1000+(clock||0)-(direct?.1:.25);between(run.players[1],t);for(const e of run.enemies)between(e,t);for(const e of run.allies)between(e,t);
  for(const k of run.pickups.filter(k=>!k._id)){net.send({k:'drop',it:k.it,dx:k.x-run.players[0].x,dy:k.y-run.players[0].y})}if(run.pickups.some(k=>!k._id))run.pickups=run.pickups.filter(k=>k._id)}
 try{render();overlay()}catch(err){resize();throw err}finally{ctx=0;cur=-1}if(needRotate())rotatePrompt()};
toast=(txt,col)=>{if(!on||!host||!live){if(!quiet)base.toast(txt,col);return}if(cur!==1)base.toast(txt,col);if(cur!==0)net.send({k:'msg',txt,col})};
fx=o=>{if(!quiet)base.fx(o)};
hurtPlayer=(p,...a)=>{const s=run.shake;base.hurtPlayer(p,...a);if(on&&run.players[1]===p)run.shake=s};
killPlayer=p=>{base.killPlayer(p);if(on&&!p.alive){run.over=0;p.back=BACK;p.goTo=p.dash=null}};
nextFloor=()=>{if(!on){base.nextFloor();return}run.depth++;openFloor()};
endRun=(kind,pt)=>{if(!on){base.endRun(kind,pt);return}leave()};
useItem=(p,k)=>{if(on&&(k==='scroll'||k==='reveal')){toast('Scrolls are off in the co-op test','#9ac0ff');return}base.useItem(p,k)};
showFountain=sr=>{if(!on){base.showFountain(sr);return}toast('The fountain is off in the co-op test','#9ac0ff')};
tapWorld=(tx,ty)=>{if(!on||host)return base.tapWorld(tx,ty);const fl=run.fl,p=run.players[0],by=(x,y)=>hyp(p.x-x-.5,p.y-y-.5)<=3.5;if(!p.alive)return false;
 for(const s of fl.secrets||[]){const d=s.door,f=s.fountain;if(tx===d.x&&ty===d.y&&by(d.x,d.y)&&fl.t[ty*fl.w+tx]===1||f&&Math.abs(tx-f.x)<=1&&Math.abs(ty-f.y)<=1&&by(f.x,f.y)){net.send({k:'tap',x:tx,y:ty});return true}}return false};}

// name and health over the other hero, an arrow when they are off the screen, and how good the link is
function overlay(){const r=run,p=r.players[0],q=r.players[1],v=G.view;if(!v)return;const x=v.ox+q.x*TS,y=v.oy+q.y*TS;X.save();X.textAlign='center';X.lineWidth=3;X.strokeStyle='#000';
 const L=layout(),x0=30,x1=W-30,y0=110,y1=L.hp.y-L.g-30;
 if(x>0&&x<W&&y>40&&y<y1+20){if(q.alive){X.font='700 12px Inter,sans-serif';X.fillStyle='#8fd0ff';X.strokeText(mateHero.n,x,y-TS*1.15);X.fillText(mateHero.n,x,y-TS*1.15);X.fillStyle='#000a';X.fillRect(x-TS*.5,y-TS*1.05,TS,5);X.fillStyle='#6ad06a';X.fillRect(x-TS*.5,y-TS*1.05,TS*Math.max(0,Math.min(1,q.hp/q.maxhp)),5)}}
 else{const a=Math.atan2(y-H/2,x-W/2),k=Math.min(Math.abs((W/2-34)/(Math.cos(a)||1e-6)),Math.abs(((y1-y0)/2)/(Math.sin(a)||1e-6))),ax=W/2+Math.cos(a)*k,ay=(y0+y1)/2+Math.sin(a)*k;
  X.save();X.translate(ax,ay);X.rotate(a);X.fillStyle='#8fd0ff';X.beginPath();X.moveTo(13,0);X.lineTo(-7,-8);X.lineTo(-7,8);X.closePath();X.stroke();X.fill();X.restore();X.font='700 11px Inter,sans-serif';X.strokeText(mateHero.n,Math.max(50,Math.min(W-50,ax)),ay+22);X.fillText(mateHero.n,Math.max(50,Math.min(W-50,ax)),ay+22)}
 const wait=performance.now()-lastIn>2000;
 X.textAlign='left';X.font='600 11px Inter,sans-serif';X.fillStyle=wait?'#ff8a6a':'#b8c8d8';const t=wait?`Waiting for ${mateHero.n}…`:(net.mode==='direct'?'Direct link':net.mode==='relay'?'Slow link (through the server)':'Reconnecting…')+(host||!rtt?'':` · ${Math.round(rtt)} ms`);X.strokeText(t,14,122);X.fillText(t,14,122);
 if(!p.alive){X.textAlign='center';X.font='800 22px Cinzel,serif';X.fillStyle='#ff6b5b';const s=`You fell · back in ${Math.max(1,Math.ceil(p.back||0))}`;X.strokeText(s,W/2,H*.3);X.fillText(s,W/2,H*.3)}X.restore()}

/* ---- menu ---- */
const box=h=>{sheetEl.innerHTML=`<div class="backdrop"></div><div class="sheet" id="coopSheet">${h}</div>`;sheetEl.classList.remove('hidden')};
const el=id=>document.getElementById(id);
function reload(){on=true;live=false;location.reload()}
function leave(){if(net)net.close();on=true;live=false;setTimeout(()=>location.reload(),250)}
function gone(){if(net)net.close();live=false;const n=mateHero?mateHero.n:'The other player';box(`<h2>${esc(n)} left the game</h2><p class="help">Nothing from the test was saved.</p><button id="coBack" class="big">Back to the title</button>`);el('coBack').onclick=reload}
function fail(t){if(net)net.close();net=null;box(`<h2>Could not connect</h2><p class="help">${t}</p><button id="coBack" class="big">Back</button>`);el('coBack').onclick=()=>live?reload():show()}
function connect(h,c){host=h;code=c;let joined=false;const slow=setTimeout(()=>{if(!joined)fail('The connection service did not answer. Check that this phone is online and try again.')},15000);
 net=COOPNET.open({cfg:CFG,code:c,host:h,ver:VER,on:{
  room(s){if(s==='joined'){joined=true;clearTimeout(slow)}else if(s==='refused'){clearTimeout(slow);fail('The connection service refused this phone.')}},
  full(){fail('That game already has two players.')},old(){fail('The two phones have different versions of the game. Close and reopen the app on both.')},
  idle:()=>performance.now()-lastIn>5000,
  up(){lastIn=performance.now();tickT=0;if(!host){heroSent='';net.send({k:'join',hero:myHero()})}},down(){},
  msg(m){if(!m||!net)return;try{host?fromGuest(m):fromHost(m)}finally{ctx=0;cur=-1}}}})}
function show(){const ch=activeChar();
 if(!CFG.url){box('<h2>Play together</h2><p class="help">The connection service is not set up yet.</p><button id="coX" class="big">Close</button>');el('coX').onclick=closeSheet;return}
 const make=slotsFull()?'':`<p class="help">${ch?'Or make a new hero for the test:':'Make a hero for the test:'}</p><div class="row">${Object.keys(CLASSES).map(k=>`<button data-comake="${k}">${CLASSES[k].name}</button>`).join('')}</div>`;
 box(`<h2>Play together</h2><p class="help">${ch?`You play as <b>${esc(heroName(ch))}</b>, level ${save.lv[ch.cls].l}. `:''}Nothing that happens in a co-op game is saved.</p>${make}
 ${ch?`<button id="coHost" class="big">Host a game</button><p class="help">Or type your friend's room code:</p><div class="row"><input id="coCode" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CODE" style="flex:1;min-width:0;padding:10px;font:800 20px Inter,sans-serif;letter-spacing:4px;text-align:center;text-transform:uppercase;background:#0d0a08;color:#f0e6d4;border:2px solid #5a4a32;border-radius:3px"><button id="coJoin">Join</button></div>`:''}
 <button id="coX" style="width:100%;margin-top:12px">Close</button>`);
 el('coX').onclick=closeSheet;
 for(const b of el('coopSheet').querySelectorAll('[data-comake]'))b.onclick=()=>{createChar(b.dataset.comake,'',false);showMenu();show()};
 if(!ch)return;
 el('coHost').onclick=()=>{const c=COOPNET.code();box(`<h2>Your room code</h2><p style="font:800 38px Inter,sans-serif;letter-spacing:8px;text-align:center;color:#f0c070;margin:14px 0;user-select:text">${c}</p><p class="help">Your friend opens Play Together, types this code and taps Join. The game starts by itself.</p><button id="coX" style="width:100%">Cancel</button>`);el('coX').onclick=()=>{net.close();net=null;show()};connect(true,c)};
 el('coJoin').onclick=()=>{const c=el('coCode').value.toUpperCase().replace(/[^A-Z0-9]/g,'');if(c.length!==6){el('coCode').focus();return}
  box(`<h2>Joining ${c}…</h2><p class="help">This takes a few seconds. The other phone has to stay on its room code screen.</p><button id="coX" style="width:100%">Cancel</button>`);el('coX').onclick=()=>{net.close();net=null;show()};connect(false,c)}}
{const b=document.createElement('button');b.id='coopBtn';b.innerHTML='Play Together<small>two-player test</small>';b.onclick=show;menuEl.prepend(b)}
return{get run(){return run},get net(){return net},get rtt(){return rtt},get host(){return host},get inq(){return inq.size},get off(){return hyp(offx,offy)},kill:e=>{TR.died(e);gainXP(e.xp)},near:XP_NEAR}})();
