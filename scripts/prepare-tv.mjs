import {cp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
for(const platform of ['webos','tizen']){
 const out='tv-build/'+platform;
 await rm(out,{recursive:true,force:true});
 await mkdir(out,{recursive:true});
 await cp('dist',out,{recursive:true});
 await cp('tv/'+platform,out,{recursive:true});
 const html=await readFile(out+'/index.html','utf8');
 await writeFile(out+'/index.html',html.replace(/(src|href)="\//g,'$1="./').replace('</head>',platform==='tizen'?'<script src="$WEBAPIS/webapis/webapis.js"></script></head>':'</head>'));
 await cp('src-tauri/icons/128x128.png',out+'/icon.png');
 if(platform==='webos')await cp('src-tauri/icons/128x128@2x.png',out+'/largeIcon.png');
}
