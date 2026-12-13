import {recordingURL} from './recording-index.js?v=yj-1213-exam-1';
import {listeningKinds,weeklyPaper,isWeeklySource} from './jiufen.js?v=yj-1213-exam-1';
import {emptyListening,hasClipPractice} from './listening.js?v=yj-1213-exam-1';

const labels={cambridge:'剑雅',jiufen:'九分',hotlist:'DDDD 热榜'};
const section=c=>c.category+'/'+c.sourceId+'/'+c.part;
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const fmt=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
const sourceOf=c=>c.category==='cambridge'
 ? c.sourceId.replace(/^c(\d+)-t(\d+).*$/,'剑雅 $1 · Test $2') : labels[c.category];
// Original clips keep their own drafts and replay flags after grouping.
const recordId=(c,n)=>c.questions.find(q=>q.n===n)?.recordId||c.id;
const cueLines=q=>q.cue||[q.s,q.endLine??q.spokenEnd?.s??q.s];
// Keep complete utterances together. The same sentence can serve two successive questions.
export function questionSteps(clips){
 return clips.flatMap(c=>{
  const spans=c.questions.map(cueLines);
  return c.questions.map((q,i)=>{
   const [first,last]=spans[i];
   const prev=spans[i-1],next=spans[i+1];
   // Between independent cues the next question gets the lead-in, except a spelling
   // continuation which belongs to the preceding answer.
   function boundary(left,right){
    let at=left[1]+1;
    while(at<right[0]&&/\b(?:[A-Z][\s.-]){2,}[A-Z]\b/.test(c.lines[at][2]))at++;
    return at;
   }
   const lo=!prev?0:prev[1]<first?boundary(prev,spans[i]):first;
   const hi=!next?c.lines.length-1:last<next[0]?boundary(spans[i],next)-1:last;
   const a=c.lines[lo][0],b=c.lines[hi][1];
   const start=lo?Math.max(0,a-.1,Math.min(a,c.lines[lo-1][1])):0;
   const end=hi<c.lines.length-1?Math.min(c.duration,b+.1,Math.max(b,c.lines[hi+1][0])):c.duration;
   return {clip:c,question:q,lines:[lo,hi],range:[start,end]};
  });
 });
}

const playIcon='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4Q7 2 9 3L21 11Q22 12 21 13L9 21Q7 22 7 20Z"/></svg>';
const pauseIcon='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1"/><rect x="14" y="4" width="5" height="16" rx="1"/></svg>';
const template=wrap=>`<div class="linked" id="player" hidden><header><div class="top">
 <a class="home-link" href="#listening" aria-label="返回听力"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m14 5-7 7 7 7"/></svg>听力</a>
 <div class="mini-nav"><button class="drill" id="queue" hidden>待回听 0</button></div>
</div></header>
<main id="exercise" class="practice" hidden>
 <section class="heading"><div><p class="clip-meta" id="meta"></p><h1 id="title"></h1></div></section>
 <div class="controls-bar">
  <div class="controls"><button class="mainplay" id="play" aria-label="播放"></button>
   <button class="minor" id="redo" aria-label="回退五秒" title="回退五秒"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 6.8a9 9 0 1 1-1.4 9M5.5 2v5h5"/><text stroke="none" fill="currentColor" x="9" y="16.4" font-size="11" font-weight="600">5</text></svg></button></div>
  <div class="wave" id="wave"><svg viewBox="0 0 744 46" preserveAspectRatio="none" aria-hidden="true"></svg><input id="seek" aria-label="录音位置" type="range" min="0" value="0" step=".01"></div>
  <span class="clock" id="counter"></span><select class="speed" id="speed" aria-label="播放速度"><option value=".75">0.75×</option><option selected value="1">1.0×</option><option value="1.25">1.25×</option></select>
 </div><p role="status" id="status"></p>
 <div class="panes"><section class="questions">
  <div class="row"><h2 id="sub"></h2><span class="eyebrow" id="state"></span></div>
  <div id="tasks"></div><div class="task-actions"><button class="pill" id="restart">再听一遍</button><button class="compare" id="check">听完对照</button><button class="pill" id="next" hidden>下一题</button></div>
  </section>
 <section class="script" id="script" hidden></section></div>
 <div class="under"><span id="saved"></span></div>
</main>
<audio id="track" preload="auto"></audio></div>
<div id="catalog" hidden>${wrap(`<div class="listen-tools">
  <div id="parts" class="part-tabs" role="group" aria-label="按 Part 选择"></div>
  <div id="filters">
   <nav id="books" aria-label="题目来源">${['cambridge','jiufen'].map(id=>`<button data-tab="${id}">${labels[id]}</button>`).join('')}</nav>
   <button id="browse" hidden>返回选题</button>
   <select id="kind" aria-label="按题型筛选篇目" hidden></select>
   <input type="search" id="find" placeholder="搜题" aria-label="搜索篇名或题号">
  </div>
  <div id="list-actions"><button id="continue-clip" hidden></button></div>
 </div>
 <div id="choices" aria-label="篇目"></div>`)}</div>`;

const catalogues=new Map();
function loadCatalogue(file){
 if(!catalogues.has(file)){
  const pending=fetch(new URL('../data/'+file+'.json',import.meta.url)).then(response=>{
   if(!response.ok)throw Error('原声小题目录加载失败');
   return response.json();
  });
  catalogues.set(file,pending);
  pending.catch(()=>catalogues.delete(file));
 }
 return catalogues.get(file);
}

export async function loadClips(route){
 const [fills,pairs]=await Promise.all(['linked-listening','listening-paraphrase'].map(loadCatalogue));
 if(route.startsWith('listening/weekly/')){
  const {weeklyTrack}=await import('./weekly-listening.js?v=yj-1213-exam-1');
  return [await weeklyTrack(weeklyPaper(route.split('/')[2]),fills,pairs)];
 }
 return practiceClips(fills,pairs);
}

const kindOf=c=>c.kind||'fill';
const matchesType=(c,type)=>!type||(type==='pairs'?!!c.kind:kindOf(c)===type);
const bookNumber=c=>Number(/^c(\d+)-/.exec(c.sourceId)?.[1]||0);

// A paper can contain both fill-ins and choice questions. Keep one title and the original question order.
export function practiceClips(fills,pairs){
 const groups=new Map();
 for(const item of [...pairs,...fills]){
  const ranked=isWeeklySource(item.sourceId)??(item.category==='hotlist');
  const category=item.category==='cambridge'?'cambridge':ranked?'hotlist':'jiufen';
  const c=category===item.category?item:{...item,category};
  const key=section(c);
  if(!groups.has(key))groups.set(key,[]);
  const group=groups.get(key);
  group.push(!group.length||c.title===group[0].title?c:{...c,title:group[0].title});
 }
 return Array.from(groups.values()).sort((a,b)=>bookNumber(b[0])-bookNumber(a[0])||
  a[0].sourceId.localeCompare(b[0].sourceId,'en',{numeric:true})).flatMap(group=>
   group.sort((a,b)=>a.questions[0].n-b.questions[0].n));
}

// Keep notes, replay marks and practice on the original record IDs, even for a whole paper.
export function saveClip(state,id,{input,replay,practiced,lastN},now=Date.now()){
 const listening=state.listening||emptyListening(),linked={...listening.linked};
 for(const key of Array.isArray(id)?id:[id]){
  const entry={inputs:{},replay:[],...linked[key],at:now};
  if(input)entry.inputs={...entry.inputs,[input.n]:input.value};
  if(replay){
   const selected=new Set(entry.replay);
   if(replay.keep)selected.add(replay.n);else selected.delete(replay.n);
   entry.replay=[...selected];
  }
  if(practiced)entry.practiced=true;
  if(lastN!=null)entry.lastN=lastN;
  linked[key]=entry;
 }
 return {...state,updatedAt:now,listening:{...listening,linked}};
}

export function mountPlayer(root,source,store,syncButton,route='listening/practice',wrap=body=>body,sources={}){
 const whole=route.startsWith('listening/weekly/');
 // Keep old direct links to extra comparisons, without duplicating the original fill-ins.
 const clips=source.filter(c=>c.kind!=='paraphrase');
 const library=clips.filter(c=>c.category!=='hotlist');
 const zh=c=>c.category==='jiufen'?(sources[c.sourceId]?.title||'').replace(/^九分原声\s*·\s*/,''):'';
 root.innerHTML=template(whole?body=>body:wrap);
 const $=id=>root.querySelector('#'+id),audio=$('track'),catalog=$('catalog');
 const mini=root.querySelector('.mini-nav');
 const trackUrl=whole?URL.createObjectURL(clips[0].audio):null;
 const home=root.querySelector('.home-link');
 home.lastChild.textContent=whole?'DDDD 7 天热榜':'返回选题';
 home.setAttribute('aria-label',whole?'返回 DDDD 7 天热榜':'返回选题');
 $('exercise').classList.toggle('whole',whole);
 const events=new AbortController(), {signal}=events;
 const records=()=>store.state.listening?.linked||{};
 const byId=new Map(source.map(c=>[c.id,c]));
 for(const c of clips)for(const q of c.questions)if(q.recordId)byId.set(q.recordId,c);
 const collections=Object.fromEntries(Object.keys(labels).map(k=>[k,library.filter(c=>c.category===k)]));
 const parts=new Map();
 for(const c of clips){
  if(!parts.has(section(c)))parts.set(section(c),[]);
  parts.get(section(c)).push(c);
 }
 let category='cambridge',part=1,type='',marked=false;
 let lastRequest,backPosition=0;
 let steps=[],position=0,drill=false;
 let current,one=null,review=false,bilingual=true,active=-1,following=true,frame,stopAt=null;
 let answers={},retry='',pending=0,queue=[],list=[],lastSaved;
 const covers=(q,i)=>q.s!=null&&q.s<=i&&i<=(q.endLine??q.spokenEnd?.s??q.s);
 const questionRange=q=>[current.lines[q.s][0],current.lines[q.endLine??q.spokenEnd?.s??q.s][1]];
 const range=()=>steps[position]?.range||[0,current.duration];
 // The public player uses the original recordings. All controls stay relative to the selected clip.
 const origin=()=>whole?0:current.start;
 const clipTime=()=>audio.currentTime-origin();
 const seekTime=at=>{audio.currentTime=origin()+at;};
 const editing=()=>pending>0||$('tasks').contains(document.activeElement);
 const entry=(c,n)=>records()[recordId(c,n)];
 const picked=(c,n)=>entry(c,n)?.replay.includes(n)??false;
 function latest(items){
  let result,at=0;
  for(const clip of items)for(const question of clip.questions){
   const saved=entry(clip,question.n);
   if(saved&&saved.at>at&&(saved.lastN==null||saved.lastN===question.n)){
    at=saved.at;result={clip,question};
   }
  }
  return result;
 }

 function refresh(){
  if(location.hash!==lastRequest){
   lastRequest=location.hash;
   const params=new URLSearchParams(location.hash.split('?')[1]);
   const selected=whole?clips[0]:byId.get(params.get('clip'));
   type=params.get('type')||'';
   if(selected){
    const old=selected.questions.find(q=>q.recordId===params.get('clip'));
    openPaper(selected,+params.get('q')||old?.n||selected.questions[0].n,!whole&&params.get('replay')==='1');
   }else{
    const last=latest(library);
    const desired=params.get('source');
    category=['cambridge','jiufen'].includes(desired)?desired:last?.clip.category||'cambridge';
    part=Number(params.get('part'))||(route==='listening/paraphrase'?2:route==='listening/connected'?1:last?.clip.part||1);
    directory(marked,!!current);
   }
  }
  const entries=records();
  if(!pending && entries!==lastSaved){
   lastSaved=entries;
   queue=Object.entries(entries).flatMap(([id,r])=>{
    const c=byId.get(id);
    return c&&(whole||c.category!=='hotlist')?c.questions.filter(q=>recordId(c,q.n)===id&&r.replay.includes(q.n)).map(q=>[c,q]):[];
   });
   $('queue').textContent='待回听 '+queue.length;
   $('queue').disabled=!queue.length;
   $('queue').hidden=!queue.length||(whole&&!review);
   if(!catalog.hidden&&marked)directory(true);
   for(const btn of $('tasks').querySelectorAll('[data-keep]')){
    const keep=picked(current,+btn.dataset.keep);
    btn.textContent=keep?'已留待回听':'＋ 留待回听';
    btn.setAttribute('aria-pressed',keep);
   }
   if(!review&&!drill){
    for(const option of $('tasks').querySelectorAll('[data-option]')){
     const n=+option.dataset.n;
     answers[n]=entry(current,n)?.inputs[n]??'';
     option.setAttribute('aria-pressed',answers[n]===option.dataset.option);
    }
    for(const input of $('tasks').querySelectorAll('input')){
     const n=+input.dataset.n, text=entry(current,n)?.inputs[n]??'';
     if(input!==document.activeElement && input.value!==text)answers[n]=input.value=text;
    }
   }
  }
  if(catalog.hidden)$('saved').innerHTML=store.identity?syncButton():'试学记录保留到刷新页面为止';
 }
 function save(change){
  const id=change.practiced
   ? [...new Set((one?[one]:current.questions).map(q=>q.recordId||current.id))]
   : recordId(current,change.input?.n??change.replay?.n??one?.n??current.questions[0].n);
  if(one&&!drill)change={...change,lastN:one.n};
  if(change.practiced&&id.every(key=>records()[key]?.practiced))return;
  ++pending;
  store.update(s=>saveClip(s,id,change)).catch(e=>{
   if(!signal.aborted)$('status').textContent=e.message;
  }).finally(()=>{--pending;if(!signal.aborted)refresh();});
 }
 function playState(){
  $('play').innerHTML=audio.paused?playIcon:pauseIcon;
  $('play').setAttribute('aria-label',audio.paused?'播放':'暂停');
 }
 function follow(){
  const line=$('lines')?.querySelector('.live');
  if(line)$('lines').scrollTop+=line.getBoundingClientRect().top-$('lines').getBoundingClientRect().top-($('lines').clientHeight-line.offsetHeight)*.4;
 }
 function tick(){
  const [a,b]=range();
  if(!audio.paused&&clipTime()>=(stopAt??b)){
   audio.pause();
   if(stopAt===null&&!review)save({practiced:true});
   stopAt=null;
  }
  const t=Math.min(b,Math.max(a,clipTime()));
  $('seek').value=t;
  const length=Math.max(1,Math.round(b-a));
  $('counter').textContent=fmt(t>=b-.025?length:Math.min(length,t-a))+' / '+fmt(length);
  $('progress').setAttribute('width',744*(t-a)/(b-a));
  if(!review&&!whole)return;
  const i=Math.max(0,current.lines.findLastIndex(x=>x[0]<=t+.018));
  if(active===i)return;
  active=i;
  if(review)for(const el of $('lines').children)el.classList.toggle('live',Number(el.dataset.at)===i);
  const prompt=whole&&!review&&current.questions.find(q=>covers(q,i))?.prompt;
  for(const q of current.questions)$('q'+q.n)?.classList.toggle('current',covers(q,i)||!!prompt&&q.prompt===prompt);
  if(review&&following)follow();
 }
 function loop(){tick();if(!audio.paused)frame=requestAnimationFrame(loop);}
 function play(at,stop=null){
  if(audio.error)audio.load();
  following=true;stopAt=stop;seekTime(at);
  audio.playbackRate=+$('speed').value;
  audio.play().catch(e=>{if(e.name!=='AbortError'&&!signal.aborted)$('status').textContent='录音暂时无法播放，点播放重试。';});
  tick();follow();
 }
 function waves(){
  const [a,b]=range(), peaks=current.peaks, scale=peaks.length/current.duration;
  const bars=peaks.slice(Math.floor(a*scale),Math.ceil(b*scale)),w=744/bars.length;
  $('wave').querySelector('svg').innerHTML=`<defs><clipPath id="mask"><rect id="progress" height="46" width="0"/></clipPath><g id="bars">${bars.map((p,i)=>`<rect x="${w*i}" y="${(46-p)/2}" width="${w*.59}" height="${p}" rx="1.2"/>`).join('')}</g></defs><use href="#bars" fill="#b8c1c8"/><use href="#bars" fill="#e26328" clip-path="url(#mask)"/>`;
  $('seek').min=a;$('seek').max=b;
 }
 function captions(){
  $('script').hidden=!review;
  if(!review){$('script').replaceChildren();return;}
  const [first,last]=steps[position]?.lines||[0,current.lines.length-1];
  const included=i=>i>=first&&i<=last;
  const translated=current.lines.some((line,i)=>line[3]&&included(i));
  const tools=translated?`<div class="tool" id="modes"><button data-mode="en" aria-pressed="${!bilingual}">英文</button><button data-mode="zh" aria-pressed="${bilingual}">双语</button></div>`:'';
  const lines=current.lines.map(([a,,en,zh],i)=>{
   if(!included(i))return '';
   let text='',offset=0;
   const aligned=current.questions.filter(q=>covers(q,i)&&(!one||q===one));
   if(aligned.some(q=>q.prompt!=null)){
    const expressions=aligned.map(q=>q.spoken).filter(Boolean);
    for(const phrase of expressions){
     const at=en.toLowerCase().indexOf(phrase.toLowerCase());
     if(at>=0){text=esc(en.slice(0,at))+'<mark>'+esc(en.slice(at,at+phrase.length))+'</mark>';offset=en.length;break;}
    }
   }else for(const q of aligned){
    const [start,end]=q.s===i?q.span:q.spokenEnd.s===i?q.spokenEnd.span:[0,en.length];
    text+=esc(en.slice(offset,start))+'<mark>'+esc(en.slice(start,end))+'</mark>';
    offset=end;
   }
   text+=esc(en.slice(offset));
   return `<button class="transcript-line" data-at="${i}"><time>${fmt(a-range()[0])}</time><span lang="en">${text}${bilingual&&zh?`<span class="zh" lang="zh-CN">${esc(zh)}</span>`:''}</span></button>`;
  }).join('');
  $('script').innerHTML=`<div class="row"><h2>同步原文</h2>${tools}</div><div id="lines">${lines}</div>
    <div class="row"><p class="follow-tip">点句子重听${bilingual&&current.reference?' · 机器参考译文':''}</p>${last>first?'<button id="focus">回到当前句</button>':''}</div>`;
  active=-1;tick();follow();
 }
 function pairTask(q,qs,index,value,kept){
  const samePrompt=index>0&&q.prompt===qs[index-1].prompt;
  const options=q.options||[];
  const shared=samePrompt&&options.length&&JSON.stringify(options)===JSON.stringify(qs[index-1].options);
  const image=q.image&&qs.findIndex(item=>item.image===q.image)===index
   ?new URL('../data/listening-paraphrase/'+encodeURIComponent(q.image),import.meta.url).href:'';
  const map=image?`<a href="${image}" target="_blank" rel="noopener" aria-label="查看原题大图"><img class="pair-map" alt="原题配图" src="${image}"></a>`:'';
  const choices=options.map((text,i)=>`<button data-option="${i}" data-n="${q.n}" aria-pressed="${value===String(i)}"><b>${String.fromCharCode(65+i)}</b><span>${esc(text)}</span></button>`).join('');
  const mine=options.length?options[value]:value;
  const practice=options.length?`<div class="pair-options">${choices}</div>`:
   `<input class="pair-note" data-n="${q.n}" aria-label="第 ${q.n} 题听到的表达" placeholder="记下听到的说法（可选）" maxlength="120" autocomplete="off" spellcheck="false">`;
  const example=q.spoken||current.lines.slice(q.s,(q.endLine??q.s)+1).map(line=>line[2]).join(' ');
  return `<div class="question pair-item" id="q${q.n}">
   <span class="q-number">Q${q.n}</span><div>${map}
   ${samePrompt?'':`<div class="pair-prompt" lang="en">${esc(q.prompt)}</div>`}
   ${review?`
    ${mine&&mine!==q.target?`<p class="your">我的记录　${esc(mine)}</p>`:''}
    ${q.target&&q.target!==q.prompt?`<div class="pair-target" lang="en">${esc(q.target)}</div>`:''}
    <blockquote lang="en">${esc(example)}</blockquote>
    ${q.note?`<p class="cue-note">${esc(q.note)}</p>`:''}
    <div class="cue"><button data-line="${q.n}">${playIcon} 听原句</button><button data-keep="${q.n}" aria-pressed="${kept}">${kept?'已留待回听':'＋ 留待回听'}</button></div>`:
      shared?`<div class="pair-options compact">${options.map((text,i)=>`<button data-option="${i}" data-n="${q.n}" aria-label="${esc(text).replaceAll('"','&quot;')}" aria-pressed="${value===String(i)}">${String.fromCharCode(65+i)}</button>`).join('')}</div>`:practice}
   </div></div>`;
 }

 function draw(){
  root.querySelector('main').classList.toggle('practice',!review);
  const qs=one?[one]:current.questions;
  active=-1;
  const pairs=qs.some(q=>q.prompt!=null);
  if(whole)$('queue').hidden=!review||!queue.length;
  $('state').textContent=whole?'':(drill?'回听 · ':'')+(position+1)+' / '+steps.length;
  $('sub').textContent=whole?(review?'听后对照':pairs?'听录音，依次作答':'听录音，依次填写'):
   pairs?(review?'题目与录音':'听出题目换了哪种说法'):review?'原题与听辨':qs.length===1?'听录音，填空':'听录音，依次填写';
  if(!review&&!drill&&current.kind==='multiple'){
   const related=steps.filter(s=>s.question.prompt===one.prompt);
   const prior=related.slice(0,related.indexOf(steps[position]));
   const letters=prior.map(s=>entry(s.clip,s.question.n)?.inputs[s.question.n]).filter(Boolean).map(v=>String.fromCharCode(65+Number(v)));
   $('sub').textContent='多选 · 第 '+(prior.length+1)+' 个答案'+(letters.length?'（已选 '+letters.join('、')+'）':'');
  }
  $('tasks').innerHTML=qs.map((q,i)=>{
   const value=drill?retry:answers[q.n], kept=picked(current,q.n);
   if(q.prompt!=null)return pairTask(q,qs,i,value,kept);
   const slot=review?`<span class="solution">${esc(q.answer)}</span>`:`<input class="word" data-n="${q.n}" aria-label="第 ${q.n} 空" maxlength="120" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false" enterkeyhint="${i+1===qs.length?'done':'next'}">`;
   return `<div class="question" id="q${q.n}"><span class="q-number">Q${q.n}</span><div>${q.textOnly?`<span class="eyebrow">文字回忆 · 本题暂无录音</span>${review?"":`<p>${esc(q.note)}</p>`}`:'' }<div class="prompt" lang="en">${esc(q.before)}${slot}${esc(q.after)}</div>
    ${review?`${value?`<p class="your">我的输入　${esc(value)}</p>`:''}${q.pair?`<p class="cue-note" lang="en">${esc(q.pair)}</p>`:''}${q.note?`<p class="cue-note">${esc(q.note)}</p>`:''}
     ${q.textOnly?'':`<div class="cue">${q.word?`<button data-listen="${q.n}">${playIcon}听词</button>`:''}<button data-line="${q.n}">听原句</button><button data-keep="${q.n}" aria-pressed="${kept}">${kept?'已留待回听':'＋ 留待回听'}</button></div>`}`:''}
   </div></div>`;
  }).join('');
  for(const input of $('tasks').querySelectorAll('input'))input.value=drill?retry:answers[input.dataset.n]||'';
  $('check').textContent=review?'返回练习':'听完对照';
  $('check').className=review&&!whole?'pill':'compare';
  $('next').className=review?'compare':'pill';
  $('restart').hidden=review;
  $('restart').textContent=whole?'再听一遍':'重听';
  captions();tick();
 }
 function openPaper(c,n,replay=false){
  drill=replay;
  const items=c.kind==='paraphrase'?[c]:parts.get(section(c));
  steps=whole?[]:questionSteps(items);
  if(drill){
   const selected=steps.filter(({clip,question})=>picked(clip,question.n));
   if(selected.length)steps=selected;
   else drill=false;
  }
  const initial=steps.findIndex(step=>step.clip===c&&step.question.n===n);
  loadStep(initial<0?0:initial);
 }
 function loadStep(index){
  audio.pause();stopAt=null;review=false;following=true;retry='';position=index;
  const step=steps[position],c=whole?clips[0]:step.clip;
  const changed=current!==c;
  current=c;one=step?.question||null;
  answers=Object.fromEntries(c.questions.map(({n})=>[n,entry(c,n)?.inputs[n]??'']));
  catalog.hidden=true;$('player').hidden=false;$('exercise').hidden=false;
  mini.append($('queue'));
  category=c.category;part=c.part;
  const weekly=c.category==='hotlist';
  home.href=weekly?weeklyURL(c):indexURL();
  $('next').hidden=whole;
  if(!whole)$('next').textContent=position+1<steps.length?'下一题':drill?'完成回听':'完成本篇';
  $('title').textContent=c.title;
  $('meta').textContent=whole?'Part '+c.part+(c.recall?'　·　机经回忆，专项单句录音':''):[sourceOf(c),'Part '+c.part].join('　/　');
  $('status').textContent='';
  if(changed && audio.src!==(trackUrl||recordingURL(c)))audio.src=trackUrl||recordingURL(c);
  seekTime(range()[0]);
  waves();draw();playState();
  window.scrollTo(0,0);
 }
 function startStep(fromList){
  const query=new URLSearchParams({clip:current.id,q:one.n});
  if(drill)query.set('replay','1');
  const fromClipList=fromList||!!history.state?.fromClipList;
  history[fromList?'pushState':'replaceState']({...history.state,fromClipList},'',indexURL()+'&'+query);
  lastRequest=location.hash;
  if(!drill)save({});
  play(range()[0]);
 }
 function choose(c,q=null){
  backPosition=$('choices').scrollTop;
  openPaper(c,q?.n,marked);
  startStep(true);
 }
 function filter(){
  const search=$('find').value.trim().toLowerCase().split(/\s+/);
  const groups=new Map();
  list.forEach(([c],i)=>{
   const key=section(c);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(i);
  });
  $('choices').innerHTML=Array.from(groups.values(),rows=>{
   if(marked)rows.sort((a,b)=>list[a][1].n-list[b][1].n);
   const first=list[rows[0]][0],chinese=zh(first);
   const title=first.title.replace(/^Cambridge IELTS · /,'剑雅 ');
   const code=first.category==='cambridge'&&!first.title.startsWith('Cambridge IELTS')?first.sourceId.replace(/^(c\d+)-(t\d+).*$/i,'$1 $2').toUpperCase():'';
   const tag=[code,marked?'Part '+first.part:''].filter(Boolean).join(' · ');
   const questions=rows.flatMap(i=>{
    const [c,q]=list[i];
    return (q?[q]:c.questions).map(item=>[c,item]);
   });
   const terms=[title,first.title,chinese,code,sourceOf(first),'part '+first.part,first.sourceId,
    ...questions.map(([c,q])=>'q'+q.n+' '+recordId(c,q.n))].join(' ').toLowerCase();
   if(!search.every(word=>terms.includes(word)))return '';
   const practiced=questions.some(([c,q])=>hasClipPractice(entry(c,q.n)));
   const heading=`<span class="paper-name">${tag?`<span class="paper-code">${esc(tag)}</span>`:''}<strong lang="en">${esc(title)}</strong>${chinese&&chinese!==title?`<span lang="zh">${esc(chinese)}</span>`:''}</span>`;
   const formats=[2,3].includes(first.part)?[...new Set(rows.map(i=>listeningKinds[list[i][0].kind]||'填空'))].join(' · '):'';
   const last=current&&section(first)===section(current);
   return `<button class="paper-entry" data-pick="${rows[0]}" aria-current="${!!last}">
    ${heading}${formats?`<span class="paper-kind">${formats}</span>`:''}
    <span class="paper-meta">${practiced?'<span class="practice-mark">练过</span>':''}<span class="paper-count">${questions.length} 题</span></span></button>`;
  }).join('')||`<p>${marked&&!queue.length?'待回听已清空':'没有匹配的题目，试试其他篇名或题号。'}</p>`;
  $('choices').scrollTop=0;
 }
 function selectList(){
  const items=collections[category];
  const byPart=[1,2,3,4].map(n=>items.filter(c=>c.part===n));
  if(!byPart[part-1]?.length)part=byPart.findIndex(group=>group.length)+1;
  const available=byPart[part-1]||[];
  for(const el of $('books').children){
   el.hidden=!collections[el.dataset.tab].length;
   el.setAttribute('aria-pressed',el.dataset.tab===category);
  }
  $('parts').innerHTML=byPart.map((group,i)=>{
   const count=new Set(group.map(section)).size;
   return `<button data-part="${i+1}" aria-pressed="${i+1===part}" ${count?'':'disabled'}>Part ${i+1}<small>${count}</small></button>`;
  }).join('');
  const kinds=new Set(available.map(kindOf));
  const options=Object.entries({pairs:'同义替换',...listeningKinds,fill:'填空'}).filter(([key])=>
   key==='pairs'?kinds.has('fill')&&kinds.size>1:kinds.has(key));
  if(kinds.size<2||!options.some(([key])=>key===type))type='';
  $('kind').hidden=marked||kinds.size<2;
  $('kind').innerHTML='<option value="">全部题型</option>'+options.map(([key,label])=>
    `<option value="${key}" ${type===key?'selected':''}>${label}</option>`).join('');
  // Filters narrow the list of papers, never the exercises inside a paper.
  const matches=new Set(available.filter(c=>matchesType(c,type)).map(section));
  const selected=available.filter(c=>matches.has(section(c)));
  const last=latest(selected);
  $('continue-clip').hidden=!last||marked;
  if(last){
   const {clip,question}=last;
   const end=parts.get(section(clip)).at(-1)===clip&&clip.questions.at(-1)===question;
   if(end&&entry(clip,question.n).practiced)$('continue-clip').hidden=true;
   $('continue-clip').textContent=`继续 · ${clip.title}  Q${question.n}`;
   $('continue-clip').onclick=()=>choose(clip,question);
  }
  list=marked?queue:selected.map(c=>[c,null]);
  filter();
 }
 function directory(replay,returning=false){
  audio.pause();
  marked=replay;
  $('player').hidden=true;$('exercise').hidden=true;catalog.hidden=false;
  $('saved').replaceChildren();
  $('list-actions').append($('queue'));
  $('browse').hidden=!marked;
  $('books').hidden=marked;$('parts').hidden=marked;
  if(!returning)$('find').value='';
  selectList();
  if(returning){
   $('choices').scrollTop=backPosition;
   $('choices').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
  }
 }
 function indexURL(){
  const query=new URLSearchParams({part,source:category});
  if(type)query.set('type',type);
  return '#'+route+'?'+query;
 }
 function changeFilter(){
  $('find').value='';
  selectList();
  history.replaceState(history.state,'',indexURL());
  lastRequest=location.hash;
 }
 function weeklyURL(c){
  return `#listening/weekly?part=${c.part}&paper=${encodeURIComponent(c.sourceId.slice('jiufen-'.length))}`;
 }
 function browse(replay=false){
  if(!replay&&catalog.hidden&&current?.category==='hotlist'){location.hash=weeklyURL(current);return;}
  if(catalog.hidden&&history.state?.fromClipList&&!replay){history.back();return;}
  history.replaceState({...history.state,fromClipList:false},'',indexURL());
  lastRequest=location.hash;
  directory(replay,!replay&&!!current);
 }
 if(!whole)home.onclick=e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();browse();}};
 $('browse').onclick=()=>browse();
 $('kind').onchange=e=>{type=e.target.value;changeFilter();};
 $('queue').onclick=()=>{
  if(!whole){browse(true);return;}
  const marked=queue.map(([,item])=>item).sort((a,b)=>a.s-b.s);
  const q=marked.find(item=>current.lines[item.s][0]>clipTime()+.05)||marked[0];
  $('q'+q.n).scrollIntoView({block:'center'});
  play(...questionRange(q));
 };
 $('find').oninput=filter;
 $('choices').onclick=e=>{
  const btn=e.target.closest('[data-pick]');
  if(btn)choose(...list[+btn.dataset.pick]);
 };
 $('books').onclick=e=>{
  const key=e.target.dataset.tab;
  if(!key||key===category)return;
  category=key;changeFilter();
 };
 $('parts').onclick=e=>{
  const key=e.target.closest('[data-part]')?.dataset.part;
  if(key==null||+key===part)return;
  part=+key;type='';changeFilter();
  $('parts').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
 };
 $('next').onclick=()=>{
  if(position+1===steps.length){browse();return;}
  loadStep(position+1);
  startStep(false);
 };

 $('play').onclick=()=>{
  if(!audio.paused){audio.pause();return;}
  const [a,b]=range(), t=clipTime();
  play(t<a||t>=b-.035?a:t,stopAt);
 };
 $('restart').onclick=()=>play(range()[0]);
 $('redo').onclick=()=>play(Math.max(range()[0],clipTime()-5));
 $('seek').oninput=e=>{stopAt=null;following=true;seekTime(+e.target.value);tick();};
 $('speed').onchange=e=>audio.playbackRate=+e.target.value;
 $('script').onclick=e=>{
  const btn=e.target.closest('button');if(!btn)return;
  if(btn.dataset.mode){bilingual=btn.dataset.mode==='zh';captions();}
  if(btn.dataset.at!==undefined)play(current.lines[+btn.dataset.at][0]);
  if(btn.id==='focus'){following=true;follow();}
 };
 for(const event of ['wheel','touchmove'])$('script').addEventListener(event,()=>{following=false;},{passive:true});
 $('tasks').oninput=e=>{
  const n=+e.target.dataset.n,value=e.target.value;
  if(drill){retry=value;return;}
  answers[n]=value;save({input:{n,value}});
 };
 $('tasks').onkeydown=e=>{
  if(e.key!=='Enter'||!e.target.matches('input')||e.isComposing||e.repeat)return;
  e.preventDefault();
  if(!whole){$('check').click();$('next').focus({preventScroll:true});return;}
  const inputs=[...$('tasks').querySelectorAll('input')];
  (inputs[inputs.indexOf(e.target)+1]||$('check')).focus();
 };
 $('tasks').onclick=e=>{
  const btn=e.target.closest('button');if(!btn)return;
  const {listen,line,keep,option}=btn.dataset;
  if(option!=null){
   const n=+btn.dataset.n;
   const picked=answers[n]===option?'':option;
   if(drill)retry=picked;
   answers[n]=picked;
   if(!drill)save({input:{n,value:picked}});
   for(const el of $('tasks').querySelectorAll(`[data-option][data-n="${n}"]`))el.setAttribute('aria-pressed',el.dataset.option===picked);
   return;
  }
  if(listen){
   const [a,b]=current.questions.find(q=>q.n===+listen).word;
   play(Math.max(range()[0],a-.065),Math.min(range()[1],b+.06));
  }else if(line!==undefined){
   const [a,b]=questionRange(current.questions.find(q=>q.n===+line));
   play(a,b);
  }else if(keep){
   const add=btn.getAttribute('aria-pressed')!=='true';
   btn.setAttribute('aria-pressed',add);
   save({replay:{n:+keep,keep:add}});
  }
 };
 $('check').onclick=()=>{
  if(!review)save({practiced:true});
  audio.pause();stopAt=null;seekTime(range()[0]);review=!review;
  draw();window.scrollTo(0,0);
 };
 audio.onplay=()=>{playState();cancelAnimationFrame(frame);loop();};
 audio.onpause=()=>{cancelAnimationFrame(frame);playState();tick();};
 audio.onended=()=>{
  if(!signal.aborted&&catalog.hidden&&!review&&audio.ended)save({practiced:true});
  stopAt=null;playState();tick();
 };
 audio.ontimeupdate=tick;
 audio.onloadedmetadata=()=>{audio.playbackRate=+$('speed').value;tick();};
 document.addEventListener('keydown',e=>{
  if(e.code==='Space'&&catalog.hidden&&!document.querySelector('dialog[open]')&&!e.repeat&&!e.isComposing&&!e.target.closest('button,input,select,a')){
   e.preventDefault();$('play').click();
  }
 },{signal});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)audio.pause();},{signal});
 refresh();
 if(whole&&navigator.userActivation?.isActive)play(0);
 return {route,refresh,editing,dispose(){
  events.abort();cancelAnimationFrame(frame);audio.pause();audio.removeAttribute('src');audio.load();
  if(trackUrl)URL.revokeObjectURL(trackUrl);
 }};
}
