import { test } from "node:test";
import { strict as assert } from "node:assert";
import { generateKeyPairSync } from "node:crypto";
import { createGoogleDrive } from "../google-drive.mjs";

test("Drive client supports optional signals and aborts token wait per caller", async t => {
  const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
  const client=createGoogleDrive({client_email:"test@example.invalid",private_key:privateKey.export({type:"pkcs8",format:"pem"})});
  const original=globalThis.fetch;
  let tokenCalls=0, mediaCalls=0, tokenGate;
  globalThis.fetch=async (url,options)=>{
    if(String(url).includes("oauth2.googleapis.com")){
      tokenCalls++;
      if(tokenGate) return tokenGate;
      return Response.json({access_token:"test",expires_in:3600});
    }
    mediaCalls++;
    return new Response("ok");
  };
  t.after(()=>{globalThis.fetch=original});
  assert.equal(await (await client.drive("https://www.googleapis.com/drive/v3/files/id")).text(),"ok");
  assert.equal(mediaCalls,1);
  assert.equal(await (await client.drive("https://www.googleapis.com/drive/v3/files/id",{signal:new AbortController().signal})).text(),"ok");
  assert.equal(mediaCalls,2);
  const already = new AbortController(); already.abort();
  await assert.rejects(client.drive("https://www.googleapis.com/drive/v3/files/id",{signal:already.signal}),{name:"AbortError"});
  assert.equal(mediaCalls,2);

  const blocked=createGoogleDrive({client_email:"test@example.invalid",private_key:privateKey.export({type:"pkcs8",format:"pem"})});
  tokenGate=new Promise(resolve=>{setTimeout(()=>resolve(Response.json({access_token:"late",expires_in:3600})),150)});
  const one=new AbortController();
  const pending=blocked.drive("https://www.googleapis.com/drive/v3/files/id",{signal:one.signal});
  setTimeout(()=>one.abort(),10);
  await assert.rejects(pending,{name:"AbortError"});
  assert.equal(mediaCalls,2);
  tokenGate=undefined;
  const timed=createGoogleDrive({client_email:"test@example.invalid",private_key:privateKey.export({type:"pkcs8",format:"pem"})});
  globalThis.fetch=async (url,options)=>{
    if(String(url).includes("oauth2.googleapis.com")) return new Promise((_,reject)=>
      options.signal.addEventListener("abort",()=>reject(options.signal.reason),{once:true}));
    return Response.json({});
  };
  const oldTimeout=AbortSignal.timeout;
  AbortSignal.timeout=()=>{const c=new AbortController();setTimeout(()=>c.abort(new DOMException("Timeout","TimeoutError")),10);return c.signal};
  try { await assert.rejects(timed.drive("https://www.googleapis.com/drive/v3/files/id"),{name:"TimeoutError"}); }
  finally { AbortSignal.timeout=oldTimeout; }
});
