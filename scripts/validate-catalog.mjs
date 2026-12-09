import {readFile} from 'node:fs/promises';
const data=JSON.parse(await readFile('public/catalog.json','utf8'));
if(data.version!==1||!Array.isArray(data.items))throw Error('Invalid manifest');
const ids=new Set();
const https=x=>typeof x==='string'&&URL.canParse(x)&&new URL(x).protocol==='https:';
for(const i of data.items){
 if(!i||typeof i.id!=='string'||!i.id||ids.has(i.id))throw Error('Invalid or duplicate ID');
 ids.add(i.id);
 if(!['Filme','Série','Anime','Canal'].includes(i.kind)||!['title','genre','description','license'].every(k=>typeof i[k]==='string'&&i[k].trim())||!['image','stream','sourcePage'].every(k=>https(i[k])))throw Error('Invalid entry: '+i.id);
 if(i.sources!==undefined&&(!Array.isArray(i.sources)||!i.sources.every(https)))throw Error('Invalid sources: '+i.id);
 for(const k of ['audioLanguages','subtitleLanguages'])if(i[k]!==undefined&&(!Array.isArray(i[k])||!i[k].every(x=>typeof x==='string')))throw Error('Invalid languages: '+i.id);
}
console.log('Catalog validated:',ids.size,'entries. Rights and playback require independent verification.');
