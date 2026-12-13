import {recordingURL} from './recording-index.js?v=yj-1213-exam-1';
// Build one seekable track from the original recordings. Only this title is decoded.
const rate=24000;
function recording(parts,length){
 const bytes=new ArrayBuffer(44+length*2), view=new DataView(bytes);
 const text=(at,s)=>{for(let i=0;i<s.length;i++)view.setUint8(at+i,s.charCodeAt(i));};
 text(0,'RIFF');view.setUint32(4,bytes.byteLength-8,true);text(8,'WAVEfmt ');
 view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
 view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);
 view.setUint16(32,2,true);view.setUint16(34,16,true);
 text(36,'data');view.setUint32(40,length*2,true);
 const peaks=Array(186).fill(2);
 let i=0;
 for(const part of parts)for(const value of part){
  const v=Math.max(-1,Math.min(1,value)),bin=Math.floor(i*peaks.length/length);
  peaks[bin]=Math.max(peaks[bin],Math.round(Math.abs(v)*46));
  view.setInt16(44+2*i++,v*32767,true);
 }
 return {audio:new Blob([bytes],{type:'audio/wav'}),duration:length/rate,peaks};
}

function recallClip(row){
 const {text,answer,answerStart,answerEnd,practiceAudio,practiceSentence,practiceText,translation}=row;
 const [before,after]=practiceText?practiceText.split(/\[blank\]/i):[text.slice(0,answerStart),text.slice(answerEnd)];
 const sentence=practiceSentence||text;
 const i=sentence.toLowerCase().indexOf(answer.toLowerCase(),before.length);
 return {id:`recall-${row.unitId}-q${row.number}`,file:practiceAudio?.file,
  lines:practiceAudio?[[0,practiceAudio.duration,sentence,translation]]:[],
  questions:[{n:Number(row.number),s:0,before,after,answer,span:[i,i+answer.length],
   textOnly:!practiceAudio,note:practiceAudio?row.practiceMeaning:translation}]};
}

export async function weeklyTrack(group,fills,pairs){
 const sourceId='jiufen-'+group.unitId;
 const belongs=c=>c.sourceId===sourceId;
 const extras=new Map(),clips=fills.filter(belongs);
 for(const c of pairs.filter(belongs)){
  if(c.kind==='paraphrase')for(const q of c.questions)extras.set(q.n,q);
  else clips.push(c);
 }
 // The two answers of a multiple-choice prompt may be mentioned in either order.
 clips.sort((a,b)=>a.start-b.start);
 if(!clips.length)clips.push(...group.recall.map(recallClip));
 if(!clips.length||clips.every(c=>c.questions[0].textOnly))throw Error('本篇暂无录音');
 const decoder=new OfflineAudioContext(1,1,rate);
 async function decode(url){
  const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('录音加载失败');
  return (await decoder.decodeAudioData(await response.arrayBuffer())).getChannelData(0);
 }
 // Every regular question in a weekly title shares one original recording.
 const original=clips.some(c=>!c.file&&!c.questions[0].textOnly)?await decode(recordingURL({sourceId})):null;
 const samples=await Promise.all(clips.map(async c=>{
  if(c.questions[0].textOnly)return null;
  if(c.file)return decode(new URL('../'+c.file,import.meta.url));
  const offset=Math.round(c.start*rate);
  return original.subarray(offset,offset+Math.round(c.duration*rate));
 }));
 const lines=[],questions=[],parts=[];
 let length=0,previousEnd=0;
 for(const [index,c] of clips.entries()){
  const pcm=samples[index];
  if(!pcm){
   questions.push({...c.questions[0],recordId:c.id,s:null});
   continue;
  }
  // Overlapping excerpts share sentence timestamps. Reuse the preceding lines and samples.
  const overlap=c.file?0:Math.max(0,previousEnd-c.start);
  const skip=Math.round(overlap*rate);
  const repeated=c.lines.filter(line=>line[1]<=overlap).length;
  const lineBase=lines.length-repeated,offset=(length-skip)/rate;
  const part=pcm.subarray(skip);
  parts.push(part);length+=part.length;
  if(!c.file)previousEnd=c.start+c.duration;
  for(const [a,b,en,zh] of c.lines.slice(repeated)){
   lines.push([offset+a,Math.min(length/rate,offset+b),en,zh]);
  }
  for(const q of c.questions){
   const next={...q,recordId:q.recordId||c.id,s:lineBase+q.s};
   if(q.endLine!=null)next.endLine=lineBase+q.endLine;
   if(q.spokenEnd)next.spokenEnd={...q.spokenEnd,s:lineBase+q.spokenEnd.s};
   if(q.cue)next.cue=q.cue.map(i=>i+lineBase);
   if(q.word)next.word=q.word.map(t=>t+offset);
   const pair=extras.get(q.n);
   if(pair)next.pair=pair.target+' → '+pair.spoken;
   questions.push(next);
  }
 }
 if(!length)throw Error('本篇暂无录音');
 return {id:'weekly-'+group.unitId,category:'hotlist',sourceId,part:group.part,
  title:group.title.replace(/\s*-\s*Recall$/i,''),reference:clips.some(c=>c.reference),
  recall:!!group.recall.length,questions:questions.sort((a,b)=>a.n-b.n),lines,...recording(parts,length)};
}
