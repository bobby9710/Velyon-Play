import assert from "node:assert/strict";
import { test } from "node:test";
import { createImportHandler } from "../../api/catalog-import.ts";
import { alignImportGroups, draftFromSource, importedEntries } from "../../src/catalogImport.ts";

const urls = ["https://youtu.be/aaaaaaaaaaa", "https://youtu.be/bbbbbbbbbbb", "https://youtu.be/ccccccccccc"];

test("cleans source titles, groups episodes and skips duplicate videos", () => {
  const drafts = [
    draftFromSource(urls[0], { original: "Dorama: Café Azul S01E01 - O encontro | HD Dublado" }),
    draftFromSource(urls[1], { original: "Café Azul - Episódio 2 | 1080p" }),
    draftFromSource(urls[2], { original: "Coração do Sul | Filme completo 1080p" }),
  ];
  assert.equal(drafts[0].title, "O encontro");
  assert.equal(drafts[0].genre, "Dorama");
  assert.equal(drafts[2].title, "Coração do Sul");
  assert.equal(alignImportGroups(drafts)[1].genre, "Dorama");
  let id = 0;
  const { entries, duplicates } = importedEntries([...drafts, drafts[0]], [], "Teste", () => String(++id));
  assert.equal(entries[0].seriesId, entries[1].seriesId);
  assert.equal(entries[1].episode, 2);
  assert.equal(entries[2].seriesId, undefined);
  assert.equal(duplicates, 1);
  assert.throws(() => importedEntries([{ ...drafts[1], episode: 1 }], [entries[0]], "Teste", () => "new"), /já tem um episódio/);
});

test("only authenticated imports call providers and failed Gemini keeps source metadata", async t => {
  const key = "import-fixture-admin-key-32-characters";
  t.mock.method(console, "warn", () => {});
  process.env.VELYON_CATALOG_ADMIN_KEY = key;
  process.env.VELYON_GEMINI_API_KEY = "fixture";
  delete process.env.VELYON_YOUTUBE_API_KEY;
  t.after(() => { delete process.env.VELYON_GEMINI_API_KEY; });
  const called = [];
  const handler = createImportHandler(async (url, options) => {
    called.push(new URL(url).hostname);
    if (called.at(-1) === "generativelanguage.googleapis.com") {
      assert.equal(options.headers["x-goog-api-key"], "fixture");
      assert.doesNotMatch(options.body, /youtu\.be|youtube\.com|admin-key/);
      return new Response(null, { status: 429 });
    }
    return Response.json({ title: "Anime: Aventuras S02E03 | 720p", thumbnail_url: "https://i.ytimg.com/some.jpg" });
  });
  async function request(authorization) {
    let status = 200;
    let data;
    await handler({
      method: "POST", body: { links: [urls[0], "https://example.com/media.mp4?secret=abc", "https://example.com/landing"] },
      headers: { authorization },
    }, { setHeader() {}, status(code) { status = code; return this; }, json(value) { data = value; } });
    return { status, data };
  }
  assert.equal((await request("Bearer invalid")).status, 401);
  assert.equal(called.length, 0);
  const { data } = await request("Bearer " + key);
  assert.deepEqual(called, ["www.youtube.com", "generativelanguage.googleapis.com"]);
  assert.equal(data.drafts[0].kind, "Anime");
  assert.equal(data.drafts[0].season, 2);
  assert.equal(data.drafts[0].episode, 3);
  assert.equal(data.drafts[0].image, "https://i.ytimg.com/some.jpg");
  assert.equal(data.drafts[1].title, "media");
  assert.match(data.messages.join("\n"), /Gemini indisponível/);
  assert.match(data.messages.join("\n"), /Link 3/);
});

test("uses YouTube duration and preserves episode coordinates through successful Gemini suggestions", async t => {
  const key = "import-fixture-admin-key-32-characters";
  process.env.VELYON_CATALOG_ADMIN_KEY = key;
  process.env.VELYON_GEMINI_API_KEY = "gemini-fixture";
  process.env.VELYON_YOUTUBE_API_KEY = "youtube-fixture";
  t.after(() => {
    delete process.env.VELYON_GEMINI_API_KEY;
    delete process.env.VELYON_YOUTUBE_API_KEY;
  });
  const handler = createImportHandler(async url => new URL(url).hostname === "www.googleapis.com"
    ? Response.json({ items: [{
        id: "aaaaaaaaaaa", snippet: { title: "Minha Série S02E03 | 1080p", thumbnails: { high: { url: "https://i.ytimg.com/high.jpg" } } },
        contentDetails: { duration: "PT24M30S" }, status: { embeddable: true },
      }] })
    : Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify([
        { index: 0, kind: "Anime", title: "A chegada", season: 9, episode: 1, seriesTitle: "Minha Série", genre: "Animação" },
      ]) }] } }] }));
  let data;
  await handler({
    method: "POST", body: { links: [urls[0]] }, headers: { authorization: "Bearer " + key },
  }, { setHeader() {}, json(value) { data = value; } });
  assert.deepEqual(data.messages, []);
  const [item] = data.drafts;
  assert.equal(item.title, "A chegada");
  assert.equal(item.kind, "Anime");
  assert.equal(item.season, 2);
  assert.equal(item.episode, 3);
  assert.equal(item.durationMinutes, 24.5);
  assert.equal(item.image, "https://i.ytimg.com/high.jpg");
});
