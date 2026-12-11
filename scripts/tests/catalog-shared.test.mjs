import assert from "node:assert/strict";
import { test } from "node:test";
import { MongoServerError } from "mongodb";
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
    updateOne: async ({ _id, revision }, { $set }, { upsert }) => {
      const previous = collection.get(_id);
      if (previous?.revision === revision) {
        collection.set(_id, $set);
        return { matchedCount: 1 };
      }
      if (upsert && previous) throw new MongoServerError({ message: "Duplicate key", code: 11000 });
      if (!upsert) return { matchedCount: 0 };
      collection.set(_id, $set);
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
  assert.equal((await request("POST", draft, authorization)).status, 409);
  const revised = await request("POST", { ...draft, revision: 1, items: [] }, authorization);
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
