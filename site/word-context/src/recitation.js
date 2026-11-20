const DAY=86400000;
const REVIEW_DAYS=[1,3,7,14,30,60];
const copy=value=>structuredClone(value);
export async function loadRecitation(base=new URL('../data/recitation/manifest.json',import.meta.url)){
  const indexResponse=await fetch(base);if(!indexResponse.ok)throw Error('语料背诵目录暂未加载，请刷新重试。');
  const manifest=await indexResponse.json();
  if(manifest.schemaVersion!==1||!Array.isArray(manifest.collections))throw Error('语料背诵目录格式需要更新。');
  const collections=[];
  for(const item of manifest.collections){
    const path=new URL(item.unitPath,base),response=await fetch(path);if(!response.ok)throw Error(`语料专题“${item.title}”暂未载入。`);
    const unit=await response.json();
    if(unit.schemaVersion!==1||unit.id!==item.id||!Array.isArray(unit.cards)||unit.cards.some(card=>!card.id||!Number.isSafeInteger(card.order)||!card.english?.trim()||!card.cue?.trim()||!card.translation?.trim()||!Array.isArray(card.keyPhrases)||!card.sourceRef?.trim()))throw Error(`语料专题“${item.title}”内容格式无效。`);
    const orders=unit.cards.map(card=>card.order);if(new Set(orders).size!==orders.length)throw Error(`语料专题“${item.title}”的 order 重复。`);
    collections.push({...item,description:unit.description||item.description,cards:unit.cards.map(card=>({...card,collectionId:item.id,collectionTitle:item.title}))});
  }
  return {manifest,collections,cards:collections.flatMap(item=>item.cards)};
}
export function recitationState(value){
  const source=value&&typeof value==='object'?value:{};
  const cards=source.cards&&typeof source.cards==='object'&&!Array.isArray(source.cards)?source.cards:{};
  return {schemaVersion:1,cards:Object.fromEntries(Object.entries(cards).filter(([id,row])=>row&&typeof row==='object'&&typeof id==='string').map(([id,row])=>[id,{status:['new','learning','known'].includes(row.status)?row.status:'new',attempts:Number.isSafeInteger(row.attempts)&&row.attempts>=0?row.attempts:0,lastSeenAt:Number.isFinite(row.lastSeenAt)?row.lastSeenAt:null,nextReviewAt:Number.isFinite(row.nextReviewAt)?row.nextReviewAt:null,stage:Number.isSafeInteger(row.stage)&&row.stage>=0?Math.min(row.stage,REVIEW_DAYS.length-1):0}]))};
}
export function recitationQueue(data,state,collectionId,now=Date.now()){
  const collection=data.collections.find(item=>item.id===collectionId)||data.collections[0];if(!collection)return[];
  const memory=recitationState(state?.recitation),rows=collection.cards.map((card,index)=>({card,index,progress:memory.cards[card.id]||null}));
  return rows.slice().sort((a,b)=>{const ap=a.progress,bp=b.progress;const ad=ap?.nextReviewAt??0,bd=bp?.nextReviewAt??0;const adue=ad>0&&ad<=now,bdue=bd>0&&bd<=now;return Number(bdue)-Number(adue)||Number(ap?.status==='known')-Number(bp?.status==='known')||ad-bd||a.index-b.index;}).filter(row=>row.progress?.status!=='known'||row.progress.nextReviewAt<=now);
}
export function recordRecitation(state,cardId,result,now=Date.now()){
  const next=copy(state),memory=recitationState(next.recitation),prior=memory.cards[cardId]||{status:'new',attempts:0,lastSeenAt:null,nextReviewAt:null,stage:0};
  const known=result==='known',stage=known?Math.min(prior.stage+1,REVIEW_DAYS.length-1):0;
  memory.cards[cardId]={status:known?'known':'learning',attempts:prior.attempts+1,lastSeenAt:now,nextReviewAt:now+(known?REVIEW_DAYS[stage]*DAY:0),stage};
  next.recitation=memory;next.updatedAt=now;return next;
}
export function recitationStats(data,state,now=Date.now()){
 const memory=recitationState(state?.recitation),cards=data?.cards||[];return {total:cards.length,known:cards.filter(card=>memory.cards[card.id]?.status==='known').length,due:cards.filter(card=>memory.cards[card.id]?.status!=='known'&&memory.cards[card.id]?.nextReviewAt&&memory.cards[card.id].nextReviewAt<=now).length};
}
