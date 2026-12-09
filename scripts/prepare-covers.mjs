import {mkdir,readFile,writeFile} from 'node:fs/promises';
const manifest=JSON.parse(await readFile('public/catalog.json','utf8'));
await mkdir('public/covers',{recursive:true});
for(const item of manifest.items){
 const match=item.stream?.match(/^https:\/\/video\.blender\.org\/download\/web-videos\/([a-f0-9-]{36})-\d+\.mp4$/);
 if(!match)continue;
 try{
 const response=await fetch('https://video.blender.org/api/v1/videos/'+match[1],{signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('metadata HTTP '+response.status);
 const meta=await response.json();
 const expected=item.title.split(':')[0].toLowerCase();
 if(!String(meta.name).toLowerCase().includes(expected))throw Error('title mismatch');
 const url=new URL(meta.previewPath||meta.thumbnailPath,'https://video.blender.org');
 if(url.origin!=='https://video.blender.org')throw Error('unexpected image host');
 const image=await fetch(url,{signal:AbortSignal.timeout(15000)});
 if(!image.ok||!image.headers.get('content-type')?.startsWith('image/'))throw Error('invalid image');
 const bytes=Buffer.from(await image.arrayBuffer());
 if(bytes.length>3000000||!bytes.length)throw Error('invalid image size');
 const ext=image.headers.get('content-type').includes('png')?'png':image.headers.get('content-type').includes('webp')?'webp':'jpg';
 await writeFile('public/covers/'+item.id+'.'+ext,bytes);
 item.image='covers/'+item.id+'.'+ext;
 console.log(item.id, url.href, 'saved');
 }catch(e){console.warn(item.id,String(e));}
}

await writeFile('public/catalog.json',JSON.stringify(manifest,null,2));
