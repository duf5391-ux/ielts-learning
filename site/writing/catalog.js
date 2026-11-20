import {writingFetch,writingStorage,signedIn,hasWritingJob} from './transport.js';
import { createDraft, loadWorkspace, saveWorkspace, readAttempt } from './modules/drafts.js';
import { questionUrl } from './modules/questions.js';
const $ = selector => document.querySelector(selector);
const stateKey = 'writing-workbench:catalog:v1';
let units = [], state = { part: 'all', query: '', type: '', page: 1 };
try { Object.assign(state, JSON.parse(writingStorage.getItem(stateKey) || '{}')); } catch {}
if (!['all', '1', '2'].includes(state.part)) state.part = 'all';
function el(tag, className, text) {
 const node = document.createElement(tag); node.setAttribute('data-v-ea53608f', '');
 if(className) node.className = className; if(text !== undefined) node.textContent = text; return node;
}
function typeOf(unit) { return unit.writingTaskTypeLabel || unit.questionType || ''; }
function renderTypes() {
 const types = [...new Set(units.filter(unit => state.part === 'all' || String(unit.part) === state.part).map(typeOf).filter(Boolean))];
 if(!types.includes(state.type)) state.type = '';
 $('#question-type').replaceChildren(new Option('全部题型', ''), ...types.map(type => new Option(type,type)));
 $('#question-type').value = state.type;
}
function card(unit) {
 const card = el('article','wq-card wq-grid is-open'); card.dataset.unitId = unit.id;
 const text = el('div','wq-grid-text');
 text.append(el('h3','catalog-card-title',unit.titleZh || unit.title),el('p','wq-prompt',unit.paragraphs.join(' ')));
 const foot = el('div','wq-grid-foot'), tags = el('div','wq-grid-tagrow');
 tags.append(el('span','wq-tag','Task '+unit.part));
 if(typeOf(unit)) tags.append(el('span','wq-tag',typeOf(unit)));
 if(unit.imageCount) tags.append(el('span','wq-tag',unit.imageCount+' 张题图'));
 const {workspace,error} = loadWorkspace(unit.id);
 const draft = workspace.drafts[unit.part === 1 ? 'task1' : 'task2'];
 const hasDraft = draft.exactStarted || Boolean(draft.answer.trim());
 const actions = el('div','wq-grid-actions');
 const open = el('a','ielts-action-btn ielts-action-btn--primary',hasDraft ? '继续写作' : '去写作');
 open.href = questionUrl('./',unit.id);
 open.setAttribute('aria-label',(hasDraft ? '继续写作：' : '去写作：')+(unit.titleZh || unit.title));
 actions.append(open);
 if(hasDraft) {
  const restart = el('button','ielts-action-btn','再写一次'); restart.type = 'button';
  restart.addEventListener('click', () => {
   if(!window.confirm('重新开始本题将清空当前草稿、笔记、高亮和计时。已提交的记录会保留。继续？')) return;
   const current = loadWorkspace(unit.id);
   if(current.error) { $('#catalog-error-text').textContent=current.error; $('#catalog-error').hidden=false; return; }
   const type = unit.part===1 ? 'task1' : 'task2';
   Object.assign(current.workspace.drafts[type], {answer:'',exactStarted:false,timer:createDraft(type).timer,anchorNotes:[],highlights:[],updatedAt:new Date().toISOString()});
   try { saveWorkspace(current.workspace); location.assign(questionUrl('./',unit.id)); }
   catch { $('#catalog-error-text').textContent='本机记录保存遇到问题，请再试一次。'; $('#catalog-error').hidden=false; }
  }); actions.append(restart);
 }
 if(readAttempt(unit.id)) tags.append(el('span','wq-tag','已提交'));
 if(error) tags.append(el('span','wq-tag','记录待恢复'));
 foot.append(tags,actions); card.append(text,foot); return card;
}
function render() {
 const query = String(state.query || '').trim().toLowerCase();
 const matching = units.filter(unit => (state.part === 'all' || String(unit.part) === state.part) &&
 (!state.type || typeOf(unit) === state.type) && (!query || [unit.title,unit.titleZh,...unit.paragraphs].join(' ').toLowerCase().includes(query)));
 const pages = Math.max(1,Math.ceil(matching.length/24));
 state.page = Math.max(1,Math.min(pages,Number(state.page)||1));
 $('#question-cards').replaceChildren(...matching.slice((state.page-1)*24,state.page*24).map(card));
 $('#result-count').textContent = matching.length+' 题'; $('#catalog-empty').hidden = matching.length > 0;
 $('#page-label').textContent = state.page+' / '+pages;
 $('#previous-page').disabled = state.page === 1; $('#next-page').disabled = state.page === pages;
 document.querySelectorAll('[data-part]').forEach(button => { button.classList.toggle('is-active',button.dataset.part===state.part); button.setAttribute('aria-pressed',String(button.dataset.part===state.part)); });
 try {writingStorage.setItem(stateKey,JSON.stringify(state));} catch {}
}
async function load() {
 $('#catalog-error').hidden = true;
 try {
  const response = await writingFetch('/api/writing/questions',{cache:'no-store'}), bank = await response.json();
  if(!response.ok || !Array.isArray(bank.units)) throw new Error(bank.error?.message || '九分题库读取遇到问题。');
  units = bank.units;
  $('#count-all').textContent = String(units.length);
  for(const part of [1,2]) $('#count-'+part).textContent = String(units.filter(unit=>unit.part===part).length);
  $('#question-search').value = state.query; $('#catalog-group').hidden = false; renderTypes(); render();
 } catch(error) { $('#catalog-error-text').textContent = error.message; $('#catalog-error').hidden = false; $('#catalog-group').hidden = true; }
}
document.querySelectorAll('[data-part]').forEach(button=>button.addEventListener('click',()=>{state.part=button.dataset.part;state.page=1;renderTypes();render();}));
$('#question-search').addEventListener('input',event=>{state.query=event.target.value;state.page=1;render();});
$('#question-type').addEventListener('change',event=>{state.type=event.target.value;state.page=1;render();});
for(const [selector,delta] of [['#previous-page',-1],['#next-page',1]]) $(selector).addEventListener('click',()=>{state.page+=delta;render();$('.ielts-scroll').scrollTop=0;});
$('#reload-catalog').addEventListener('click',load);
window.addEventListener('pageshow',event=>{if(event.persisted)render();});
load();
