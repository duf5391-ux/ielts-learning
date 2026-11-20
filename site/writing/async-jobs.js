const states=new Set(['ready','running','done','deferred','uncertain','failed']);
const codes=new Set(['AUTH_REQUIRED','ACCOUNT_CHANGED','INVALID_REQUEST','NOT_FOUND','BUSY','LIMIT','TIMEOUT','NOT_CONFIGURED','FAILED']);
const fail=code=>Object.assign(new Error(code),{code});
const key=unit=>'writing-pack/job/v2/'+unit;
const isBinding=value=>/^[a-f0-9]{64}$/.test(value);
const isId=value=>typeof value==='string'&&value.length>=1&&value.length<=160&&/^[a-zA-Z0-9_:-]+$/.test(value);
const waitDefault=(ms,signal)=>new Promise((done,reject)=>{signal?.throwIfAborted();let timer;const cancel=()=>{clearTimeout(timer);reject(signal.reason||new DOMException('Cancelled','AbortError'));};timer=setTimeout(()=>{signal?.removeEventListener('abort',cancel);done();},ms);signal?.addEventListener('abort',cancel,{once:true});});
export function createJobClient({store,identity,send,notify=()=>{},uuid=()=>crypto.randomUUID(),now=()=>Date.now(),wait=waitDefault,lock=async(k,f)=>f()}){
 function read(id){try{return JSON.parse(store.getItem(key(id))||'null');}catch{return null;}}
 const write=(id,value)=>store.setItem(key(id),JSON.stringify(value));
 async function run({unitId,binding,signal,resumeOnly=false}){
  if(!isBinding(binding))throw fail('INVALID_REQUEST');
  const owner=identity(),ensure=()=>{signal?.throwIfAborted();if(!owner||identity()!==owner)throw fail('ACCOUNT_CHANGED');};ensure();
  const entry=await lock(owner+':'+unitId,async()=>{
   ensure();const old=read(unitId);
   if(old?.binding===binding&&old.owner===owner&&isId(old.startId))return old;
   if(resumeOnly)throw fail('NO_RECORDED_JOB');
   const next={owner,binding,startId:uuid(),id:null};write(unitId,next);return next;
  });
  const guard=()=>{ensure();const current=read(unitId);if(!current||current.startId!==entry.startId||current.binding!==binding||current.owner!==owner)throw fail('REQUEST_REPLACED');};
  let action=entry.id?'pack-status':'pack-start',netFailures=0,lastProgressAt=now(),lastCalls=0;
  while(now()-lastProgressAt<600000){
   guard();
   const requestId=action==='pack-start'?entry.startId:uuid(),data={protocol:'ielts-writing/1',action,unitId,requestId,expectedSubject:owner};
   if(action!=='pack-start')data.jobId=entry.id;
   let answer;
   try{answer=await send(data,signal);}catch(error){
    guard();if(error?.name==='AbortError')throw error;
    if(++netFailures>6)throw fail('JOB_CONNECTION');notify(unitId,'reconnecting',lastCalls);
    action=entry.id?'pack-status':'pack-start';await wait(Math.min(1500*netFailures,9000),signal);continue;
   }
   guard();if(answer?.protocol!==data.protocol)throw fail('JOB_REPLY');
   if(answer.ok!==true){
    if(['BUSY','TIMEOUT'].includes(answer.code)&&++netFailures<=6){notify(unitId,'reconnecting',lastCalls);action=entry.id?'pack-status':'pack-start';await wait(2000*netFailures,signal);continue;}
    throw fail(codes.has(answer.code)?answer.code:'FAILED');
   }
   const job=answer.job;
   if(answer.action!==action||answer.requestId!==requestId||answer.unitId!==unitId||!job||!isId(job.id)||(entry.id&&entry.id!==job.id)||!states.has(job.state)||!Number.isInteger(job.completedCalls)||job.completedCalls<lastCalls||job.completedCalls>96)throw fail('JOB_REPLY');
   if(!entry.id){entry.id=job.id;write(unitId,entry);}
   if(job.completedCalls>lastCalls)lastProgressAt=now();
   netFailures=0;lastCalls=job.completedCalls;notify(unitId,job.state,lastCalls,job.retryAfterMs);
   if(job.state==='done'){if(!answer.result||answer.result.unitId!==unitId)throw fail('JOB_REPLY');return answer.result;}
   if(job.state==='failed'||job.state==='uncertain')throw fail(job.state==='failed'?'JOB_FAILED':'JOB_UNCERTAIN');
   action=job.state==='ready'?'pack-step':'pack-status';
   if(job.state==='ready')continue;
   const delay=Math.max(750,Number(job.retryAfterMs)||1500);
   if(delay>30000)throw fail('JOB_DEFERRED');
   await wait(delay,signal);
  }
  throw fail('JOB_CONNECTION');
 }
 const coordinated=options=>lock('work:'+identity()+':'+options.unitId,()=>run(options));
 return {run:coordinated,has:unit=>{const item=read(unit);return !!item&&item.owner===identity()&&isBinding(item.binding)&&isId(item.startId);}};
}
