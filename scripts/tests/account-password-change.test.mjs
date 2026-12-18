import {test} from "node:test";
import assert from "node:assert/strict";
import {MongoClient} from "mongodb";
import handler from "../../api/account.ts";
import {cookieName,signSession} from "../account-session.ts";
import {passwordHash,verifyPassword} from "../account-password.mjs";

test("account email and password changes are authenticated, isolated and rate limited",async()=>{
  const secret="test-secret".repeat(4),host="test.example.com",a="a".repeat(64),b="b".repeat(64);
  Object.assign(process.env,{VERCEL_ENV:"production",VERCEL_PROJECT_PRODUCTION_URL:host,VITE_PROFILE_SYNC:"1",VELYON_ACCOUNT_SESSION_SECRET:secret,VELYON_MONGODB_URI:"mongodb://fixture"});
  const old="senha-original-segura",next="nova-senha-de-teste";
  const salt="a".repeat(32),originalHash=await passwordHash(old,salt);
  const users=[{_id:"teste@example.com",accountId:a,salt,hash:originalHash,profile:{name:"Robert",avatar:"oceano"}},{_id:"outra@example.com",accountId:b,salt,hash:originalHash}];
  const counts=new Map(),db=MongoClient.prototype.db;
  MongoClient.prototype.db=()=>({collection(name){
    if(name==="preview_accounts")return {
      findOne:async(filter)=>users.find(user=>Object.entries(filter).every(([k,v])=>user[k]===v)),
      updateOne:async(filter,update)=>{
        const user=users.find(user=>Object.entries(filter).every(([k,v])=>user[k]===v));
        if(user)Object.assign(user,update.$set);
        return {matchedCount:user?1:0};
      },
    };
    if(name==="preview_login_attempts")return {createIndex:async()=>"expiry",findOneAndUpdate:async({_id})=>{
      const count=(counts.get(_id)||0)+1;counts.set(_id,count);return {count};
    }};
    assert.equal(name,"account_profile_state_v1");
    return {findOne:async()=>({revision:1,values:{}})};
  }});
  async function call(method,action,body,account,origin="https://"+host){
    let status=200,data;const headers={};
    const cookie=account?cookieName+"="+signSession(account,Date.now()+60000,secret):undefined;
    await handler({method,body,query:{action},headers:{host,origin,cookie}},{setHeader(k,v){headers[k]=v},status(code){status=code;return this},json(value){data=value},end(){}});
    return {status,data,headers};
  }
  try{
    const input={currentPassword:old,newPassword:next};
    assert.equal((await call("GET")).data.email,undefined);
    const result=await call("GET",undefined,undefined,a);
    assert.equal(result.data.email,"teste@example.com");
    assert.equal(result.data.hash,undefined);
    assert.equal((await call("POST","password",input)).status,401);
    assert.equal((await call("POST","password",input,a,"https://evil.example")).status,403);
    assert.equal((await call("POST","password",{...input,newPassword:"curta"},a)).status,400);
    assert.equal((await call("POST","password",{...input,currentPassword:"errada"},a)).status,403);
    const changed=await call("POST","password",input,a);
    assert.equal(changed.status,204);
    assert.match(changed.headers["Set-Cookie"],/HttpOnly/);
    assert.notEqual(users[0].salt,salt);
    assert.notEqual(users[0].hash,originalHash);
    assert.equal(users[1].hash,originalHash);
    assert.equal(await verifyPassword(next,users[0]),true);
    assert.equal((await call("POST","login",{email:users[0]._id,password:old})).status,401);
    assert.equal((await call("POST","login",{email:users[0]._id,password:next})).status,204);
    for(let i=0;i<3;i++)assert.equal((await call("POST","password",input,a)).status,403);
    assert.equal((await call("POST","password",input,a)).status,429);
    assert.equal((await call("GET",undefined,undefined,a)).data.profile.name,"Robert");
    const logout=await call("POST","logout",undefined,a);
    assert.equal(logout.status,204);
    assert.match(logout.headers["Set-Cookie"],/Max-Age=0/);
  }finally{MongoClient.prototype.db=db}
});
