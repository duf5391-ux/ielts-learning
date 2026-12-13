import {normalizeLookupTerm, personalWordId, sentenceSpans, wordTokens} from './lookup.js?v=yj-1213-exam-1';

// Exact source slices only. Long sentences use an explicitly labelled fragment;
// paragraph identity remains available for rotation, provenance and saved grades.
export function memorySnippet(p, wordId, maxWords=48) {
  const target=p.matches?.find(m=>m.wordId===wordId)?.highlight||p.highlight||[];
  if(!target.length)return null;
  const sentences=sentenceSpans(p.text);
  const spans=sentences.filter(s=>target.some(h=>h.start>=s.start&&h.end<=s.end));
  const size=s=>wordTokens(s.text).length;
  // Keep enough context: when the target sentence is short, include its adjacent
  // original sentence. Never stitch unrelated parts or generate filler.
  const pairs=sentences.slice(0,-1).map((s,i)=>({start:s.start,end:sentences[i+1].end,text:p.text.slice(s.start,sentences[i+1].end)}))
    .filter(s=>spans.some(t=>t.start>=s.start&&t.end<=s.end&&size(t)<20));
  const candidates=[...spans,...pairs].filter(s=>size(s)<=maxWords).sort((a,b)=>Math.abs(size(a)-30)-Math.abs(size(b)-30));
  let chosen=candidates[0]||spans.sort((a,b)=>size(a)-size(b))[0]||{start:0,end:p.text.length,text:p.text};
  let fragment=!candidates.length;
  if(size(chosen)>maxWords){
    const tokens=wordTokens(chosen.text),hit=target.find(h=>h.start>=chosen.start&&h.end<=chosen.end);
    const index=Math.max(0,tokens.findIndex(t=>t.start+chosen.start<=hit.start&&t.end+chosen.start>=hit.end));
    const from=Math.max(0,Math.min(index-20,tokens.length-maxWords)),to=Math.min(tokens.length,from+maxWords);
    chosen={start:chosen.start+tokens[from].start,end:chosen.start+tokens[to-1].end};
  }
  const start=chosen.start,end=chosen.end,text=p.text.slice(start,end);
  const matches=(p.matches||[{wordId,highlight:target}]).map(m=>({...m,highlight:m.highlight.filter(h=>h.start>=start&&h.end<=end).map(h=>({...h,start:h.start-start,end:h.end-start}))})).filter(m=>m.highlight.length);
  return {...p,id:`mem-${p.id}-${start}-${end}`,memoryParentId:p.id,parentParagraphId:p.parentParagraphId||p.id,
    sentenceStart:(p.sentenceStart||0)+start,sentenceEnd:(p.sentenceStart||0)+end,text,
    wordCount:wordTokens(text).length,matches,highlight:matches.find(m=>m.wordId===wordId)?.highlight||[],
    isSentence:!fragment,isFragment:fragment,translation:start===0&&end===p.text.length?p.translation:''};
}

// Advance only on a committed memory answer; rendering and restoration never consume a sample.
export function rotateMemoryPassages(passages, history, wordId, beforeEventId = null) {
  if (passages.length < 2) return passages;
  const end = beforeEventId ? history.findIndex(e => e.id === beforeEventId) : -1;
  const answers = (end >= 0 ? history.slice(0, end) : history)
    .filter(e => e.type === 'memory' && e.wordId === wordId && !e.undone);
  const previous = passages.findIndex(p => p.id === answers.at(-1)?.passageId);
  const offset = previous >= 0 ? (previous + 1) % passages.length : answers.length % passages.length;
  return [...passages.slice(offset), ...passages.slice(0, offset)];
}

export function withReadingHotlist(base, supplement) {
  if (!supplement) return base;
  const fail = () => { throw new Error('DDDD 阅读例句的数据格式有误'); };
  if (supplement.schemaVersion !== 1 || !Number.isFinite(Date.parse(supplement.observedAt)) ||
      !Array.isArray(supplement.articles) || !Array.isArray(supplement.paragraphs) ||
      (supplement.words !== undefined && !Array.isArray(supplement.words)) ||
      !supplement.matches || typeof supplement.matches !== 'object' || Array.isArray(supplement.matches)) fail();
  const wordMap = new Map(base.words.map(word => [word.id,word]));
  const originalForms = new Set(base.words.flatMap(word =>
    [word.term,...(word.forms || []),...(word.spellingVariants || [])].map(normalizeLookupTerm)));
  let originalOrder = Math.max(0,...base.words.map(word => word.originalOrder || 0));
  for (const definition of supplement.words || []) {
    const term = normalizeLookupTerm(definition?.term);
    const id = personalWordId(term);
    const forms = definition?.forms ?? [];
    const spellingVariants = definition?.spellingVariants ?? [];
    if (!id || id !== definition.id || term !== definition.term || wordMap.has(id) ||
        originalForms.has(term) || typeof definition.meaning !== 'string' || !definition.meaning.trim() ||
        typeof definition.pos !== 'string' || !definition.pos.trim() ||
        !Array.isArray(forms) || !Array.isArray(spellingVariants) ||
        [...forms,...spellingVariants].some(form => typeof form !== 'string' ||
          !personalWordId(form) || normalizeLookupTerm(form) !== form || originalForms.has(form)) ||
        !Object.hasOwn(supplement.matches,id)) fail();
    wordMap.set(id,{id,term,meaning:definition.meaning,pos:definition.pos,forms,spellingVariants,
      acceptedSpellings:spellingVariants,readingHotlistWord:true,originalOrder:++originalOrder,
      topics:[],matches:[]});
  }
  const articleIds = new Set(base.articles.map(article => article.id));
  const paragraphIds = new Set(base.paragraphs.map(paragraph => paragraph.id));
  const articles = new Map(), paragraphs = new Map();
  for (const article of supplement.articles) {
    const source = article?.source;
    if (!source || source.kind !== 'dddd-reading' || articleIds.has(article.id) || articles.has(article.id) ||
        article.id !== `dddd-reading-${source.materialId}` || !/^\d+$/.test(source.materialId) ||
        source.route !== `#reading/jf-${source.materialId}` || ![1,2,3].includes(source.part) ||
        !Number.isInteger(source.rank) || source.rank < 1 || source.rank > 20 || !article.title ||
        !article.topics?.length || !article.topics.every(topic => base.topicTaxonomy.includes(topic))) fail();
    articles.set(article.id,article);
  }
  for (const paragraph of supplement.paragraphs) {
    if (!articles.has(paragraph?.articleId) || paragraphIds.has(paragraph.id) || paragraphs.has(paragraph.id) ||
        !paragraph.isBodyEligible || typeof paragraph.text !== 'string' || !paragraph.text.trim() ||
        !Number.isInteger(paragraph.index) || paragraph.index < 1) fail();
    paragraphs.set(paragraph.id,paragraph);
  }
  for (const [wordId,matches] of Object.entries(supplement.matches)) {
    const word = wordMap.get(wordId);
    if (!word || !Array.isArray(matches) || !matches.length) fail();
    const seen = new Set();
    const forms = new Set([word.term,...(word.forms || []),...(word.spellingVariants || [])].map(normalizeLookupTerm));
    for (const match of matches) {
      const paragraph = paragraphs.get(match?.paragraphId);
      if (!paragraph || match.articleId !== paragraph.articleId || seen.has(paragraph.id) ||
          match.semanticStatus !== 'accepted' || !Array.isArray(match.highlight) ||
          !match.highlight.length || match.occurrences !== match.highlight.length) fail();
      const tokens = new Map(wordTokens(paragraph.text).map(token => [token.start,token]));
      for (const span of match.highlight) {
        const token = tokens.get(span.start);
        if (!token || token.end !== span.end || token.text !== span.form || !forms.has(token.form)) fail();
      }
      seen.add(paragraph.id);
    }
  }
  return {...base, articles:[...base.articles,...articles.values()],
    paragraphs:[...base.paragraphs,...paragraphs.values()], words:[...wordMap.values()].map(word => {
      const matches = supplement.matches[word.id];
      if (!matches) return word;
      const topics = new Set(word.topics || []);
      for (const match of matches) for (const topic of articles.get(match.articleId).topics) topics.add(topic);
      return {...word,topics:base.topicTaxonomy.filter(topic => topics.has(topic)),matches:[...word.matches,...matches]};
    })};
}

export const isReadingHotlistPassage = passage => passage.source.kind === 'dddd-reading';

// Shared original paragraphs are indexed once, then retrieved for any matching word.
export function createCorpus(data) {
  const articles=new Map((data.articles||[]).map(a=>[a.id,a]));
  const shared=new Map((data.paragraphs||[]).map(p=>[p.id,{...p,article:articles.get(p.articleId),matches:[]}]));
  const words=data.words.map(word=>{
    const matches=(word.matches||[]).filter(m=>(m.semanticStatus==='accepted'||word.personal&&m.semanticStatus==='lexical')&&shared.has(m.paragraphId));
    const passages=matches.map(m=>{
      const p=shared.get(m.paragraphId),a=p.article;
      p.matches.push({wordId:word.id,highlight:m.highlight});
      return {...p,id:p.id,highlight:m.highlight,source:{...a.source,title:a.title,paragraph:`第${p.index}段`},sourceLabel:sourceLabel(a),topics:a.topics||[],translation:p.translation||''};
    });
    return {...word,originalMeaning:word.meaning,meaning:word.meaning.replace(/^(?:adj\.|adv\.|n\.|v\.|vt\.|vi\.|prep\.)\s*/,''),passages,acceptedSpellings:word.acceptedSpellings||word.spellingVariants||[]};
  });
  for(const p of shared.values()){
    p.source={...p.article.source,title:p.article.title,paragraph:`第${p.index}段`};
    p.sourceLabel=sourceLabel(p.article);p.topics=p.article.topics||[];
  }
  const wordMap=new Map(words.map(w=>[w.id,w]));
  const topics=[...new Set([...articles.values()].flatMap(a=>a.topics||[]))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
  function ranked(topic='',scope=words,sort='topic'){
    // Topic concentration, not global frequency: generic words should not head every topic.
    const relevance=w=>w.passages.length?w.passages.filter(p=>p.topics.includes(topic)).length/w.passages.length:0;
    const ordered = scope.filter(w=>!topic||w.passages.some(p=>p.topics.includes(topic))).sort((a,b)=>
      sort==='topic'?(topic?relevance(b)-relevance(a):0)||(a.originalOrder-b.originalOrder):
      sort==='original'?(a.originalOrder-b.originalOrder):
      (b.semanticFrequency?.acceptedArticleCount||0)-(a.semanticFrequency?.acceptedArticleCount||0)||
      (b.semanticFrequency?.acceptedOccurrenceCount||0)-(a.semanticFrequency?.acceptedOccurrenceCount||0)||a.originalOrder-b.originalOrder);
    if (sort !== 'topic') return ordered;
    const additions = ordered.filter(word => word.readingHotlistWord);
    if (!additions.length) return ordered;
    const original = ordered.filter(word => !word.readingHotlistWord);
    const mixed = [];
    let added = 0;
    for (const [index,word] of original.entries()) {
      mixed.push(word);
      if ((index + 1) % 3 === 0 && added < additions.length) mixed.push(additions[added++]);
    }
    return [...mixed,...additions.slice(added)];
  }
  function retrieve(ids,topic='',limit=10){
    const wanted=new Set(ids),count=new Map(ids.map(id=>[id,0]));
    const candidates=[...shared.values()].filter(p=>(!topic||p.topics.includes(topic))&&p.matches.some(m=>wanted.has(m.wordId)));
    const selected=[],used=new Set();
    // Retrieve useful coverage before adding repeated hits of the most common word.
    while(selected.length<limit&&selected.length<candidates.length){
      let best=null,bestScore=-1;
      for(const p of candidates){
        if(used.has(p.id))continue;
        const hit=p.matches.filter(m=>wanted.has(m.wordId));
        const score=hit.reduce((n,m)=>n+(count.get(m.wordId)<2?12:1),0)+(p.wordCount>=35&&p.wordCount<=180?2:0)+
          (p.article.source.sourceQuality==='cambridge_original_book_local_transcription'?1:0);
        if(score>bestScore){best=p;bestScore=score;}
      }
      if(!best)break;used.add(best.id);selected.push(best);
      for(const m of best.matches)if(wanted.has(m.wordId))count.set(m.wordId,count.get(m.wordId)+1);
    }
    return selected;
  }
  function forWord(id,topic='',limit=12,hotlist='include'){
    const w=wordMap.get(id);if(!w)return[];
    return w.passages.filter(p=>(!topic||p.topics.includes(topic)) &&
      (hotlist==='include'||isReadingHotlistPassage(p)===(hotlist==='only'))).slice().sort((a,b)=>
      Number(b.source.sourceQuality==='cambridge_original_book_local_transcription')-Number(a.source.sourceQuality==='cambridge_original_book_local_transcription')||
      Math.abs(a.wordCount-85)-Math.abs(b.wordCount-85)).slice(0,limit);
  }
  return {words,articles,paragraphs:shared,topics,ranked,retrieve,forWord,wordMap};
}
export function sourceLabel(article){
  const s=article.source;
  if(s.kind==='user-selection')return s.label||'阅读与写作标记';
  if(s.kind==='dddd-reading')return `九分 DDDD · 阅读 Part ${s.part} · 第 ${s.rank} 名`;
  if(s.book&&(s.section==='listening'||String(s.sourceQuality).includes('listening')))return `剑桥雅思 ${s.book} · Test ${s.test} · 听力 Part ${s.part||s.passage||3}`;
  return s.book?`剑桥雅思 ${s.book} · Test ${s.test} · Passage ${s.passage}`:'补充雅思阅读资料';
}

// Account entries only store the word and the encounter. Original sentences are
// retrieved from the shared file corpus and reconstructed, never copied into a
// separate per-account material database.
export function corpusWithBank(baseData,bank,lookup){
  if(!lookup||!Object.keys(bank||{}).length)return createCorpus(baseData);
  const articles=new Map(baseData.articles.map(a=>[a.id,a]));
  const paragraphs=new Map(baseData.paragraphs.map(p=>[p.id,p]));
  const words=new Map(baseData.words.map(w=>[w.id,w]));
  let order=baseData.words.length;
  for(const entry of Object.values(bank||{})){
    const found=lookup.search(entry,{limit:12}),original=words.get(entry.id);
    const matches=[];
    for(const origin of entry.origins || []){
      if(!origin.context)continue;
      const selected=normalizeLookupTerm(origin.text);
      const highlights=wordTokens(origin.context).filter(token=>token.form===entry.term ||
        (token.form===selected && entry.forms.some(form=>normalizeLookupTerm(form)===selected)))
        .map(token=>({start:token.start,end:token.end}));
      if(!highlights.length)continue;
      const articleId=`marked-${origin.paragraphId}`,id=`${articleId}-${entry.id}`;
      articles.set(articleId,{id:articleId,title:origin.sourceLabel||'阅读与写作标记',topics:[],source:{kind:'user-selection',label:origin.sourceLabel,route:origin.sourceRoute||''}});
      paragraphs.set(id,{id,articleId,index:1,text:origin.context,translation:'',wordCount:wordTokens(origin.context).length});
      matches.push({paragraphId:id,articleId,highlight:highlights,occurrences:highlights.length,semanticStatus:'lexical'});
    }
    for(const sentence of found.sentences){
      if(!articles.has(sentence.articleId))articles.set(sentence.articleId,lookup.getArticle(sentence.articleId));
      if(!paragraphs.has(sentence.id))paragraphs.set(sentence.id,{...sentence,isSentence:true,matches:undefined});
      matches.push({paragraphId:sentence.id,articleId:sentence.articleId,highlight:sentence.highlight,occurrences:sentence.occurrences,semanticStatus:'lexical'});
    }
    // Keep a learner's own definition when the shared deck gains an existing personal word.
    const ownMeaning = original?.readingHotlistWord && entry.dictionarySource === 'user' && entry.meaning.trim();
    words.set(entry.id,{...(original||entry),originalOrder:original?.originalOrder??++order,
      meaning:ownMeaning||original?.meaning||entry.meaning||'',personal:true,bankEntry:entry,
      ...(ownMeaning ? {pos:entry.pos,phonetic:entry.phonetic} : {}),
      lexicalFrequency:found,matches:[...(original?.matches||[]),...matches]});
  }
  return createCorpus({...baseData,articles:[...articles.values()],paragraphs:[...paragraphs.values()],words:[...words.values()]});
}
