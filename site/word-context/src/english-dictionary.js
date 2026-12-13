// Source text is loaded once, independently of account state and study grading.
let dictionary=null;
const normalize=value=>String(value??'').toLowerCase().replace(/’/g,"'").trim().replace(/\s+/g,' ');
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function setEnglishDictionary(data){dictionary=data;}
export async function loadEnglishDictionary(){
 try{const response=await fetch(new URL('../data/english-definitions.json',import.meta.url));if(response.ok)setEnglishDictionary(await response.json());}catch{}
}
export function englishEntry(word){
 if(word.dictionaryEnglish?.length)return {head:word.term,senses:word.dictionaryEnglish,source:'ECDICT'};
 if(!dictionary)return null;
 for(const term of [word.term,...(word.acceptedSpellings||[]),...(word.forms||[])]){
  const key=normalize(term);
  if(Object.hasOwn(dictionary.entries,key))return {head:key,senses:dictionary.entries[key],source:'ECDICT'};
  if(Object.hasOwn(dictionary.studyGlosses||{},key))return {head:key,senses:[dictionary.studyGlosses[key]],source:'study'};
  const head=Object.hasOwn(dictionary.aliases,key)&&dictionary.aliases[key][0];
  if(head&&Object.hasOwn(dictionary.entries,head))return {head,senses:dictionary.entries[head],source:'ECDICT'};
 }
 return null;
}
export function englishMeaning(word){
 const entry=englishEntry(word);
 if(!entry)return `<div class="english-definition missing"><span>英文词典释义</span><p>${dictionary?'本词典暂未收录这个词语的英文释义。':'英文释义暂未加载，请稍后重新打开页面。'}</p></div>`;
 const senses=entry.senses;
 const study=entry.source==='study';
 const title=study?'英文学习释义':'英文词典释义';
 const credit=study?'<small>语境学习 · AI 参考释义</small>':'<a href="https://github.com/skywind3000/ECDICT" target="_blank" rel="noopener noreferrer">ECDICT ↗</a>';
 const text=list=>list.map(x=>`<p lang="en">${esc(x)}</p>`).join('');
 return `<section class="english-definition"><div class="english-definition-heading"><span>${title}${entry.head!==normalize(word.term)?` · ${esc(entry.head)}`:''}</span>${credit}</div>${text(senses.slice(0,3))}${senses.length>3?`<details><summary>其他 ${senses.length-3} 条词典义项</summary>${text(senses.slice(3))}</details>`:''}</section>`;
}
