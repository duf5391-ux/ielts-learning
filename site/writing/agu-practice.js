import {writingFetch,writingStorage,signedIn,hasWritingJob} from './transport.js';
'use strict';
const groups={
  line:{lesson:'P03 · 动态图中级',title:'社交中心的五项活动',subtitle:'墨尔本 · 2000–2020 年 · 参与人数',heading:'从变化，到完整走势',kicker:'01 / LINE GRAPH',image:'./assets/priority-review/agu-p03-activities.jpg',note:'数值按课程原图约读。观察起点、终点、转折和组间比较。',vocab:[['film club','电影俱乐部'],['martial arts','武术'],['table tennis','乒乓球'],['amateur dramatics','业余戏剧'],['musical performances','音乐表演'],['participants','参与者']],questions:[
    ['引言','该图展示了 2000 至 2020 年间，墨尔本一家社交中心五项活动参与人数的变化。'],
    ['概述与分组','电影俱乐部和武术的参与人数总体较稳定，乒乓球和音乐表演的人数总体上升，业余戏剧的人数总体下降。','可以写两句'],
    ['持续领先','在整个时期，电影俱乐部一直拥有最多的参与者。'],
    ['先降后升','电影俱乐部的参与人数从 2000 年的约 65 人下降到 2010 年的 60 人，随后在 2020 年回升到约 66 人。'],
    ['围绕数值波动','武术的参与人数在这二十年间一直在约 35 人上下波动。'],
    ['稳定后大幅上升','乒乓球的参与人数在 2005 至 2010 年间保持在约 20 人，随后大幅增加，到 2020 年达到约 54 人。'],
    ['达到峰值后下降','业余戏剧的参与人数从 2000 年的约 26 人小幅增加到 2005 年的约 28 人，随后持续下降，到 2020 年降至约 6 人。'],
    ['从零开始增长','2000 年和 2005 年，音乐表演的参与人数均为零；此后人数逐渐增加，到 2020 年达到约 18 人。']
  ]},
  bar:{lesson:'P06 · 静态图中级',title:'五城咖啡和茶的习惯',subtitle:'澳大利亚 · 过去四周 · 居民比例',heading:'把比较，写得清楚',kicker:'02 / BAR CHART',image:'./assets/priority-review/agu-p06-coffee.jpg',note:'百分比表示各城市居民中，在过去四周有对应购买或饮用习惯的人所占的比例。数值按原图约读。',vocab:[['buy fresh coffee','购买新鲜咖啡'],['buy instant coffee','购买速溶咖啡'],['go to a café for coffee or tea','去咖啡馆喝咖啡或茶'],['residents / respondents','居民 / 受访者'],['percentage points','百分点'],['Sydney / Melbourne','悉尼 / 墨尔本'],['Brisbane / Adelaide / Hobart','布里斯班 / 阿德莱德 / 霍巴特']],questions:[
    ['引言','该柱状图展示了一项关于澳大利亚五个城市居民购买和饮用咖啡及茶的习惯的调查结果。'],
    ['最大 最小与例外','去咖啡馆喝咖啡或茶在四个城市中最普遍，阿德莱德的速溶咖啡购买比例最高。购买新鲜咖啡在五个城市中都是比例最低的选项。','可以写两句'],
    ['合写相近的高数值','在悉尼、墨尔本和霍巴特，过去四周去过咖啡馆的居民比例均超过 60%。'],
    ['两个数字分别对应','布里斯班和阿德莱德去过咖啡馆的居民比例较低，分别约为 55% 和 49%。'],
    ['排名与例外','购买速溶咖啡在四个城市中排名第二，在阿德莱德排名第一，比例约为 50%。','可以继续使用 ranked'],
    ['两个地方各占多少','在布里斯班和阿德莱德，过去四周购买新鲜咖啡的居民比例均约为 34%。'],
    ['比较接近的数值','在悉尼，购买新鲜咖啡和速溶咖啡的居民比例相近，分别约为 44% 和 46%。'],
    ['明显差距与具体数据','在布里斯班，购买速溶咖啡的居民比例约为 53%，购买新鲜咖啡的比例约为 34%，两者相差约 19 个百分点。']
  ]}
};
const $=s=>document.querySelector(s);
const base='writing-workbench:agu-sentence-practice:v1:';
const answers={};let storageError=false;let active='line';let toastTimer;
const all=Object.entries(groups).flatMap(([group,data],gi)=>data.questions.map((q,i)=>({id:`${group}-${i+1}`,number:gi*8+i+1,group,title:q[0],prompt:q[1],hint:q[2]||'用你自己的表达'})));
function setSaveState(error=false){storageError=error;$('#save-state').textContent=error?'保存遇到问题，请复制作答备份':(signedIn?'已自动保存到本机':'访客练习 · 本标签页刷新后保留');$('#save-state').classList.toggle('error',error);}
function readSaved(){try{for(const q of all)answers[q.id]=writingStorage.getItem(base+q.id)||'';const chosen=writingStorage.getItem(base+'group');if(chosen in groups)active=chosen;setSaveState();}catch{for(const q of all)answers[q.id]??='';setSaveState(true);}}
function saveAnswer(id,value){answers[id]=value;try{writingStorage.setItem(base+id,value);setSaveState();}catch{setSaveState(true);}updateProgress();}
function count(group){return all.filter(q=>(!group||q.group===group)&&answers[q.id]?.trim()).length;}
function wordCount(value){return (value.trim().match(/\S+/g)||[]).length;}
function node(tag,className,text){const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n;}
function updateProgress(){const n=count();$('#total-count').replaceChildren(document.createTextNode(String(n)+' '),node('small','', '/ 16'));$('#total-progress').value=n;$('#progress-note').textContent=n===16?'16 句都已填写，可以查看作答':n?'继续按自己的节奏写':'从任意一句开始';for(const key of Object.keys(groups))$(`#${key}-count`).textContent=`${count(key)} / 8`;$('#group-count').textContent=`已填写 ${count(active)} / 8`;
  for(const q of all.filter(q=>q.group===active)){const filled=Boolean(answers[q.id]?.trim());const card=document.getElementById('card-'+q.id);if(card){card.querySelector('.question-status').textContent=filled?'已填写':'待填写';card.querySelector('.question-status').classList.toggle('filled',filled);card.querySelector('.word-count').textContent=wordCount(answers[q.id]||'')+' words';}const jump=document.getElementById('jump-'+q.id);if(jump){jump.classList.toggle('filled',filled);jump.setAttribute('aria-label',`第 ${q.number} 题，${filled?'已填写':'待填写'}`);}}
}
function render(group,scroll=false){active=group;const data=groups[group];try{writingStorage.setItem(base+'group',group);}catch{setSaveState(true);}
  document.querySelectorAll('[data-group]').forEach(t=>{const selected=t.dataset.group===group;t.classList.toggle('active',selected);t.setAttribute('aria-selected',String(selected));t.tabIndex=selected?0:-1;});$('#practice-panel').setAttribute('aria-labelledby','tab-'+group);
  $('#lesson-label').textContent=data.lesson;$('#chart-title').textContent=data.title;$('#chart-subtitle').textContent=data.subtitle;$('#chart-image').src=data.image;$('#chart-image').alt=data.title+'课程原题图';$('#chart-link').href=data.image;$('#chart-crop').classList.toggle('bar',group==='bar');$('#source-note').textContent=data.note;$('#group-kicker').textContent=data.kicker;$('#group-title').textContent=data.heading;
  $('#vocab-list').replaceChildren(...data.vocab.flatMap(([en,zh])=>[node('dt','',en),node('dd','',zh)]));
  const list=document.createDocumentFragment(),jumps=document.createDocumentFragment();
  for(const q of all.filter(q=>q.group===group)){
    const card=node('article','question-card');card.id='card-'+q.id;
    const top=node('div','question-top');top.append(node('span','question-number',String(q.number).padStart(2,'0')),node('h3','',q.title),node('span','question-status','待填写'));
    const label=node('label','question-prompt',q.prompt);label.htmlFor='answer-'+q.id;
    const field=node('textarea','answer');field.id='answer-'+q.id;field.value=answers[q.id]||'';field.rows=3;field.spellcheck=true;field.lang='en';field.autocapitalize='off';field.placeholder='在这里写你的英文…';field.setAttribute('aria-label',`第 ${q.number} 题 ${q.title}`);field.addEventListener('input',()=>saveAnswer(q.id,field.value));
    const foot=node('div','question-footer');foot.append(node('span','',q.hint),node('span','word-count','0 words'));
    card.append(top,label,field,foot);list.append(card);
    const jump=node('a','jump',String(q.number));jump.href='#card-'+q.id;jump.id='jump-'+q.id;jump.addEventListener('click',event=>{event.preventDefault();card.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});field.focus({preventScroll:true});});jumps.append(jump);
  }
  $('#question-list').replaceChildren(list);$('#jump-grid').replaceChildren(jumps);$('#group-end-note').textContent=group==='line'?'这一组写完后，继续练柱状图。':'两组作答可以一起查看和复制。';$('#next-group').textContent=group==='line'?'继续柱状图 →':'查看全部作答 ↗';updateProgress();if(scroll)document.querySelector('.tabs').scrollIntoView({block:'start'});
}
function openReview(){const content=document.createDocumentFragment();for(const key of Object.keys(groups)){content.append(node('h3','',groups[key].lesson+' · '+groups[key].title));for(const q of all.filter(q=>q.group===key)){const item=node('section','review-item');item.append(node('p','',`${q.number}. ${q.prompt}`),node('pre',answers[q.id]?.trim()?'':'empty',answers[q.id]?.trim()||'待填写'));content.append(item);}}$('#review-content').replaceChildren(content);$('#review-intro').textContent=storageError?`已填写 ${count()} / 16 题。请复制这份作答进行备份。`:`已填写 ${count()} / 16 题。作答已保存在本机，可随时继续修改。`;$('#review-dialog').showModal();}
function toast(text){clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,3500);}
document.querySelectorAll('[data-group]').forEach(tab=>{tab.addEventListener('click',()=>render(tab.dataset.group));tab.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const group=e.key==='Home'?'line':e.key==='End'?'bar':active==='line'?'bar':'line';render(group);$('#tab-'+group).focus();}});});
$('#next-group').addEventListener('click',()=>active==='line'?render('bar',true):openReview());$('#review-button').addEventListener('click',openReview);$('#close-review').addEventListener('click',()=>$('#review-dialog').close());$('#continue-writing').addEventListener('click',()=>$('#review-dialog').close());
$('#copy-answers').addEventListener('click',async()=>{const text='阿古门特图表句子练习\n\n'+all.map(q=>`${q.number}. ${q.prompt}\n${answers[q.id]?.trim()||'（待填写）'}`).join('\n\n');try{await navigator.clipboard.writeText(text);toast('全部作答已复制');}catch{toast('请在作答汇总中选择文字并复制');}});
window.addEventListener('storage',event=>{const key=writingStorage.eventKey(event.key);if(key?.startsWith(base)&&key!==base+'group'){const id=key.slice(base.length);if(all.some(q=>q.id===id)){const field=document.getElementById('answer-'+id);if(field!==document.activeElement){answers[id]=event.newValue||'';if(field)field.value=answers[id];updateProgress();}}}});
readSaved();render(active);
