import {readFile} from 'node:fs/promises';
const {items}=JSON.parse(await readFile('public/catalog.json','utf8'));
let failed=0;
async function probe(url,kind){
 const r=await fetch(url,{signal:AbortSignal.timeout(12000),headers:kind==='video'?{Range:'bytes=0-1023'}:{}});
 const type=r.headers.get('content-type')||'';
 await r.body?.cancel();
 if(!r.ok|| (kind==='image'?!type.startsWith('image/'):!(/video\/|mpegurl|octet-stream/i.test(type))))throw Error('HTTP '+r.status+' '+type);
}
await Promise.all(items.map(async item=>{for(const [kind,url] of [['image',item.image],['video',item.stream],...(item.sources||[]).map(url=>['video',url])]){try{await probe(url,kind);console.log('OK',item.id,kind)}catch(e){failed++;console.log('FAIL',item.id,kind,String(e))}}}));
console.log('Failures:',failed);if(failed)process.exitCode=1;
