import assert from "node:assert/strict";
import { test } from "node:test";
import { BSON, MongoServerError } from "mongodb";
import defaultHandler, { createHandler } from "../../api/catalog-shared.ts";
import { videoSource } from "../../src/sharedCatalog.ts";

test("accepts individual YouTube links and rejects playlist-only links", () => {
  for (const url of [
    "https://youtu.be/aqz-KE-bpKQ",
    "https://www.youtube.com/watch?v=aqz-KE-bpKQ&list=test",
    "https://www.youtube.com/shorts/aqz-KE-bpKQ",
  ]) assert.equal(videoSource(url).youtubeId, "aqz-KE-bpKQ");
  assert.throws(() => videoSource("https://www.youtube.com/playlist?list=test"), /episódios/);
  assert.throws(() => videoSource("http://example.com/test.mp4"), /HTTPS/);
});

test("publishes shared series, rejects invalid writes and prevents stale edits", async () => {
  const collection = new Map();
  const handler = createHandler(() => ({
    findOne: async ({ _id }) => collection.get(_id) ?? null,
    updateOne: async ({ _id, revision }, { $set }, { upsert, ignoreUndefined }) => {
      assert.equal(ignoreUndefined, true);
      const persisted = BSON.deserialize(BSON.serialize($set, { ignoreUndefined }));
      const previous = collection.get(_id);
      if (previous?.revision === revision) {
        collection.set(_id, persisted);
        return { matchedCount: 1 };
      }
      if (upsert && previous) throw new MongoServerError({ message: "Duplicate key", code: 11000 });
      if (!upsert) return { matchedCount: 0 };
      collection.set(_id, persisted);
      return { upsertedCount: 1 };
    },
  }));
  process.env.VELYON_MONGODB_URI = "mongodb://fixture";
  const key = process.env.VELYON_CATALOG_ADMIN_KEY = "fixture-admin-key-with-32-characters";
  async function request(method, body, authorization) {
    let status = 200;
    let data;
    await handler({ method, body, headers: { authorization } }, {
      setHeader() {},
      status(code) { status = code; return this; },
      json(value) { data = value; },
      end() {},
    });
    return { status, data };
  }
  const item = {
    id: "shared-one", year: 2025, kind: "Série", title: "Primeiro", genre: "Drama", description: "Teste",
    image: "https://example.org/capa.png", ...videoSource("https://youtu.be/aqz-KE-bpKQ"), license: "Teste",
    durationMinutes: 7, season: 1, episode: 1, seriesId: "shared-series-test", seriesTitle: "Série curta", kidsApproved: true,
  };
  const draft = { version: 1, revision: 0, items: [item] };
  const authorization = "Bearer " + key;
  delete process.env.VELYON_MONGODB_URI;
  assert.match((await request("GET", null, authorization)).data.error, /VELYON_MONGODB_URI/);
  process.env.VELYON_MONGODB_URI = "mongodb://fixture";
  assert.equal((await request("GET")).data.items.length, 0);
  assert.equal((await request("POST", draft)).status, 401);
  assert.equal((await request("GET", null, "Bearer wrong")).status, 401);
  assert.equal((await request("POST", { ...draft, items: [{ ...item, episode: 0 }] }, authorization)).status, 400);
  assert.equal((await request("POST", { ...draft, items: [{ ...item, kidsApproved: "true" }] }, authorization)).status, 400);
  for (const featuredIds of [[item.id, item.id], [42], "invalid", Array.from({length: 9}, (_, i) => "shared-" + i)]) {
    assert.equal((await request("POST", { ...draft, featuredIds }, authorization)).status, 400);
  }
  const saved = await request("POST", { ...draft, featuredIds: [item.id, "shared-removed"] }, authorization);
  assert.deepEqual((await request("GET")).data.featuredIds, [item.id]);
  assert.equal(saved.status, 200);
  assert.equal(saved.data.revision, 1);
  assert.equal((await request("GET")).data.items[0].year, 2025);
  assert.equal((await request("GET")).data.items[0].seriesTitle, "Série curta");
  const [storedId, stored] = collection.entries().next().value;
  assert.equal(Object.hasOwn(stored.items[0], "audioLanguages"), false);
  const legacy = BSON.deserialize(BSON.serialize({
    ...stored, items: [
      { ...saved.data.items[0], subtitleLanguages: ["pt-BR"] },
      { ...saved.data.items[0], id: "shared-film", kind: "Filme", stream: "https://example.org/filme.mp4",
        youtubeId: undefined, seriesId: undefined, seriesTitle: undefined, season: undefined, episode: undefined,
        durationMinutes: undefined, kidsApproved: undefined, audioLanguages: ["pt-BR"] },
    ],
  }, { ignoreUndefined: false }));
  assert.equal(legacy.items[0].audioLanguages, null);
  assert.equal(legacy.items[1].youtubeId, null);
  collection.set(storedId, legacy);
  const recovered = await request("GET", null, authorization);
  assert.equal(recovered.status, 200);
  assert.equal(recovered.data.revision, 1);
  assert.equal(recovered.data.items[0].audioLanguages, undefined);
  assert.deepEqual(recovered.data.items[0].subtitleLanguages, ["pt-BR"]);
  assert.equal(recovered.data.items[0].kidsApproved, true);
  assert.equal(recovered.data.items[1].kidsApproved, undefined);
  assert.equal(recovered.data.items[1].youtubeId, undefined);
  assert.equal(recovered.data.items[1].stream, "https://example.org/filme.mp4");
  assert.deepEqual(recovered.data.items[1].audioLanguages, ["pt-BR"]);
  assert.deepEqual((await request("GET")).data, recovered.data);
  assert.equal(collection.get(storedId), legacy);
  assert.equal((await request("POST", draft, authorization)).status, 409);
  const republished = await request("POST", recovered.data, authorization);
  assert.equal(republished.data.revision, 2);
  assert.deepEqual((await request("GET")).data.items, recovered.data.items);
  assert.equal(Object.hasOwn(collection.get(storedId).items[1], "youtubeId"), false);
  const revised = await request("POST", { ...draft, revision: 2, items: [] }, authorization);
  assert.equal(revised.status, 200);
  assert.deepEqual((await request("GET")).data.items, []);
  const edit = { key:"cloud-series-Google Drive:fixture:Solo", title:"Solo Leveling", genre:"Ação",
    audio:"pt-BR", subtitles:false, description:"Teste" };
  const change = { ...draft, revision:3, driveEdits:[edit] };
  assert.equal((await request("POST", { ...change, driveEdits:[{...edit, image:"http://invalid"}] }, authorization)).status, 400);
  const result = await request("POST", { ...change, driveEdits:[{ ...edit, stream:"https://example.org/video" }] }, authorization);
  assert.equal(result.status, 200);
  assert.equal(result.data.driveEdits[0].stream, undefined);
  assert.equal((await request("GET", null, authorization)).data.driveEdits[0].title, edit.title);
  const previous = process.env.VELYON_DRIVE_PUBLIC;
  try {
    process.env.VELYON_DRIVE_PUBLIC = "0";
    assert.equal((await request("GET")).data.driveEdits, undefined);
    process.env.VELYON_DRIVE_PUBLIC = "1";
    assert.equal((await request("GET")).data.driveEdits[0].title, edit.title);
  } finally {
    if (previous === undefined) delete process.env.VELYON_DRIVE_PUBLIC;
    else process.env.VELYON_DRIVE_PUBLIC = previous;
  }
});

test("explains malformed Atlas credentials without returning the URI", async t => {
  t.mock.method(console, "warn", () => {});
  const secret = "example-credential";
  const key = process.env.VELYON_CATALOG_ADMIN_KEY = "fixture-admin-key-with-32-characters";
  for (const uri of [
    "mongodb+srv://fixture:<" + secret + ">@example.invalid/",
    '"mongodb+srv://fixture:' + secret + '@example.invalid/"',
    "mongodb+srv://fixture:" + secret + "@invalid@host.invalid/",
  ]) {
    process.env.VELYON_MONGODB_URI = uri;
    let status;
    let data;
    await defaultHandler({ method: "GET", headers: { authorization: "Bearer " + key } }, {
      setHeader() {},
      status(code) { status = code; return this; },
      json(value) { data = value; },
    });
    assert.equal(status, 503);
    assert.match(data.error, /VELYON_MONGODB_URI inválida/);
    assert.doesNotMatch(JSON.stringify(data), /example-credential/);
  }
  assert.doesNotMatch(JSON.stringify(console.warn.mock.calls), /example-credential/);
});

test("accepts a catalog over 1 MiB and rejects over 3 MiB atomically", async () => {
  const key = process.env.VELYON_CATALOG_ADMIN_KEY = "fixture-admin-key-with-32-characters";
  process.env.VELYON_MONGODB_URI = "mongodb://fixture";
  let stored, writes=0;
  const handler=createHandler(()=>({findOne:async()=>stored??null,updateOne:async(_,{ $set })=>{writes++;stored=$set;return {matchedCount:1}}}));
  async function post(body){
    let status=200,data;
    await handler({method:"POST",body,headers:{authorization:"Bearer "+key}},{setHeader(){},status(code){status=code;return this},json(value){data=value}});
    return {status,data};
  }
  const item={id:"shared-large",kind:"Filme",title:"Vídeo",genre:"Animação",description:"a".repeat(1600),image:"https://example.test/a.jpg",youtubeId:"aaaaaaaaaaa",sourcePage:"https://www.youtube.com/watch?v=aaaaaaaaaaa",license:"Teste",kidsApproved:true};
  const items=Array.from({length:650},(_,i)=>({...item,id:"shared-large-"+i}));
  const draft={version:1,revision:0,items};
  assert.ok(Buffer.byteLength(JSON.stringify(draft))>1024*1024);
  assert.equal((await post(draft)).status,200);
  assert.equal(stored.items.length,650);
  const tooLarge={...draft,revision:1,items:Array.from({length:2000},(_,i)=>({...item,id:"shared-large-"+i}))};
  assert.equal((await post(tooLarge)).status,413);
  assert.equal(writes,1);
  assert.equal(stored.items.length,650);
});
