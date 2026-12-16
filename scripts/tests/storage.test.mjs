import {test} from "node:test";
import assert from "node:assert/strict";
import {MongoClient} from "mongodb";
import {protect,reveal,eligible} from "../storage-drive.ts";
import {signSession,cookieName} from "../account-session.ts";
import storage from "../../api/storage.ts";
import community from "../../api/community.ts";

test("escolhe mais espaço descontando reservas e contas pausadas",()=>{
  const pool=[{active:true,used:10,limit:100,reserved:60},{active:true,used:50,limit:100},{active:false,used:0,limit:200}];
  assert.deepEqual(eligible(pool,32),[pool[1]]);
  assert.deepEqual(eligible(pool,51),[]);
  assert.equal(eligible(pool,1)[0],pool[1]);
});
test("tokens vinculados a cada conta",()=>{
  process.env.VELYON_ACCOUNT_SESSION_SECRET="s".repeat(45);
  const cipher=protect("refresh-secret","a");
  assert.equal(reveal(cipher,"a"),"refresh-secret");
  assert.throws(()=>reveal(cipher,"b"));
});
test("OAuth, autorização por conta, confirmação, envio privado e aprovação",async t=>{
  const key="k".repeat(40),host="example.org";
  Object.assign(process.env,{VELYON_ACCOUNT_SESSION_SECRET:key,VELYON_CATALOG_ADMIN_KEY:key,
    GOOGLE_DRIVE_CLIENT_ID:"client",GOOGLE_DRIVE_CLIENT_SECRET:"secret",VERCEL_URL:host,VELYON_MONGODB_URI:"mongodb://localhost"});
  const data={};
  t.mock.method(MongoClient.prototype,"db",()=>({collection(name){
    const docs=data[name]??=[];
    const match=f=>d=>Object.entries(f).every(([k,v])=>typeof v!=="object"?d[k]===v:
      "$in" in v?v.$in.includes(d[k]):"$ne" in v?d[k]!==v.$ne:d[k]>v.$gt);
    return {
      createIndex:async()=>"ttl",
      insertOne:d=>docs.push(d),
      find:f=>({toArray:async()=>docs.filter(match(f))}),
      findOne:f=>docs.find(match(f)),
      findOneAndDelete:f=>{const i=docs.findIndex(match(f));return i<0?null:docs.splice(i,1)[0]},
      findOneAndUpdate:()=>({count:1}),
      updateOne:(f,op)=>{
        const d=docs.find(match(f));
        if(d)Object.assign(d,op.$set);
        else docs.push({...f,...op.$set,...op.$setOnInsert});
      }
    };
  }}));
  t.mock.method(MongoClient.prototype,"withSession",async fn=>fn({withTransaction:cb=>cb()}));
  let account="a",transfer,shared=false;
  t.mock.method(globalThis,"fetch",async (input,options)=>{
    const url=String(input);
    if(url.includes("oauth2.googleapis.com")){
      const id=options.body.get("refresh_token")||account;
      return Response.json({access_token:"test-"+id,refresh_token:id});
    }
    const id=options.headers.Authorization.slice(-1);
    if(url.includes("/about?"))return Response.json({user:{permissionId:id,email:id+"@example.org"},
      storageQuota:{usage:id==="a"?90:30,limit:100}});
    if(url.includes("/files/folder?"))return Response.json({ownedByMe:true,permissions:[{role:"owner"}]});
    if(url.includes("generateIds"))return Response.json({ids:["generated-file"]});
    if(url.includes("/upload/")){
      assert.equal(id,"b");
      transfer=JSON.parse(options.body).appProperties.transfer;
      return new Response("",{headers:{location:"https://www.googleapis.com/upload/session"}});
    }
    if(url.includes("/permissions?")){shared=true;return Response.json({id:"public"})}
    if(url.includes("/files/generated-file"))return Response.json({ownedByMe:true,parents:["folder"],mimeType:"video/mp4",size:"35",appProperties:{transfer}});
    return Response.json({id:"folder"});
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
  const draft={title:"Piloto",kind:"Filme",seriesTitle:"",image:"https://example.org/art.jpg",genre:"Drama",description:"Filme"};
  const job=await call("e",{action:"start",name:"Piloto.mp4",bytes:35,authorized:true,draft});
  assert.equal(job.code,200);
  const finish={action:"finish",id:job.data.id};
  assert.equal((await call("f",finish)).code,400);
  assert.equal((await call("e",finish)).code,200);
  assert.equal((await call("e",finish)).code,200);
  assert.equal(data.community_submissions.length,1);
  assert.equal(shared,false);
  const row=data.community_submissions[0];
  assert.equal(row.status,"Pendente");
  const approval=await call("admin",{action:"approve",id:row._id,created:row.created},{}, "",community);
  assert.equal(approval.code,200);
  assert.equal(approval.data.catalog.items[0].stream,"https://drive.google.com/file/d/generated-file/preview");
  assert.equal(shared,true);
});
