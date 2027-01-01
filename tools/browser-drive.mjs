/** Chrome DevTools Protocol driver. Waits for asynchronous modules/WASM, not a DOM snapshot at load. */
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
const [chrome, profile, page, expected="PASS: 6 browser checks; fake port, Blood WASM, no hardware"]=process.argv.slice(2);
const child=spawn(chrome,['--headless','--disable-gpu','--no-sandbox','--disable-dev-shm-usage',`--user-data-dir=${profile}`,'--remote-debugging-port=0','about:blank'],{stdio:['ignore','ignore','inherit']});
let exit, socket, failure;
const closed=new Promise(resolve=>child.once("close",()=>resolve(true)));
child.on('exit',(code,signal)=>{exit=`${code}/${signal}`;});
child.on('error',error=>{exit=error.message;});
async function retry(fn, timeout=20000){const until=Date.now()+timeout;while(Date.now()<until){if(exit)throw Error('Chrome exited: '+exit);try{const r=await fn();if(r)return r;}catch(error){if(exit)throw error;}await sleep(100);}throw Error('browser readiness timed out');}
try{
  const port=(await retry(async()=>await readFile(join(profile,'DevToolsActivePort'),'utf8'))).split('\n')[0];
  const endpoint=`http://127.0.0.1:${port}`;
  const target=await retry(async()=>{const tabs=await (await fetch(endpoint+'/json/list')).json();return tabs.find(t=>t.type==='page');});
  socket=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let counter=0;const pending=new Map();
  socket.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id&&pending.has(m.id)){const {resolve,reject}=pending.get(m.id);pending.delete(m.id);if(m.error)reject(Error(JSON.stringify(m.error)));else resolve(m.result);}else if(m.method==='Runtime.exceptionThrown'){console.error('Browser exception:',JSON.stringify(m.params.exceptionDetails));}});
  function cdp(method,params={}){return new Promise((resolve,reject)=>{const id=++counter;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});}
  await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Page.navigate',{url:page});
  const until=Date.now()+20000;let last='RUNNING';
  while(Date.now()<until){const r=await cdp('Runtime.evaluate',{expression:'document.querySelector("#result")?.textContent',returnByValue:true});last=r?.result?.value??last;if(last.startsWith('PASS:')||last.startsWith('FAIL:'))break;await sleep(100);}
  if(last!==expected)throw Error('browser result: '+last);
  console.log(last);
}catch(error){failure=error;throw error;}
finally{
  socket?.close();
  try{
    child.kill();
    if(!await Promise.race([closed,sleep(5000,false,{ref:false})])){
      child.kill('SIGKILL');
      if(!await Promise.race([closed,sleep(5000,false,{ref:false})]))throw Error('Chrome did not exit');
    }
  }catch(error){
    console.error('Chrome shutdown failed:',error);
    if(!failure)throw error;
  }
}
