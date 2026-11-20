import {account,invoke,signedIn} from './transport.js';
const node=id=>document.getElementById(id),status=(text)=>node('notice').textContent=text;
const next=new URLSearchParams(location.search).get('next'),root=new URL('./',import.meta.url);
if(next){try{const back=new URL(next,root);if(back.origin===root.origin&&back.pathname.startsWith(root.pathname)&&!back.pathname.endsWith('/api.html')){const link=document.querySelector('a');link.href=back.href;link.textContent='← 返回刚才的写作页面';}}catch{}}
node('login').hidden=signedIn;node('member').hidden=!signedIn;
node('identity').textContent=signedIn?'已登录 · 草稿与表达本保存在当前设备的账号空间':'访客草稿在本标签页刷新后保留；登录后可在本机保存，并使用题内 AI。';
async function guarded(button,task){button.disabled=true;try{await task();}catch(error){status(error.message||'请稍后重试。');}finally{button.disabled=false;}}
node('send').onclick=event=>guarded(event.currentTarget,async()=>{await account.sendCode(node('phone').value);status('验证码已发送。');node('code').focus();});
node('verify').onclick=event=>guarded(event.currentTarget,async()=>{await account.verifyCode(node('code').value);location.reload();});
node('logout').onclick=event=>guarded(event.currentTarget,async()=>{await account.logout();location.reload();});
node('check').onclick=event=>guarded(event.currentTarget,async()=>{status('正在为示例题配词…');await invoke('question-pack','2072956240561504258');status('示例题配词成功，题内表达服务可用。');});

