import { test } from "node:test";
import { strict as assert } from "node:assert";
import { generateKeyPairSync } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import handler from "../../api/acervo.mjs";

test("acervo protegido lista somente a pasta e respeita Range", async () => {
  const code = "local-test-code-with-more-than-32-characters";
  const {privateKey} = generateKeyPairSync("rsa", {modulusLength:2048});
  process.env.VELYON_DRIVE_ACCESS_CODE = code;
  process.env.VELYON_DRIVE_FOLDERS = "fixture-folder";
  process.env.VELYON_DRIVE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    client_email: "test@example.invalid", private_key: privateKey.export({type:"pkcs8",format:"pem"}),
  });
  const fileId = "fixture-mp4";
  const realFetch = globalThis.fetch;
  const realNow = Date.now;
  let offset = 0;
  let scans = 0;
  let failScan = false;
  let partialMode = "normal";
  let sourceSignal;
  const realSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (callback, delay, ...args) =>
    realSetTimeout(callback, delay === 10_000 || delay === 20_000 ? 150 : delay, ...args);
  Date.now = () => realNow() + offset;
  globalThis.fetch = async (target, options) => {
    const url = new URL(target);
    if (url.host === "oauth2.googleapis.com") return Response.json({access_token:"fixture",expires_in:3600});
    if (url.host === "lh3.googleusercontent.com") {
      assert.equal(options.headers.Authorization, "Bearer fixture");
      assert.equal(options.redirect, "error");
      return new Response("fixture-image",{headers:{"Content-Type":"image/jpeg"}});
    }
    assert.equal(url.host, "www.googleapis.com");
    if (url.searchParams.has("q")) {
      const q = url.searchParams.get("q");
      const folder = (id,name) => ({id,name,mimeType:"application/vnd.google-apps.folder"});
      if (q.includes("fixture-animes")) return Response.json({files:[folder("fixture-series","Tensei Akujo [Áudio JA]")]});
      if (q.includes("fixture-series")) return Response.json({files:[folder("fixture-season","Temporada 2")]});
      if (q.includes("fixture-season")) return Response.json({files:[
        {id:"fixture-episode",name:"Episódio 01 [Legenda PT-BR].mp4",mimeType:"video/mp4",capabilities:{canDownload:true},
         videoMediaMetadata:{durationMillis:"1435000"}},
        {id:"fixture-unmarked",name:"Especial [Áudio PT-BR].mp4",mimeType:"video/mp4",capabilities:{canDownload:true},
         videoMediaMetadata:{durationMillis:"600000"}},
      ]});
      assert.match(q, /fixture-folder/);
      scans++;
      if (failScan) return new Response(null, { status: 503 });
      return Response.json({files:[
        folder("fixture-animes","Animes"),
        { id:fileId, size:"10", name:"Curta.mp4", mimeType:"video/mp4", capabilities:{canDownload:true},
          videoMediaMetadata:{durationMillis:"138000"},thumbnailLink:"https://lh3.googleusercontent.com/test" },
        { id:"external-shortcut", name:"Fora da pasta", mimeType:"application/vnd.google-apps.shortcut" },
      ]});
    }
    assert.equal(url.pathname, "/drive/v3/files/" + fileId);
    if (partialMode === "open-stall" || partialMode === "body-stall") {
      sourceSignal = options.signal;
      if (partialMode === "open-stall") return new Promise((_, reject) =>
        sourceSignal.addEventListener("abort", () => reject(sourceSignal.reason), { once: true }));
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array([50]));
          sourceSignal.addEventListener("abort", () => controller.error(sourceSignal.reason), { once: true });
        },
      }), { status: 206, headers: { "Content-Range": "bytes 2-4/10", "Content-Length": "3" } });
    }
    if (!options.headers.Range || partialMode === "full") {
      return new Response("0123456789", { headers: { "Content-Length": "10" } });
    }
    if (partialMode === "unsatisfied") {
      return new Response(null, { status: 416, headers: { "Content-Range": "bytes */10" } });
    }
    if (partialMode === "wrong") {
      return new Response("345", { status: 206, headers: { "Content-Range": "bytes 3-5/10" } });
    }
    assert.equal(options.headers.Range, "bytes=2-4");
    return new Response("234",{status:206,headers:{"Content-Range":"bytes 2-4/10","Content-Length":"3"}});
  };
  const app = createServer((req,res) => {
    res.status = code => {res.statusCode=code;return res;};
    res.json = value => {res.setHeader("Content-Type","application/json");res.end(JSON.stringify(value));};
    void handler(req,res);
  });
  await new Promise(resolve => app.listen(0,"127.0.0.1",resolve));
  const url = "http://127.0.0.1:" + app.address().port + "/api/acervo";
  try {
    const status = await realFetch(url+"?status=1");
    assert.deepEqual(await status.json(),{configured:true,issues:[],publicAccess:false});
    delete process.env.VELYON_DRIVE_ACCESS_CODE;
    assert.deepEqual(await (await realFetch(url+"?status=1")).json(),{configured:false,issues:["VELYON_DRIVE_ACCESS_CODE ausente"],publicAccess:false});
    assert.equal((await realFetch(url)).status,404);
    process.env.VELYON_DRIVE_ACCESS_CODE = code;
    assert.equal((await realFetch(url)).status,401);
    const login = await realFetch(url,{method:"POST",headers:{Authorization:"Bearer "+code}});
    assert.equal(login.status,204);
    const session = login.headers.get("set-cookie");
    assert.match(session,/Secure; HttpOnly; SameSite=None/);
    const headers = {cookie:session.split(";")[0]};
    const catalogs = await Promise.all(Array.from({ length: 3 }, async () =>
      (await realFetch(url,{headers})).json()));
    const [catalog] = catalogs;
    assert.equal(scans, 1);
    assert.deepEqual(catalogs[1], catalog);
    assert.equal(catalog.items.length,3);
    const episode = catalog.items.find(item => item.driveId === "fixture-episode");
    assert.equal(episode.kind,"Anime");
    assert.equal(episode.seriesTitle,"Tensei Akujo");
    assert.equal(episode.season,2);
    assert.equal(episode.episode,1);
    assert.equal(episode.title,"Episódio 1");
    assert.deepEqual(episode.audioLanguages,["ja"]);
    assert.deepEqual(episode.subtitleLanguages,["pt-BR"]);
    const special = catalog.items.find(item => item.driveId === "fixture-unmarked");
    assert.deepEqual(special.audioLanguages,["pt-BR"]);
    assert.equal(special.subtitleLanguages,undefined);
    assert.equal(catalog.items[0].audioLanguages,undefined);
    assert.equal(catalog.items.find(item => item.driveId === "fixture-unmarked").kind,"Anime");
    assert.equal(catalog.items[0].durationMinutes,2.3);
    const image = new URL(catalog.items[0].image,url);
    assert.equal(image.origin,new URL(url).origin);
    assert.equal((await realFetch(image)).status,401);
    const thumbnail = await realFetch(image,{headers});
    assert.equal(thumbnail.headers.get("content-type"),"image/jpeg");
    const headThumb = await realFetch(image, {method:"HEAD", headers});
    assert.equal(headThumb.headers.get("content-type"), "image/jpeg");
    assert.equal(await headThumb.text(), "");
    assert.equal(await thumbnail.text(),"fixture-image");
    const remembered = await realFetch(url+"?remember=1",{method:"POST",headers:{Authorization:"Bearer "+code}});
    assert.match(remembered.headers.get("set-cookie"),/Max-Age=2592000/);
    const lock = await realFetch(url+"?lock=1",{method:"POST",headers});
    assert.match(lock.headers.get("set-cookie"),/Max-Age=0/);
    assert.equal((await realFetch(url+"?id=external-shortcut",{headers})).status,404);
    const headMedia = await realFetch(url+"?id="+fileId, {method:"HEAD", headers});
    assert.equal(headMedia.headers.get("content-type"), "video/mp4");
    assert.equal(headMedia.headers.get("content-length"), "10");
    const unknown = await realFetch(url+"?id=fixture-episode", {method:"HEAD", headers});
    assert.equal(unknown.status, 200);
    assert.equal(unknown.headers.get("content-length"), null);
    const media = await realFetch(url+"?id="+fileId,{headers:{...headers,range:"bytes=2-4"}});
    assert.equal(media.status,206);
    assert.equal(media.headers.get("content-range"),"bytes 2-4/10");
    assert.equal(await media.text(),"234");

    process.env.VELYON_DRIVE_PUBLIC = "1";
    delete process.env.VELYON_DRIVE_ACCESS_CODE;
    assert.deepEqual(await (await realFetch(url+"?status=1")).json(),{configured:true,issues:[],publicAccess:true});
    assert.equal((await realFetch(url)).status,200);
    assert.equal((await realFetch(image)).status,200);
    assert.equal((await realFetch(url+"?id="+fileId,{headers:{range:"bytes=2-4"}})).status,206);
    assert.equal((await realFetch(url+"?id=external-shortcut")).status,404);
    assert.equal((await realFetch(url,{method:"POST"})).status,405);

    const mediaUrl = url + "?id=" + fileId;
    const ranged = { headers: { range: "bytes=2-4" } };
    const full = await realFetch(mediaUrl);
    assert.equal(full.status, 200);
    assert.equal(await full.text(), "0123456789");
    assert.equal((await realFetch(mediaUrl, { method: "HEAD" })).status, 200);
    assert.equal((await realFetch(mediaUrl, { headers: { range: "bytes=5-2" } })).status, 416);
    partialMode = "wrong";
    assert.equal((await realFetch(mediaUrl, ranged)).status, 502);
    partialMode = "full";
    assert.equal((await realFetch(mediaUrl, ranged)).status, 502);
    partialMode = "unsatisfied";
    const unsatisfied = await realFetch(mediaUrl, ranged);
    assert.equal(unsatisfied.status, 416);
    assert.equal(unsatisfied.headers.get("content-range"), "bytes */10");
    partialMode = "normal";
    assert.equal(scans, 1);
    offset += 61_000;
    assert.equal(await (await realFetch(mediaUrl, ranged)).text(), "234");
    assert.equal(scans, 1, "reprodução não atualiza índice vencido");
    failScan = true;
    const stale = await (await realFetch(url + "?refresh=1")).json();
    assert.equal(stale.items.length, 3);
    assert.match(stale.warning, /Google Drive/);
    assert.equal(scans, 2);
    await (await realFetch(url + "?refresh=1")).json();
    assert.equal(scans, 2, "atualização forçada respeita intervalo mínimo");
    assert.equal(await (await realFetch(mediaUrl, ranged)).text(), "234");
    failScan = false;
    offset += 16_000;
    const fresh = await (await realFetch(url)).json();
    assert.equal(fresh.items.length, 3);
    assert.equal(fresh.warning, undefined);
    assert.equal(scans, 3);
    partialMode = "open-stall";
    assert.equal((await realFetch(mediaUrl, ranged)).status, 504);
    assert.ok(sourceSignal.aborted);
    partialMode = "body-stall";
    const stalled = await realFetch(mediaUrl, ranged);
    assert.equal(stalled.status, 206);
    await assert.rejects(stalled.arrayBuffer());
    assert.ok(sourceSignal.aborted);
    const disconnect = new AbortController();
    const abandoned = await realFetch(mediaUrl, { ...ranged, signal: disconnect.signal });
    await abandoned.body.getReader().read();
    disconnect.abort();
    for (let i = 0; !sourceSignal.aborted && i < 10; i++) {
      await new Promise(resolve => realSetTimeout(resolve, 5));
    }
    assert.ok(sourceSignal.aborted, "a desconexão cancela a origem antes do timeout");
  } finally {
    delete process.env.VELYON_DRIVE_PUBLIC;
    Date.now = realNow;
    globalThis.setTimeout = realSetTimeout;
    globalThis.fetch = realFetch;
    await new Promise(resolve => app.close(resolve));
  }
});

test("service worker mantém shell offline e limita imagens sem cachear a API", async () => {
  const source = await readFile(new URL("../../public/sw.js", import.meta.url), "utf8");
  const root = "https://velyon.test/";
  const stores = new Map([["velyon-shell-v4", new Map()]]);
  const listeners = new Map();
  let offline = false;
  const key = request => typeof request === "string" ? request : request.url ?? request.href;
  runInNewContext(source, {
    URL, Response,
    self: {
      registration: { scope: root },
      clients: { claim: async () => {} },
      addEventListener: (event, listener) => listeners.set(event, listener),
    },
    caches: {
      keys: async () => [...stores.keys()],
      delete: async name => stores.delete(name),
      open: async name => {
        if (!stores.has(name)) stores.set(name, new Map());
        const entries = stores.get(name);
        return {
          match: async request => entries.get(key(request))?.clone(),
          put: async (request, response) => entries.set(key(request), response),
          keys: async () => [...entries.keys()],
          delete: async request => entries.delete(key(request)),
        };
      },
    },
    fetch: async request => {
      if (offline) throw new Error("offline");
      const url = key(request);
      return new Response(url === root ? '<script src="/assets/app.js"></script>' : "fixture",
        { headers: { "cache-control": url.endsWith("uncached.png") ? "no-store" : "public" } });
    },
  });
  for (const name of ["install", "activate"]) {
    let done;
    listeners.get(name)({ waitUntil: promise => { done = promise; } });
    await done;
  }
  const request = (path, destination = "image", mode = "cors") => {
    let response;
    listeners.get("fetch")({
      request: { url: root + path, destination, mode, method: "GET", headers: new Headers() },
      respondWith: promise => { response = promise; },
    });
    return response;
  };
  assert.equal(stores.has("velyon-shell-v4"), false);
  assert.equal(request("api/acervo?thumbnail=1&id=fixture"), undefined);
  await request("uncached.png");
  assert.equal(stores.get("velyon-images-v5").has(root + "uncached.png"), false);
  for (let i = 0; i < 85; i++) await request("image-" + i + ".png");
  assert.equal(stores.get("velyon-images-v5").size, 80);
  offline = true;
  assert.match(await (await request("", "document", "navigate")).text(), /assets\/app.js/);
  assert.equal(await (await request("assets/app.js", "script")).text(), "fixture");
});
