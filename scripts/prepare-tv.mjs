import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
for(const platform of ['webos','tizen']){
 const out='tv-build/'+platform;
 await mkdir(out,{recursive:true});
 await cp('dist',out,{recursive:true});
 await cp('tv/'+platform,out,{recursive:true});
 const html=await readFile(out+'/index.html','utf8');
 await writeFile(out+'/index.html',html.replace(/(src|href)="\//g,'$1="./'));
 await cp('src-tauri/icons/128x128.png',out+'/icon.png');
 if(platform==='webos')await cp('src-tauri/icons/128x128@2x.png',out+'/largeIcon.png');
}
