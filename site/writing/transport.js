import {createAccount} from '../word-context/src/account.js';
import {createJobClient} from './async-jobs.js';
const root=new URL('./',import.meta.url);
const sdk=globalThis.IELTSCloudBaseSDK;
let client;
export const account=createAccount({sdk:{init(options){client=sdk.init({...options,timeout:660000});return client;}}});
await account.ready;
const session=account.getSession();
const uid=session.status==='signed-in'?session.user.uid:null;
const prefix=uid?'ielts-writing:'+encodeURIComponent(session.user.owner)+':':'';
const guestPrefix='ielts-writing:guest-tab:v1:';
const guestNotice='访客草稿在本标签页刷新后保留；登录后可在本机保存。';
export const signedIn=Boolean(uid);
const messages={AUTH_REQUIRED:'请先登录写作账号，再使用本题 AI。',ACCOUNT_CHANGED:'账号已变化，请刷新后继续。',BUSY:'配题服务正忙，请稍后再试。',LIMIT:'已达到本次或今日用量上限，请稍后再试。',TIMEOUT:'配题服务响应超时，请重试。',NOT_CONFIGURED:'写作 AI 暂时无法连接，请稍后再试。',FAILED:'写作 AI 暂时无法完成这次请求，请重试。',UNKNOWN_UNIT:'请在题库中重新打开这道题。',INVALID_REQUEST:'请检查题目和作文内容，语言讲解至少需要 40 个英文单词。'};
const failure=code=>Object.assign(Error(messages[code]||messages.FAILED),{code});
Object.assign(messages,{NO_RECORDED_JOB:'题目或词库版本已更新，请重新点击本题表达。',REQUEST_REPLACED:'题目或配词任务已经变化，请重新打开本题。',JOB_REPLY:'任务结果与当前题目不匹配，请重新打开本题。',JOB_CONNECTION:'进度已保留，连接恢复后可继续查询本题。',JOB_FAILED:'本次整理未完成，已停止后续调用。',JOB_UNCERTAIN:'上次调用的计费结果待确认，已暂停后续调用。',JOB_DEFERRED:'当前用量或并发已达上限，进度已保留，请稍后继续。',NOT_FOUND:'这项任务的记录已过期，请重新选择本题。'});
function permission(){if(!uid)throw failure('AUTH_REQUIRED');try{account.assertIdentity(uid);}catch{throw failure('ACCOUNT_CHANGED');}}
let leaving=false;
account.subscribe(state=>{
 const changed=(state.status==='signed-in'&&state.user.uid!==uid)||(uid&&['guest','error'].includes(state.status))||(uid&&state.status==='checking'&&!state.user);
 if(changed&&!leaving){leaving=true;document.documentElement.style.visibility='hidden';location.reload();}
});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
export const writingStorage=Object.freeze({
 getItem(key){if(!uid)return sessionStorage.getItem(guestPrefix+key);permission();return localStorage.getItem(prefix+key);},
 setItem(key,value){if(!uid){sessionStorage.setItem(guestPrefix+key,String(value));return;}permission();localStorage.setItem(prefix+key,String(value));},
 removeItem(key){if(!uid){sessionStorage.removeItem(guestPrefix+key);return;}permission();localStorage.removeItem(prefix+key);},
 eventKey(key){return uid&&key?.startsWith(prefix)?key.slice(prefix.length):null;}
});
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
const readJSON=async name=>{const r=await fetch(new URL(name,root));if(!r.ok)throw Error('教学资料读取遇到问题。');return r.json();};
let bank;
const questionBank=()=>bank??=readJSON('data/writing-bank.json').catch(error=>{bank=null;throw error;});
async function question(id){if(!id||id==='local-income-equality')return readJSON('data/writing-unit.json');return (await questionBank()).units.find(unit=>unit.id===id);}
const notebookKey='expression-notebook';
function notebook(method,path,body){
 if(!uid&&method==='GET')return {items:[]};
 permission();
 const rows=JSON.parse(writingStorage.getItem(notebookKey)||'[]');
 if(method==='GET')return {items:rows};
 if(method==='DELETE'){const id=decodeURIComponent(path.split('/').at(-1));const items=rows.filter(item=>item.id!==id);writingStorage.setItem(notebookKey,JSON.stringify(items));return {items};}
 if(method!=='POST'||!Array.isArray(body.items)||body.items.length<1||body.items.length>10)throw failure('INVALID_REQUEST');
 const clean=s=>s.trim().replace(/\s+/g,' ').toLowerCase(),seen=new Set(rows.map(i=>clean(i.en)));const incoming=[];
 for(const item of body.items){
  if(!item||['en','zh','unitId'].some(k=>typeof item[k]!=='string'||!item[k].trim()||item[k].length>300))throw failure('INVALID_REQUEST');
  const key=clean(item.en);if(seen.has(key))continue;seen.add(key);
  incoming.unshift({id:crypto.randomUUID(),addedAt:new Date().toISOString(),en:item.en.trim(),zh:item.zh.trim(),unitId:item.unitId,example:String(item.example||'').slice(0,4000),before:String(item.before||'').slice(0,4000),fromBank:item.fromBank===true});
 }
 const items=[...incoming,...rows].slice(0,200);writingStorage.setItem(notebookKey,JSON.stringify(items));return {items,added:incoming.length};
}
async function sendEvent(data,signal){
 permission();signal?.throwIfAborted();
 const reply=await client.callFunction({name:'ielts-writing-workbench',data,parse:true},undefined,{timeout:45000});
 signal?.throwIfAborted();permission();
 if(!reply||reply.error||(!reply.result&&reply.code))throw failure('JOB_CONNECTION');
 if(typeof reply?.result==='string'){try{return JSON.parse(reply.result);}catch{throw failure('JOB_REPLY');}}
 return reply?.result;
}
const jobClient=createJobClient({store:writingStorage,identity:()=>{permission();return uid;},send:sendEvent,
 lock:(key,work)=>navigator.locks?navigator.locks.request('ielts-writing-job:'+key,work):work(),
 notify:(unitId,stage,completedCalls)=>window.dispatchEvent(new CustomEvent('writing-job-progress',{detail:{unitId,stage,completedCalls}}))});
export function hasWritingJob(unitId){try{return signedIn&&jobClient.has(unitId);}catch{return false;}}
export async function invoke(action,unitId,answer,signal,{resumeOnly=false}={}){
 permission();signal?.throwIfAborted();
 if(!['question-pack','prepare','explain'].includes(action))throw failure('INVALID_REQUEST');
 if(action==='question-pack'){
  const versions=await readJSON('data/job-bindings.json');
  return jobClient.run({unitId,binding:versions[unitId],resumeOnly,signal});
 }
 const data={protocol:'ielts-writing/1',action,unitId,requestId:crypto.randomUUID(),expectedSubject:uid};
 if(action==='explain')data.answer=answer;
 const reply=await client.callFunction({name:'ielts-writing-workbench',data});
 signal?.throwIfAborted();permission();
 let result=reply.result;if(typeof result==='string'){try{result=JSON.parse(result);}catch{throw failure('FAILED');}}
 if(result?.protocol!==data.protocol)throw failure('FAILED');
 if(result.ok!==true)throw failure(Object.hasOwn(messages,result.code)?result.code:'FAILED');
 if(result.requestId!==data.requestId||result.unitId!==unitId||result.action!==action||!result.result)throw failure('FAILED');
 return result.result;
}
export async function writingFetch(path,options={}){
 const url=new URL(path,root),route=url.pathname;
 if(url.origin!==root.origin||!route.startsWith('/api/'))return fetch(url,options);
 try{
  const method=options.method||'GET',body=options.body?JSON.parse(options.body):{};
  if(method==='GET'&&route==='/api/writing/questions')return response(await readJSON('data/catalog.json'));
  if(method==='GET'&&route==='/api/writing/unit'){const found=await question(url.searchParams.get('id'));return found?response(found):response({error:{message:messages.UNKNOWN_UNIT}},404);}
  if(method==='GET'&&route==='/api/coach/bank'){const [unit,library,variants]=await Promise.all([question(url.searchParams.get('unit')),readJSON('data/library.json'),readJSON('data/library-map.json')]);return response({...library,...variants[JSON.stringify(unit?.bankTopics||[])]});}
  if(method==='GET'&&route==='/api/health')return response({ready:signedIn,model:'deepseek-flash',provider:'DeepSeek',service:'写作工作台'});
  if(/^\/api\/coach\/notebook(?:\/[^/]+)?$/.test(route))return response(notebook(method,route,body));
  if(method==='POST'&&['/api/coach/question-pack','/api/coach/prepare','/api/coach/explain'].includes(route))return response(await invoke(route.split('/').at(-1),body.unit?.id,body.answer,options.signal,{resumeOnly:body.resumeOnly===true}));
  return response({error:{message:'请选择写作题内的专用操作。'}},404);
 }catch(error){if(error.name==='AbortError')throw error;const code=Object.hasOwn(messages,error.code)?error.code:'FAILED';return response({error:{code,message:messages[code]}},code==='AUTH_REQUIRED'?401:code==='LIMIT'?429:code==='ACCOUNT_CHANGED'?409:503);}
}
if(window.top===window&&location.pathname.endsWith('/api.html')===false){
 const nav=document.createElement('a');const destination=new URL('api.html',root);destination.searchParams.set('next',location.pathname+location.search+location.hash);nav.href=destination;nav.className='writing-account';nav.textContent=signedIn?'写作账号':session.status==='unavailable'?'账号连接待恢复':'登录 · 保存草稿';
 const area=document.querySelector('.catalog-nav,.control-left,.coach-header,.practice-header,header');
 if(area)area.append(nav);
 const catalog=document.querySelector('.catalog-header');
 if(catalog){const link=document.createElement('a');link.className='writing-account';link.href=new URL('../word-context/',root);link.textContent='返回语境站';catalog.append(link);}
 if(!signedIn){
  const note=document.createElement('small');note.textContent=guestNotice;note.style.cssText='display:block;font-size:12px;line-height:1.45;color:#52645b;';
  const placement=document.querySelector('.writing-answer-panel__count')||catalog||area;
  placement?.append(note);
 }
}

