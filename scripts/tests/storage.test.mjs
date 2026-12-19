import {test} from "node:test";
import assert from "node:assert/strict";
import {MongoClient} from "mongodb";
import {protect,reveal,eligible,orderAccounts,validateAccountOrder,prepareUploadFolders} from "../storage-drive.ts";
import {signSession,cookieName} from "../account-session.ts";
import {uploadFolders,uploadName} from "../../src/communityCategory.ts";
import storage from "../../api/storage.ts";
import community from "../../api/community.ts";

test("escolhe mais espaço descontando reservas e contas pausadas",()=>{
  const pool=[{active:true,used:10,limit:100,reserved:60},{active:true,used:50,limit:100},{active:false,used:0,limit:200}];
  assert.deepEqual(eligible(pool,32),[pool[1]]);
  assert.deepEqual(eligible(pool,51),[]);
  assert.equal(eligible(pool,1)[0],pool[1]);
});
test("prioridade explícita prevalece sobre espaço e ignora contas indisponíveis",()=>{
  const pool=[{_id:"a",active:true,limit:100,used:70,priority:0},{_id:"b",active:true,limit:100,used:0,priority:1},{_id:"c",active:false,limit:100,used:0,priority:2}];
  assert.deepEqual(orderAccounts([...pool].reverse()),pool);
  assert.equal(eligible(pool,20)[0]._id,"a");
  assert.equal(eligible(pool,31)[0]._id,"b");
  assert.deepEqual(validateAccountOrder(["b","c","a"],pool),["b","c","a"]);
  assert.throws(()=>validateAccountOrder(["a","a","b"],pool));
  assert.throws(()=>validateAccountOrder(["other","b","c"],pool));
});
test("tokens vinculados a cada conta",()=>{
  process.env.VELYON_ACCOUNT_SESSION_SECRET="s".repeat(45);
  const cipher=protect("refresh-secret","a");
  assert.equal(reveal(cipher,"a"),"refresh-secret");
  assert.throws(()=>reveal(cipher,"b"));
});
test("organiza categorias, títulos e episódios",()=>{
  const draft={title:"O Filme",kind:"Filme",genre:"Drama",season:1,episode:0,seriesTitle:""};
  assert.deepEqual(uploadFolders(draft),["Filmes","O Filme"]);
  assert.deepEqual(uploadFolders({...draft,durationMinutes:12}),["Curtas","O Filme"]);
  assert.deepEqual(uploadFolders({...draft,genre:"Documentário"}),["Documentários","O Filme"]);
  const serie={...draft,kind:"Série",seriesTitle:"Minha/Série",season:2,episode:3};
  assert.deepEqual(uploadFolders(serie),["Séries","Minha Série","Temporada 02"]);
  assert.deepEqual(uploadFolders({...serie,genre:"Dorama"}),["Doramas","Minha Série","Temporada 02"]);
  assert.deepEqual(uploadFolders({...serie,kind:"Anime"}),["Animes","Minha Série","Temporada 02"]);
  assert.equal(uploadName(serie,"abcdefgh-uuid","original.webm"),"S02E03 - O Filme - abcdefgh.webm");
});
test("OAuth, autorização por conta, confirmação, envio privado e aprovação",async t=>{
  const key="k".repeat(40),host="example.org";
  Object.assign(process.env,{VELYON_ACCOUNT_SESSION_SECRET:key,VELYON_CATALOG_ADMIN_KEY:key,
    GOOGLE_DRIVE_CLIENT_ID:"client",GOOGLE_DRIVE_CLIENT_SECRET:"secret",VERCEL_URL:host,VELYON_MONGODB_URI:"mongodb://localhost"});
  const data={};
  t.mock.method(MongoClient.prototype,"db",()=>({collection(name){
    const docs=data[name]??=[];
    const match=f=>d=>Object.entries(f).every(([k,v])=>{
      const value=k.split(".").reduce((obj,part)=>obj?.[part],d);
      return typeof v!=="object"?value===v:"$in" in v?v.$in.includes(value):"$ne" in v?value!==v.$ne:value>v.$gt;
    });
    return {
      createIndex:async()=>"ttl",
      insertOne:d=>docs.push(d),
      replaceOne:(f,d,options={})=>{
        const i=docs.findIndex(match(f));
        if(i>=0){docs[i]=d;return {matchedCount:1}}
        if(options.upsert){docs.push(d);return {upsertedCount:1}}
        return {matchedCount:0};
      },
      find:f=>({toArray:async()=>docs.filter(match(f))}),
      findOne:f=>docs.find(match(f)),
      findOneAndDelete:f=>{const i=docs.findIndex(match(f));return i<0?null:docs.splice(i,1)[0]},
      findOneAndUpdate:(f,op)=>{
        if(name!=="storage_folders")return {count:1};
        let d=docs.find(match(f));
        if(!d){d={...op.$setOnInsert};docs.push(d)}
        return d;
      },
      deleteMany:f=>{for(let i=docs.length-1;i>=0;i--)if(match(f)(docs[i]))docs.splice(i,1)},
      deleteOne:f=>{const i=docs.findIndex(match(f));if(i>=0)docs.splice(i,1);return {deletedCount:i>=0?1:0}},
      updateOne:(f,op,options={})=>{
        const d=docs.find(match(f));
        if(d){
          Object.assign(d,op.$set);
          for(const [k,v] of Object.entries(op.$inc||{}))d[k]=(d[k]||0)+v;
          for(const k of Object.keys(op.$unset||{}))delete d[k];
        }else if(options.upsert)docs.push({...f,...op.$set,...op.$setOnInsert});
        return {matchedCount:d?1:0};
      }
    };
  }}));
  t.mock.method(MongoClient.prototype,"withSession",async fn=>fn({withTransaction:cb=>cb()}));
  let account="a",transfer,shared=false,googleCalls=0,serial=0,fileId,fileParent;
  const jpeg=Buffer.from([255,216,255,224,0,0,0,0,0,0,0,0,0,0,255,217]);
  const frame="data:image/jpeg;base64,"+jpeg.toString("base64");
  const mime="application/vnd.google-apps.folder";
  const folder=(id,name,parents=[])=>({id,name,parents,mimeType:mime,ownedByMe:true,permissions:[{role:"owner"}]});
  const tree=new Map([["folder",folder("folder","Velyon Comunidade")],["existing-films",folder("existing-films","Filmes",["folder"])]]);
  t.mock.method(globalThis,"fetch",async (input,options)=>{
    googleCalls++;
    assert.notEqual(options.method,"DELETE","remoção não deve excluir arquivos do Drive");
    const url=new URL(input);
    if(url.hostname==="oauth2.googleapis.com"){
      const id=options.body.get("refresh_token")||account;
      return Response.json({access_token:"test-"+id,refresh_token:id});
    }
    const id=options.headers.Authorization.slice(-1);
    if(url.hostname==="lh3.googleusercontent.com"){assert.equal(id,"b");return new Response(jpeg,{headers:{"Content-Type":"image/jpeg"}})}
    if(url.pathname.endsWith("/about"))return Response.json({user:{permissionId:id,emailAddress:id+"@example.org"},
      storageQuota:{usage:id==="a"?90:30,limit:100}});
    if(url.pathname.endsWith("/generateIds"))return Response.json({ids:["generated-"+ ++serial]});
    if(url.pathname.includes("/upload/")){
      assert.equal(id,"b");
      const body=JSON.parse(options.body);
      transfer=body.appProperties.transfer;
      fileId=body.id;
      fileParent=body.parents[0];
      assert.equal(tree.get(fileParent).name,"Piloto");
      assert.equal(tree.get(fileParent).parents[0],"existing-films");
      assert.match(body.name,/^Piloto - .+\.mp4$/);
      return new Response("",{headers:{location:"https://www.googleapis.com/upload/session"}});
    }
    if(url.pathname.endsWith("/permissions")){shared=true;return Response.json({id:"public"})}
    if(url.pathname.endsWith("/files")){
      if(options.method==="POST"){
        const body=JSON.parse(options.body);
        const key=body.id||"folder";
        if(tree.has(key)&&body.id)return new Response("",{status:409});
        const value=folder(key,body.name,body.parents);
        tree.set(key,value);
        return Response.json(value);
      }
      const q=url.searchParams.get("q")||"";
      return Response.json({files:[...tree.values()].filter(f=>q.includes("'"+f.parents[0]+"' in parents")&&q.includes("name = '"+f.name+"'"))});
    }
    const key=url.pathname.split("/").at(-1);
    if(key===fileId)return Response.json({thumbnailLink:"https://lh3.googleusercontent.com/drive-storage/test=s220",ownedByMe:true,parents:[fileParent],mimeType:"video/mp4",size:"35",appProperties:{transfer}});
    return tree.has(key)?Response.json(tree.get(key)):new Response("",{status:404});
  });
  async function call(user,body,query={},cookie="",handler=storage){
    const headers={host,origin:"https://"+host,cookie};
    if(user==="admin")headers.authorization="Bearer "+key;
    else if(user)headers.cookie=cookieName+"="+signSession(user.repeat(64),Date.now()+30000,key);
    const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(data){this.data=data},end(){}};
    await handler({method:body?"POST":"GET",headers,query,body},res);
    return res;
  }
  assert.equal((await call(null)).code,401);
  assert.equal((await call("e",{action:"connect"})).code,400);
  for(const id of ["a","b"]){
    account=id;
    const start=await call("admin",{action:"connect"});
    const query={state:new URL(start.data.url).searchParams.get("state"),code:"code"};
    assert.equal((await call(null,null,query)).code,400);
    const cookie=start.headers["Set-Cookie"].split(";")[0];
    assert.equal((await call(null,null,query,cookie)).code,200);
    assert.equal((await call(null,null,query,cookie)).code,400);
  }
  const panel=(await call("admin")).data;
  assert.equal(panel.accounts.length,2);
  assert.equal(panel.accounts[0].secret,undefined);
  assert.deepEqual((await call("e")).data,{enabled:true});
  const ids=[...panel.accounts].reverse().map(a=>a.id);
  assert.equal((await call("e",{action:"reorder",ids})).code,403);
  assert.equal((await call("admin",{action:"reorder",ids:[ids[0],ids[0]]})).code,400);
  assert.equal((await call("admin",{action:"reorder",ids})).code,200);
  assert.deepEqual((await call("admin")).data.accounts.map(a=>a.id),ids);
  const draft={title:"Piloto",kind:"Filme",seriesTitle:"",image:"https://example.org/art.jpg",genre:"Drama",description:"Filme"};
  const job=await call("e",{action:"start",name:"Piloto.mp4",bytes:35,authorized:true,draft:{...draft,image:""},frame});
  assert.equal(job.code,200,JSON.stringify(job.data));
  const allocated=data.storage_accounts.find(a=>a.email==="b@example.org");
  const db=new MongoClient("mongodb://localhost").db("velyon_play");
  const destinations=await prepareUploadFolders(db,allocated,"test-b",uploadFolders(draft));
  assert.deepEqual(destinations,["existing-films",fileParent]);
  assert.equal([...tree.values()].filter(f=>f.name==="Piloto").length,1);
  const episodic={...draft,kind:"Série",seriesTitle:"Minha Série",season:2,episode:3};
  const first=await prepareUploadFolders(db,allocated,"test-b",uploadFolders(episodic));
  const second=await prepareUploadFolders(db,allocated,"test-b",uploadFolders({...episodic,episode:4}));
  assert.deepEqual(first,second);
  assert.equal(tree.get(first[2]).name,"Temporada 02");
  tree.get(first[2]).permissions.push({role:"reader"});
  await assert.rejects(prepareUploadFolders(db,allocated,"test-b",uploadFolders(episodic)),/privada/);
  const id=panel.accounts.find(a=>a.email==="b@example.org").id;
  const remove={action:"remove",id};
  assert.equal((await call("e",remove)).code,403);
  assert.match((await call("admin",remove)).data.error,/envios em andamento/);
  const finish={action:"finish",id:job.data.id};
  assert.equal((await call("f",finish)).code,400);
  assert.equal((await call("e",finish)).code,200);
  assert.equal((await call("e",finish)).code,200);
  assert.equal(data.community_submissions.length,1);
  assert.equal(shared,false);
  const row=data.community_submissions[0];
  assert.equal(row.status,"Pendente");
  assert.equal(row.coverFrame,frame);
  assert.match(row.draft.image,/\?cover=upload-/);
  // Simulate an older pending upload without a previously extracted frame.
  row.draft.image="";delete row.coverFrame;
  assert.match((await call("admin",remove)).data.error,/aguardando aprovação/);
  const approval=await call("admin",{action:"approve",id:row._id,created:row.created},{}, "",community);
  assert.equal(approval.code,200);
  assert.equal(approval.data.catalog.items[0].stream,"https://drive.google.com/file/d/"+fileId+"/preview");
  assert.equal(shared,true);
  assert.equal(row.coverFrame,frame);
  assert.match(approval.data.catalog.items[0].image,/\?cover=upload-/);
  const before=googleCalls;
  assert.deepEqual((await call("admin",remove)).data,{ok:true});
  assert.equal(googleCalls,before,"remover cadastro não chama o Google");
  assert.equal(data.storage_accounts.some(a=>a._id===id),false);
  assert.equal(data.community_submissions[0].status,"Aprovado");
  assert.equal(data.shared_catalogs[0].items.length,1);
  assert.equal((await call("admin")).data.accounts.length,1);
  const other=panel.accounts.find(a=>a.id!==id).id;
  data.storage_accounts.push({_id:"other:account",environment:"other",active:true,secret:"secret"});
  assert.deepEqual((await call("admin",{action:"remove",id:"other:account"})).data,{ok:true});
  assert.equal(data.storage_accounts.some(a=>a._id==="other:account"),true);
  assert.deepEqual((await call("admin",{action:"remove",id:other})).data,{ok:true});
  assert.deepEqual((await call("e")).data,{enabled:false,reason:"no-account"});
  // A new, explicit OAuth connection restores eligibility.
  account="b";
  const start=await call("admin",{action:"connect"});
  const query={state:new URL(start.data.url).searchParams.get("state"),code:"code"};
  assert.equal((await call(null,null,query,start.headers["Set-Cookie"].split(";")[0])).code,200);
  assert.deepEqual((await call("e")).data,{enabled:true});
});
