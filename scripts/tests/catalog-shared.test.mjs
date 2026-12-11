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
    id: "shared-one", kind: "Série", title: "Primeiro", genre: "Drama", description: "Teste",
    image: "https://example.org/capa.png", ...videoSource("https://youtu.be/aqz-KE-bpKQ"), license: "Teste",
    durationMinutes: 7, season: 1, episode: 1, seriesId: "shared-series-test", seriesTitle: "Série curta",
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
  const saved = await request("POST", draft, authorization);
  assert.equal(saved.status, 200);
  assert.equal(saved.data.revision, 1);
  assert.equal((await request("GET")).data.items[0].seriesTitle, "Série curta");
  const [storedId, stored] = collection.entries().next().value;
  assert.equal(Object.hasOwn(stored.items[0], "audioLanguages"), false);
  const legacy = BSON.deserialize(BSON.serialize({
    ...stored, items: [
      { ...saved.data.items[0], subtitleLanguages: ["pt-BR"] },
      { ...saved.data.items[0], id: "shared-film", kind: "Filme", stream: "https://example.org/filme.mp4",
        youtubeId: undefined, seriesId: undefined, seriesTitle: undefined, season: undefined, episode: undefined,
        durationMinutes: undefined, audioLanguages: ["pt-BR"] },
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

test("seeds a missing production catalog once without replacing production edits", async t => {
  const originalEnv = process.env.VERCEL_ENV;
  t.after(() => {
    if (originalEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = originalEnv;
  });
  process.env.VERCEL_ENV = "production";
  process.env.VELYON_MONGODB_URI = "mongodb://fixture";
  const item = {
    id: "shared-preview", kind: "Filme", title: "Filme da prévia", genre: "Drama", description: "Sinopse",
    image: "https://example.org/capa.png", ...videoSource("https://youtu.be/aqz-KE-bpKQ"), license: "Teste",
    audioLanguages: null,
  };
  const preview = { version: 1, revision: 7, items: [item] };
  const documents = new Map([["catalog-preview", preview]]);
  let migrations = 0;
  const handler = createHandler(() => ({
    findOne: async ({ _id }) => documents.get(_id) ?? null,
    updateOne: async ({ _id }, { $setOnInsert }, options) => {
      assert.equal(_id, "catalog-production");
      assert.deepEqual(options, { upsert: true, ignoreUndefined: true });
      migrations++;
      if (!documents.has(_id)) documents.set(_id, $setOnInsert);
      return {};
    },
  }));
  async function read() {
    let data;
    await handler({ method: "GET", headers: {} }, { setHeader() {}, json(value) { data = value; } });
    return data;
  }
  const seeded = await read();
  assert.equal(seeded.revision, 1);
  assert.equal(seeded.items[0].id, item.id);
  assert.equal(seeded.items[0].audioLanguages, undefined);
  assert.equal(documents.get("catalog-preview"), preview);
  const published = { version: 1, revision: 2, items: [] };
  documents.set("catalog-production", published);
  assert.deepEqual(await read(), published);
  assert.equal(migrations, 1);
});
