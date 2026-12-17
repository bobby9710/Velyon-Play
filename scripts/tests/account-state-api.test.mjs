import {test} from "node:test";
import assert from "node:assert/strict";
import {MongoClient} from "mongodb";
import handler from "../../api/account.ts";
import {cookieName,signSession} from "../account-session.ts";
test("authenticated account state uses isolated Mongo documents and optimistic locking",async()=>{
 const key="secret-test-value".repeat(3),host="test.example.com",a="a".repeat(64),b="b".repeat(64);
 Object.assign(process.env,{VERCEL_ENV:"production",VERCEL_PROJECT_PRODUCTION_URL:host,VITE_PROFILE_SYNC:"1",VELYON_ACCOUNT_SESSION_SECRET:key,VELYON_MONGODB_URI:"mongodb://fixture"});
 const states=new Map(),db=MongoClient.prototype.db;
 MongoClient.prototype.db=()=>({collection(name){
   if(name==="preview_accounts")return {findOne:async({accountId})=>[a,b].includes(accountId)?{_id:accountId,profile:{name:"Robert",avatar:"oceano"}}:null};
   assert.equal(name,"account_profile_state_v1");
   return {findOne:async({_id})=>states.get(_id)||null,updateOne:async({_id,revision},update)=>{
     const current=states.get(_id);
     if(update.$setOnInsert){if(!current)states.set(_id,{_id,...update.$setOnInsert});return {matchedCount:current?1:0}}
     if(current?.revision!==revision)return {matchedCount:0};
     states.set(_id,{_id,revision:revision+1,...update.$set});return {matchedCount:1};
   }};
 }});
 async function call(method,account,body,origin="https://"+host,action="state"){
   let status=200,data;
   const cookie=account?cookieName+"="+signSession(account,Date.now()+60000,key):undefined;
   await handler({method,body,query:{action},headers:{host,origin,cookie}},{setHeader(){},status(code){status=code;return this},json(value){data=value},end(){}});
   return {status,data};
 }
 try{
   assert.equal((await call("GET",null)).status,401);
   assert.deepEqual((await call("GET",a)).data,{revision:1,values:{}});
   const body={revision:1,values:{"velyon-kids-youtube":"off"}};
   assert.equal((await call("POST",a,body,"https://evil.example")).status,403);
   assert.equal((await call("POST",a,{revision:1,values:{"velyon-kids-pin":"1234"}})).status,400);
   assert.equal((await call("POST",a,body)).status,200);
   assert.equal((await call("POST",a,body)).status,409);
   assert.deepEqual((await call("GET",b)).data,{revision:1,values:{}});
   assert.equal((await call("GET",a)).data.values["velyon-kids-youtube"],"off");
 }finally{MongoClient.prototype.db=db}
});
