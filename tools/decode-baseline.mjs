import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const upstream = resolve(process.argv[2] ?? '../upstream');
const { Transport } = await import(pathToFileURL(resolve(upstream, 'lib/webserial.js')));
const cases = [
  {id:'empty', chunks:[[192,192]]},
  {id:'split-escape',chunks:[[192,1,219],[220,2,192,192,3,192]],packets:2},
  {id:'split-db',chunks:[[192,219],[221,192]]},
  {id:'bad-head',chunks:[[66,192]]},
  {id:'bad-escape',chunks:[[192,219],[66,192]]},
  {id:'escape-end',chunks:[[192,219,192]]},
  {id:'partial',chunks:[[192,1]]},
  {id:'silent',chunks:[]},
];
export async function originalDecode(spec){
  const t = new Transport({});
  let controller;
  t.device.readable=new ReadableStream({start(c){controller=c;}});
  const loop=t.readLoop();
  const results=[];
  const pending=(async()=>{try{for(let i=0;i<(spec.packets??1);i++)results.push([...await t.read(100)]);return {packets:results};}catch(e){return {packets:results,error:e.message};}})();
  for(const chunk of spec.chunks){controller.enqueue(Uint8Array.from(chunk));await new Promise(r=>setImmediate(r));}
  t.device.readable=null;controller.close();await loop;
  return await pending;
}
const prior=await Promise.all(cases.map(async c=>({...c,result:await originalDecode(c)})));
const json=JSON.stringify({upstream:'a7d2f6ff48eafa1a51b13986d9ea4a975e565912',cases:prior},null,2)+'\n';
if(process.argv[3]) await writeFile(process.argv[3],json); else console.log(json);
