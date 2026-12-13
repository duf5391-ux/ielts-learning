import {NEW_WORD_CONFIG} from './listening-config.js?v=yj-1213-exam-1';
import {hasListeningStudy, availableListeningWord} from './listening-word-status.js?v=yj-1213-exam-1';
// Selection belongs to the existing account state. It is not a mastery judgement.
const unique = xs => [...new Set(xs)];
const nextSelectionPage = (selection,catalog) => {
  const screened=new Set([...selection.reviewedIds,...selection.selectedIds]);
  const ids=catalog.filter(w=>!screened.has(w.id)&&(!w.jiufen||w.authenticQuestions?.length)).slice(0,10).map(w=>w.id);
  return ids.length?{ids,selectedIds:[]}:null;
};
const validId = id => typeof id === 'string' && /^listen-[a-f0-9]{16}$/.test(id);
export const emptyListening = () => ({selectedIds:[],reviewedIds:[],imports:[],draft:null});
// Older entries also recorded a timestamp on open. Only actual activity counts.
export function hasClipPractice(entry){
 return !!entry&&(entry.practiced===true||entry.replay.length>0||Object.values(entry.inputs).some(v=>v.trim()));
}
export function practicedListeningUnits(linked){
 const units=new Set();
 for(const [id,entry] of Object.entries(linked||{})){
  const match=/^(?:(?:para-)?(?:hot|jf)|recall)-(\d+)-q\d+(?:-\d+)?$/.exec(id);
  if(match&&hasClipPractice(entry))units.add(match[1]);
 }
 return units;
}
export function validateListening(value) {
  if(value===undefined)return emptyListening();
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  for(const key of ['selectedIds','reviewedIds'])if(!Array.isArray(value[key])||value[key].some(id=>!validId(id))||unique(value[key]).length!==value[key].length)return null;
  if(!Array.isArray(value.imports)||value.imports.some(id=>typeof id!=='string'||id.length>100))return null;
  if(value.linked!==undefined){
    const records=value.linked;
    if(!records||typeof records!=='object'||Array.isArray(records))return null;
    for(const [id,item] of Object.entries(records)){
      if(item?.lastN!==undefined&&(!Number.isInteger(item.lastN)||item.lastN<1||item.lastN>40))return null;
      if(item?.practiced!==undefined&&typeof item.practiced!=='boolean')return null;
      if(!/^[a-z0-9-]{1,80}$/.test(id)||!Number.isFinite(item?.at)||!item.inputs||
        typeof item.inputs!=='object'||Array.isArray(item.inputs)||Object.entries(item.inputs).some(([n,v])=>!/^\d{1,2}$/.test(n)||typeof v!=='string'||v.length>120)||
        !Array.isArray(item.replay)||item.replay.some(n=>!Number.isInteger(n)||n<1||n>40))return null;
    }
  }
  if(value.draft!==null&&(!value.draft||!Array.isArray(value.draft.ids)||!Array.isArray(value.draft.selectedIds)||
    !value.draft.ids.length||value.draft.ids.length>20||value.draft.ids.some(id=>!validId(id)||value.reviewedIds.includes(id))||
    unique(value.draft.ids).length!==value.draft.ids.length||unique(value.draft.selectedIds).length!==value.draft.selectedIds.length||
    value.draft.selectedIds.some(id=>!value.draft.ids.includes(id))))return null;
  return structuredClone(value);
}
export function importListening(state,seed,catalog,now=Date.now()) {
  const current=validateListening(state.listening);if(!current)throw Error('听力必会单词记录无效，原记录保留');
  if(!seed||typeof seed.id!=='string'||seed.id.length>100||!Array.isArray(seed.selectedIds)||!Array.isArray(seed.reviewedIds))throw Error('勾选记录不完整');
  if(current.imports.includes(seed.id))return state;
  const allowed=new Set(catalog.map(w=>w.id));
  if([...seed.selectedIds,...seed.reviewedIds].some(id=>!allowed.has(id)))throw Error('勾选记录与词表不对应');
  const next=structuredClone(state),l=current;
  l.selectedIds=unique([...l.selectedIds,...seed.selectedIds]);
  l.reviewedIds=unique([...l.reviewedIds,...seed.reviewedIds,...seed.selectedIds]);
  l.imports.push(seed.id);
  if(l.draft){l.draft.ids=l.draft.ids.filter(id=>!l.reviewedIds.includes(id));l.draft.selectedIds=l.draft.selectedIds.filter(id=>l.draft.ids.includes(id));if(!l.draft.ids.length)l.draft=null;}
  next.listening=l;next.updatedAt=now;return next;
}
export function listeningSelection(state,catalog,action,now=Date.now()) {
  const l=validateListening(state.listening);if(!l)throw Error('听力必会单词记录无效，原记录保留');
  const allowed=new Set(catalog.map(w=>w.id));
  if(action.type==='open'){
    if(l.draft)return state;
    l.draft=nextSelectionPage(l,catalog);
    if(!l.draft)return state;
  }else if(action.type==='toggle'){
    if(!l.draft?.ids.includes(action.id)||!allowed.has(action.id))return state;
    l.draft.selectedIds=action.checked?unique([...l.draft.selectedIds,action.id]):l.draft.selectedIds.filter(id=>id!==action.id);
  }else if(action.type==='confirm'){
    if(!l.draft)return state;
    // A concurrent window may already have confirmed a different page.
    if(JSON.stringify(action.ids)!==JSON.stringify(l.draft.ids))return state;
    l.selectedIds=unique([...l.selectedIds,...l.draft.selectedIds]);
    l.reviewedIds=unique([...l.reviewedIds,...l.draft.ids]);
    l.draft=action.continue===true?nextSelectionPage(l,catalog):null;
  }else return state;
  return {...structuredClone(state),listening:l,updatedAt:now};
}
export function dictationQueue(state,catalog,now=Date.now(),newLimit=10,kind='new') {
  const selected=new Set(state.listening?.selectedIds||[]);
  const studied = id => hasListeningStudy(state.progress[id]);
  const list = catalog.filter(w => !w.jiufenHot && selected.has(w.id) &&
    state.progress[w.id]?.status !== 'familiar' && (kind === 'new' ? !studied(w.id) : studied(w.id)));
  if(kind==='new')return list.sort((a,b)=>state.listening.selectedIds.indexOf(a.id)-state.listening.selectedIds.indexOf(b.id)).slice(0,newLimit);
  // Review is the complete due queue; new-word batch size never caps it.
  const due=list.filter(w=>state.progress[w.id].status!=='familiar'&&Number.isFinite(state.progress[w.id].dueAt)&&state.progress[w.id].dueAt<=now);
  return due.sort((a,b)=>{
    const ap=state.progress[a.id],bp=state.progress[b.id];
    return Number(bp.lastGrade==='forgot')-Number(ap.lastGrade==='forgot')||(ap.dueAt??Infinity)-(bp.dueAt??Infinity)||state.listening.selectedIds.indexOf(a.id)-state.listening.selectedIds.indexOf(b.id);
  });
}

// Audio provenance belongs to the content manifest, never to account progress.
// Stable word IDs keep old sessions valid when a recording is replaced.
export function withListeningAudio(catalog,manifest,{allowMissing=false}={}) {
  if(!manifest||!Array.isArray(manifest.files))throw Error('听力音源信息暂未加载，请刷新重试。');
  const files=new Map(manifest.files.map(file=>[file.id,file]));
  return catalog.map(word=>{
    const file=files.get(word.id),kind=file?.kind||manifest.kind,locale=file?.locale||manifest.locale;
    if(!file&&allowMissing){const {audio,...rest}=word;return rest;}
    if(!file||file.term!==word.term||!/^[a-f0-9]{64}$/i.test(file.sha256||'')||
      !['dictionary-human','offline-synthetic','neural-synthetic'].includes(kind)||!/^en-(GB|US)$/.test(locale||''))
      throw Error('听力词条与音源信息不一致，请刷新重试。');
    const accent=locale==='en-GB'?'英式':'美式';
    return {...word,audio:{kind,locale,sha256:file.sha256,
      label:kind==='dictionary-human'?`剑桥词典 · ${accent}真人`:kind==='neural-synthetic'?(file.voice==='en-GB-SoniaNeural'?'英式 Sonia · 合成音':`${accent}合成音`):'原合成音 · 词典录音待补'}};
  });
}

// Shared source material is kept out of account state; sessions pin question IDs.
function withLegacyAuthenticListening(catalog,manifest) {
  const invalid=()=>{throw Error('真题语境题目与词表或录音信息不一致，请重新加载。');};
  if(manifest?.schemaVersion!==1||!Array.isArray(manifest.questions))invalid();
  const words=new Map(catalog.map(w=>[w.id,w])),questions=new Map(),ids=new Set();
  const boundary=c=>!c||!/[\p{L}\p{N}'’-]/u.test(c);
  for(const q of manifest.questions){
    const w=words.get(q?.wordId),a=q?.audio,s=q?.source;
    if(!w||q.term!==w.term||!/^[a-z0-9][a-z0-9-]{0,99}$/.test(q.questionId||'')||ids.has(q.questionId)||questions.has(w.id)||
      typeof q.text!=='string'||!q.text.trim()||typeof q.translation!=='string'||!q.translation.trim()||
      !Number.isInteger(q.answerStart)||!Number.isInteger(q.answerEnd)||q.answerStart<0||q.answerEnd<=q.answerStart||q.answerEnd>q.text.length)invalid();
    const answer=q.text.slice(q.answerStart,q.answerEnd),spellings=[w.term,...(w.acceptedSpellings||[])];
    if(!spellings.some(value=>value.toLowerCase()===answer.toLowerCase())||!boundary(q.text[q.answerStart-1])||!boundary(q.text[q.answerEnd]))invalid();
    const remainder=q.text.slice(0,q.answerStart)+' ___ '+q.text.slice(q.answerEnd);
    for(const spelling of spellings){
      const escaped=spelling.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      if(new RegExp(`(^|[^\\p{L}\\p{N}'’-])${escaped}(?=$|[^\\p{L}\\p{N}'’-])`,'iu').test(remainder))invalid();
    }
    if(!a||!/^data\/listening-authentic\/[a-z0-9-]+\.wav$/.test(a.file||'')||!/^[a-f0-9]{64}$/i.test(a.sha256||'')||
      !Number.isFinite(a.duration)||a.duration<=0||a.duration>60||!s||typeof s.title!=='string'||!s.title.trim()||
      !Number.isInteger(s.volume)||!Number.isInteger(s.test)||!Number.isInteger(s.part)||
      !Array.isArray(s.pdfPages)||!s.pdfPages.length||s.pdfPages.some(p=>!Number.isInteger(p)||p<1)||
      !/^[a-f0-9]{64}$/i.test(s.sourceSha256||'')||!Number.isFinite(s.start)||s.start<0||!Number.isFinite(s.end)||s.end<=s.start||
      Math.abs(s.end-s.start-a.duration)>.25)invalid();
    ids.add(q.questionId);questions.set(w.id,structuredClone(q));
  }
  return catalog.map(w=>questions.has(w.id)?{...w,authentic:questions.get(w.id)}:w);
}

const normalizedAnswer=value=>String(value??'').normalize('NFKC').replace(/[’‘]/g,"'").replace(/[‐‑–—]/g,'-').replace(/\s+/g,' ').trim().toLowerCase();
const answerBoundary=(text,index,direction)=>{
  const c=text[index];if(!c)return true;
  // Em dashes separate clauses; hyphens and en dashes still join compound words.
  if(/[\p{L}\p{M}\p{N}_‐‑–-]/u.test(c))return false;
  // A quote beside whitespace/punctuation encloses speech; letters on both sides make an apostrophe.
  return !/['’‘]/u.test(c)||!/[\p{L}\p{M}\p{N}_]/u.test(text[index+direction]||'');
};
const escapePattern=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function spellingPattern(value){
  return normalizedAnswer(value).split(/(\s+|['-])/).map(piece=>/^\s+$/.test(piece)?'\\s+':piece==="'"?"['’‘]":piece==='-'?'[‐‑–—-]':escapePattern(piece)).join('');
}
function answerMatches(text,spellings){
  const matches=new Map();
  for(const spelling of spellings){
    if(!normalizedAnswer(spelling))continue;
    for(const m of text.matchAll(new RegExp(spellingPattern(spelling),'giu'))){
      const start=m.index,end=start+m[0].length;
      if(answerBoundary(text,start-1,-1)&&answerBoundary(text,end,1))matches.set(`${start}:${end}`,{start,end});
    }
  }
  return [...matches.values()];
}

// The generated sentence catalog is shared content. Only question IDs enter saves.
export function withAuthenticListening(catalog,manifest) {
  // The former format remains an explicit adapter for archived question fixtures.
  if(manifest?.schemaVersion===1)return withLegacyAuthenticListening(catalog,manifest);
  const invalid=()=>{throw Error('真题语料与词表或录音信息不一致，请重新加载。');};
  if(manifest?.schemaVersion!==2||!manifest.sources||typeof manifest.sources!=='object'||Array.isArray(manifest.sources)||
    !Array.isArray(manifest.questions)||manifest.legacyQuestions!==undefined&&!Array.isArray(manifest.legacyQuestions))invalid();
  const pairs=manifest.spellingVariants?.pairs||[];
  if(!Array.isArray(pairs)||pairs.some(pair=>!Array.isArray(pair)||pair.length!==2||pair.some(form=>typeof form!=='string'||!form.trim())))invalid();
  const variants=new Map();
  for(const [left,right] of pairs)for(const [key,value] of [[left,right],[right,left]]){
    const normalized=normalizedAnswer(key),list=variants.get(normalized)||[];
    list.push(normalizedAnswer(value));variants.set(normalized,list);
  }
  const words=new Map(catalog.map(w=>[w.id,w])),sources=new Map(),byWord=new Map(),ids=new Set();
  for(const [sourceId,source] of Object.entries(manifest.sources)){
    const match=/^c(\d+)-t(\d+)(?:-p([1-4]))?$/.exec(sourceId);
    const jiufen=source?.sourceType==='jiufen'&&/^jiufen-(?:[0-9]{1,24}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(sourceId);
    if((!match&&!jiufen)||(match&&source?.sourceType!==undefined&&source.sourceType!=='cambridge')||!source||typeof source.title!=='string'||!source.title.trim()||
      (jiufen?source.audioFile!==sourceId+'.mp3':!/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.m4a$/.test(source.audioFile||'')||source.audioFile.includes('..'))||
      !/^[a-f0-9]{64}$/i.test(source.audioSha256||'')||!Number.isFinite(source.duration)||source.duration<=0)invalid();
    sources.set(sourceId,{title:source.title,audioFile:source.audioFile,audioSha256:source.audioSha256,duration:source.duration,sourceType:jiufen?'jiufen':'cambridge',volume:jiufen?null:Number(match[1]),test:jiufen?null:Number(match[2]),part:!jiufen&&match[3]?Number(match[3]):null});
  }
  const spellingsFor=word=>unique([word.term,...(word.acceptedSpellings||[])].flatMap(form=>{
    let combinations=[''];
    for(const token of normalizedAnswer(form).split(' '))combinations=combinations.flatMap(prefix=>[token,...(variants.get(token)||[])].map(value=>prefix?`${prefix} ${value}`:value));
    return [form,...combinations];
  }));
  for(const q of manifest.questions){
    const word=words.get(q?.wordId),source=sources.get(q?.sourceId),list=byWord.get(q?.wordId)||[];
    const jiufen=source?.sourceType==='jiufen';
    const validIdentity=jiufen?q.sourceKind==='jiufen'&&typeof q.sourcePartId==='string'&&/^(?:[0-9]{1,24}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.test(q.sourcePartId||'')&&q.partId===`${q.sourceId}-p${q.part}`&&
      new RegExp('^'+escapePattern(q.partId)+'-g[0-9]{3,}-s[0-9]{3,}-[a-f0-9]{10}$').test(q.sentenceId||'')&&
      new RegExp('^'+escapePattern(q.sentenceId)+'-w[0-9]+-'+escapePattern(word?.id?.slice(-16)||'')+'$').test(q.questionId||''):
      /^[a-z0-9][a-z0-9-]{0,99}$/.test(q.questionId||'')&&/^c\d+-t\d+-p[1-4]-s\d+-[a-f0-9]{8}$/.test(q.sentenceId||'')&&q.questionId.startsWith(q.sentenceId+'-w')&&q.partId===`c${source?.volume}-t${source?.test}-p${q.part}`&&q.sentenceId.startsWith(q.partId+'-s');
    if(!word||q.term!==word.term||!source||!/^[a-z0-9][a-z0-9-]{0,99}$/.test(q.questionId||'')||!validIdentity||ids.has(q.questionId)||list.length>=3||
      !Number.isInteger(q.part)||q.part<1||q.part>4||source.part!==null&&source.part!==q.part||
      typeof q.text!=='string'||!q.text.trim()||q.translation!==null&&(typeof q.translation!=='string'||!q.translation.trim())||
      q.translationKind!=null&&!['machine','reviewed'].includes(q.translationKind)||q.translationProvider!=null&&(typeof q.translationProvider!=='string'||!q.translationProvider.trim())||
      !Number.isInteger(q.answerStart)||!Number.isInteger(q.answerEnd)||q.answerStart<0||q.answerEnd<=q.answerStart||q.answerEnd>q.text.length||
      ![q.start,q.end,q.targetStart,q.targetEnd].every(Number.isFinite)||q.start<0||q.end<=q.start||q.end-q.start>20.001||q.end>source.duration+.001||
      q.targetStart<q.start||q.targetEnd<=q.targetStart||q.targetEnd>q.end||
      !Array.isArray(q.pdfPages)||(jiufen?q.pdfPages.length!==0:!q.pdfPages.length)||q.pdfPages.some(page=>!Number.isInteger(page)||page<1))invalid();
    const matches=answerMatches(q.text,spellingsFor(word));
    if(matches.length!==1||matches[0].start!==q.answerStart||matches[0].end!==q.answerEnd)invalid();
    ids.add(q.questionId);
    const {sourceAudioPath,sourceRawPath,...publicQuestion}=structuredClone(q);
    list.push({...publicQuestion,
      source:{title:source.title,volume:source.volume,test:source.test,part:q.part,pdfPages:[...q.pdfPages],sourceSha256:source.audioSha256,start:q.start,end:q.end},
      audio:{kind:'authentic-source',sourceType:source.sourceType,audioFile:source.audioFile,sha256:source.audioSha256,duration:q.end-q.start,start:q.start,end:q.end}});
    byWord.set(word.id,list);
  }
  const legacy=withLegacyAuthenticListening(catalog.map(({authentic,...word})=>word),{schemaVersion:1,questions:manifest.legacyQuestions||[]});
  return catalog.map((word,index)=>{
    const {authentic,authenticQuestions,legacyAuthenticQuestions,...plain}=word;
    const active=byWord.get(word.id)||[],archived=legacy[index].authentic;
    if(archived&&ids.has(archived.questionId))invalid();
    return {...plain,acceptedSpellings:spellingsFor(word).filter(form=>normalizedAnswer(form)!==normalizedAnswer(word.term)),
      authenticQuestions:active,legacyAuthenticQuestions:archived?[archived]:[],...(active.length?{authentic:active[0]}:{})};
  });
}

export function authenticQuestions(word){
  return Array.isArray(word?.authenticQuestions)?word.authenticQuestions:word?.authentic?[word.authentic]:[];
}
export function resolveAuthenticQuestion(word,questionId){
  if(typeof questionId!=='string')return null;
  return [...authenticQuestions(word),...(word?.legacyAuthenticQuestions||[])].find(q=>q.questionId===questionId)||null;
}
export function selectAuthenticQuestion(word,attempts=0){
  const questions = authenticQuestions(word).filter(q => q.promptType !== 'original-question');
  const index = (Number.isSafeInteger(attempts) && attempts >= 0 ? attempts : 0) % questions.length;
  return resolveAuthenticQuestion(word,questions[index]?.questionId);
}
export function authenticQuestion(word,session) {
  return resolveAuthenticQuestion(word,session?.plan?.listeningQuestions?.[word?.id]);
}

export function authenticPracticeWords(state, catalog) {
  const now = Date.now();
  return catalog.filter(word => authenticQuestions(word).length &&
    availableListeningWord(state.progress[word.id], now))
    .sort((a, b) => Number(state.progress[b.id]?.dueAt <= now) -
      Number(state.progress[a.id]?.dueAt <= now) ||
      (state.progress[a.id]?.lastStudiedAt || 0) - (state.progress[b.id]?.lastStudiedAt || 0))
    .slice(0, NEW_WORD_CONFIG.maximumPretests);
}

// Require an English system voice, report failure, and invalidate stale playback.
export function createPronunciation(host=globalThis) {
  let generation=0,active=null,media=null;
  function cancel(error=new Error('已停止播放')){generation++;active?.reject(error);active=null;if(media){media.onended=null;media.onerror=null;media.pause();media.removeAttribute?.('src');media.load?.();media=null;}host.speechSynthesis?.cancel();}
  async function play(text,language='en-GB',audioURL=null,{duration=0,start,end}={}){
    cancel();const owner=generation;
    if(audioURL&&!host.Audio)throw Error('当前浏览器不支持录音播放，请换用支持音频的浏览器');
    if(audioURL&&host.Audio){
      const ranged=start!==undefined||end!==undefined;
      if(ranged&&(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end-start>60))throw Error('录音片段时间无效，请重新加载。');
      const audio=media=new host.Audio(audioURL);audio.preload='auto';
      return new Promise((resolve,reject)=>{
        let frame=null,settled=false,started=false;
        const requestFrame=host.requestAnimationFrame?.bind(host)||(fn=>setTimeout(fn,16));
        const cancelFrame=host.cancelAnimationFrame?.bind(host)||clearTimeout;
        const clean=()=>{clearTimeout(timer);if(frame!==null)cancelFrame(frame);frame=null;
          audio.onloadedmetadata=null;audio.ontimeupdate=null;audio.onended=null;audio.onerror=null;};
        const finish=()=>{if(owner!==generation||settled)return;settled=true;clean();audio.pause();active=null;media=null;resolve();};
        const fail=message=>{if(owner!==generation)return;cancel(new Error(message));};
        const timer=setTimeout(()=>fail('音频加载超时，请重播'),20000+Math.max(0,Math.min(60,ranged?end-start:Number(duration)||0))*1000);
        active={reject:error=>{if(settled)return;settled=true;clean();reject(error);}};
        const tick=()=>{frame=null;if(owner!==generation||settled)return;if(audio.currentTime>=end){finish();return;}frame=requestFrame(tick);};
        const begin=()=>{if(started||owner!==generation||settled)return;
          if(ranged){
            if(!Number.isFinite(audio.duration)||end>audio.duration+.05){fail('录音长度与片段时间不一致，请重新加载。');return;}
            try{audio.currentTime=start;}catch{fail('录音片段定位失败，请重播。');return;}
          }
          started=true;
          try{Promise.resolve(audio.play()).then(()=>{if(ranged&&owner===generation&&!settled)frame=requestFrame(tick);},()=>fail('音频未能开始，请点击播放发音重试'));}
          catch{fail('音频未能开始，请点击播放发音重试');}
        };
        audio.onended=()=>{if(ranged&&audio.currentTime<end-.05)fail('录音片段播放提前结束，请重播。');else finish();};
        audio.onerror=()=>fail('音频暂时未能播放，请重播；本题还未计分');
        if(ranged){audio.onloadedmetadata=begin;audio.ontimeupdate=()=>{if(started&&audio.currentTime>=end)finish();};if(audio.readyState>=1)begin();}
        else begin();
      });
    }
    const synth=host.speechSynthesis;
    if(!synth||!host.SpeechSynthesisUtterance)throw Error('当前浏览器不支持发音，请换用支持英语语音的浏览器');
    let voices=synth.getVoices();
    if(!voices.length)await new Promise(resolve=>{const done=()=>{clearTimeout(timer);synth.removeEventListener?.('voiceschanged',done);resolve();};const timer=setTimeout(done,1500);synth.addEventListener?.('voiceschanged',done);});
    if(owner!==generation)throw Error('已停止播放');
    voices=synth.getVoices();const voice=voices.find(v=>v.lang.toLowerCase()===language.toLowerCase())||voices.find(v=>/^en[-_]/i.test(v.lang));
    if(!voice)throw Error('没有可用的英语发音，请在设备语音设置中添加英语语音后重试');
    return new Promise((resolve,reject)=>{
      const u=new host.SpeechSynthesisUtterance(text);u.lang=voice.lang;u.voice=voice;u.rate=.85;
      const timer=setTimeout(()=>{if(owner===generation)cancel(new Error('发音超时，请重播'));},20000);
      active={reject:error=>{clearTimeout(timer);reject(error);}};
      u.onend=()=>{clearTimeout(timer);if(owner===generation){active=null;resolve();}};
      u.onerror=()=>{clearTimeout(timer);if(owner===generation){active=null;reject(new Error('发音失败，请重播；未计入听写成绩'));}};
      synth.speak(u);
    });
  }
  return {play,cancel};
}
