import assert from "node:assert/strict";
import { test } from "node:test";
import { createImportHandler } from "../../api/catalog-import.ts";
import { alignImportGroups, draftFromSource, importedEntries, inferPlaylistEpisodes } from "../../src/catalogImport.ts";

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

test("imports a pasted YouTube playlist in pages and disables videos omitted by YouTube", async t => {
  const key = "import-fixture-admin-key-32-characters";
  const playlist = "https://youtube.com/playlist?list=PLiVZwN5r4GLFAO_W_e2CEQ9Y54TVIyLTk\\&si=3UUVMAVNOcn0LCZE";
  process.env.VELYON_CATALOG_ADMIN_KEY = key;
  delete process.env.VELYON_GEMINI_API_KEY;
  t.after(() => { delete process.env.VELYON_YOUTUBE_API_KEY; });
  const handler = createImportHandler(async input => {
    const url = new URL(input);
    if (url.pathname.endsWith("/playlists")) return Response.json({ items: [{ snippet: { title: "Resgate" } }] });
    if (url.pathname.endsWith("/playlistItems")) {
      assert.equal(url.searchParams.get("playlistId"), "PLiVZwN5r4GLFAO_W_e2CEQ9Y54TVIyLTk");
      assert.equal(url.searchParams.get("maxResults"), "20");
      return url.searchParams.get("pageToken") === "CAoQAA" ? Response.json({
        items: [{ contentDetails: { videoId: "ccccccccccc" }, snippet: { position: 20 } }],
      }) : Response.json({
        items: ["aaaaaaaaaaa", "bbbbbbbbbbb"].map((videoId, position) => ({contentDetails: { videoId }, snippet: { position }})), nextPageToken: "CAoQAA",
      });
    }
    if (url.pathname.endsWith("/oembed")) return new Response(null, { status: 404 });
    assert.ok(url.pathname.endsWith("/videos"));
    return Response.json({
      items: url.searchParams.get("id").split(",").filter(id => id !== "bbbbbbbbbbb").map(id => ({
        id, snippet: { title: id === "aaaaaaaaaaa" ? "⚡ RESGATE ⚡ Retorna para Se Redimir" : "⚡ RESGATE ⚡ Dentro da Caixa do Ódio",
          description: "Sinopse: Ana investiga a fuga.\nA pista leva ao porto.\nInscreva-se no canal: https://example.test/inscreva\nInstagram: @exemplo" },
        status: { embeddable: true },
      })),
    });
  });
  async function request(playlistPage) {
    let status = 200;
    let data;
    await handler({
      method: "POST", body: { links: [playlist], playlistPage }, headers: { authorization: "Bearer " + key },
    }, { setHeader() {}, status(code) { status = code; return this; }, json(value) { data = value; } });
    return { status, data };
  }
  delete process.env.VELYON_YOUTUBE_API_KEY;
  const missing = await request();
  assert.equal(missing.status, 503);
  assert.match(missing.data.error, /VELYON_YOUTUBE_API_KEY/);
  process.env.VELYON_YOUTUBE_API_KEY = "fixture";
  const first = (await request()).data;
  assert.equal(first.nextPlaylistPage, "CAoQAA");
  assert.equal(first.drafts[0].description, "Ana investiga a fuga.\n\nA pista leva ao porto.");
  assert.equal(first.drafts[0].kind, "Série");
  assert.equal(first.drafts[0].episode, 1);
  assert.equal(first.drafts[1].blocked, true);
  const second = (await request(first.nextPlaylistPage)).data;
  assert.equal(second.nextPlaylistPage, undefined);
  assert.match(second.drafts[0].url, /ccccccccccc$/);
  assert.equal(second.drafts[0].episode, 21);
  assert.equal(second.drafts[0].playlistPosition, 20);
  assert.equal(second.drafts[0].seriesTitle, first.drafts[0].seriesTitle);
});

test("infers a recurring series without numbering and preserves separately identified episodes", () => {
  const drafts = [
    draftFromSource(urls[0], { original: "⚡ RESGATE ⚡ Retorna para Se Redimir" }),
    draftFromSource(urls[1], { original: "⚡ RESGATE ⚡ Dentro da Caixa do Ódio 🔥 Filmes Completos Dublados" }),
    draftFromSource(urls[2], { original: "Outro Filme | 1080p" }),
    draftFromSource("https://youtu.be/ddddddddddd", { original: "Resgate S02E09" }),
  ];
  const positions = new Map(drafts.map((draft, position) => [draft.url, position + 2]));
  const inferred = inferPlaylistEpisodes(drafts, positions);
  assert.deepEqual(inferred.map(draft => draft.kind), ["Série", "Série", "Filme", "Série"]);
  assert.deepEqual(inferred.map(draft => draft.episode), [3, 4, 0, 9]);
  assert.equal(inferred[1].title, "Dentro da Caixa do Ódio");
  assert.equal(inferred[3].season, 2);
  const mixed = drafts.slice(0, 2).map(draft => ({ ...draft, original: "Filme Completo: " + draft.title, title: "" }));
  assert.deepEqual(inferPlaylistEpisodes(mixed, positions).map(draft => draft.kind), ["Filme", "Filme"]);
});

test("recovers confirmed playlist videos and reports unavailable positions without renumbering", async t => {
  const key = "import-fixture-admin-key-32-characters";
  t.mock.method(console, "warn", () => {});
  process.env.VELYON_CATALOG_ADMIN_KEY = key;
  process.env.VELYON_YOUTUBE_API_KEY = "fixture";
  t.after(() => { delete process.env.VELYON_YOUTUBE_API_KEY; });
  const lookup = [];
  const handler = createImportHandler(async input => {
    const url = new URL(input);
    if (url.pathname.endsWith("/playlists")) return Response.json({ items: [{ snippet: { title: "Resgate | Série de Ação" } }] });
    if (url.pathname.endsWith("/playlistItems")) return Response.json({ items: [
      { contentDetails: { videoId: "aaaaaaaaaaa" }, snippet: { position: 8 } },
      { contentDetails: { videoId: "bbbbbbbbbbb" }, snippet: { position: 9, title: "Resgate: Ep. 10" } },
      { contentDetails: { videoId: "ccccccccccc" }, snippet: { position: 11 } },
    ] });
    if (url.pathname.endsWith("/videos")) return Response.json({ items: [
      { id: "ccccccccccc", snippet: { title: "Resgate: Piloto" }, status: { embeddable: false } },
    ] });
    const id = new URL(url.searchParams.get("url")).searchParams.get("v");
    lookup.push(id);
    return id === "aaaaaaaaaaa"
      ? Response.json({ title: "🔥 RESGATE 🔥 Uma Fuga Difícil" })
      : new Response(null, { status: 404 });
  });
  let data;
  await handler({
    method: "POST", body: { links: ["https://youtube.com/playlist?list=PLiVZwN5r4GLFAO_W_e2CEQ9Y54TVIyLTk"] },
    headers: { authorization: "Bearer " + key },
  }, { setHeader() {}, json(value) { data = value; } });
  assert.deepEqual(lookup.sort(), ["aaaaaaaaaaa", "bbbbbbbbbbb"]);
  assert.equal(data.drafts[0].kind, "Série");
  assert.equal(data.drafts[0].episode, 9);
  assert.equal(data.drafts[1].blocked, true);
  assert.match(data.drafts[1].notice, /Posição 10/);
  assert.equal(data.drafts[2].blocked, true);
  assert.match(data.drafts[2].notice, /Posição 12.*não permite incorporação/);
  assert.match(data.messages.join("\n"), /pulou posições na playlist: 11/);
});

test("leaves promotional descriptions blank and removes calls to action after plot text", async () => {
  const { cleanSynopsis } = await import("../../src/catalogSynopsis.ts");
  assert.equal(cleanSynopsis("🔔 Inscreva-se: https://example.com\nInstagram: @canal\n#Serie #HD\nwww.example.org"), "");
  assert.equal(cleanSynopsis("Uma detetive procura seu irmão. Inscreva-se no canal https://example.com"), "Uma detetive procura seu irmão.");
  assert.equal(cleanSynopsis("Sinopse não disponível."), "Sinopse não disponível.");
});

test("reclassifies Resgate movies with a trailing series tag using the existing series ID", () => {
  const raw = [
    "Alto Risco: Sua Única Saída ⚡ RESGATE ⚡ Filmes Completos Dublados",
    "Cirurgia Ilegal | Obrigada a Cooperar com a Máfia ⚡ RESGATE ⚡ Filmes Completos Dublados",
    "Só um Assassino em Série Pode Capturar seu Imitador ⚡ RESGATE ⚡ Filmes Completos Dublados",
  ];
  const drafts = raw.map((original, index) => draftFromSource(urls[index], { original }));
  const positions = new Map(drafts.map((draft, index) => [draft.url, index + 8]));
  const inferred = inferPlaylistEpisodes(drafts, positions, "Resgate | Série de Ação | Filmes Completos Dublados");
  assert.deepEqual(inferred.map(item => item.episode), [9, 10, 11]);
  assert.equal(inferred[1].title, "Cirurgia Ilegal");
  const films = inferred.map((draft, index) => ({
    id: "shared-film-" + index, title: draft.title, kind: "Filme", genre: "Ação", description: "Sinopse revisada",
    license: "Licença já informada", image: draft.image, sourcePage: draft.url, youtubeId: new URL(urls[index]).pathname.slice(1),
  }));
  const existing = [{
    ...films[0], id: "shared-one", kind: "Série", youtubeId: "zzzzzzzzzzz",
    seriesId: "shared-series-resgate", seriesTitle: "Resgate", season: 1, episode: 1,
  }, ...films];
  const { entries, updates, duplicates } = importedEntries([...inferred, inferred[1]], existing, "", () => "new");
  assert.equal(entries.length, 0);
  assert.equal(duplicates, 1);
  assert.deepEqual(updates.map(item => item.id), films.map(item => item.id));
  assert.deepEqual(updates.map(item => item.episode), [9, 10, 11]);
  assert.ok(updates.every(item => item.kind === "Série" && item.seriesId === "shared-series-resgate"));
  assert.equal(updates[1].description, films[1].description);
  assert.equal(updates[1].license, films[1].license);
  assert.throws(() => importedEntries(inferred, [...existing, { ...existing[0], episode: 9 }], "", () => "new"), /já tem um episódio/);
});

test("channel import uses official upload playlist and requires admin review",async t=>{
  const key="import-fixture-admin-key-32-characters";
  process.env.VELYON_CATALOG_ADMIN_KEY=key;process.env.VELYON_YOUTUBE_API_KEY="fixture";delete process.env.VELYON_GEMINI_API_KEY;
  t.after(()=>delete process.env.VELYON_YOUTUBE_API_KEY);
  const channel="UC"+"a".repeat(22),uploads="UU"+"a".repeat(22);
  const called=[];
  const handler=createImportHandler(async input=>{
    const url=new URL(input);called.push(url.pathname);
    assert.equal(url.hostname,"www.googleapis.com");
    if(url.pathname.endsWith("/channels")){
      assert.equal(url.searchParams.get("forHandle"),"@infantil");
      return Response.json({items:[{id:channel,snippet:{title:"Canal educativo"},contentDetails:{relatedPlaylists:{uploads}}}]});
    }
    if(url.pathname.endsWith("/playlists"))return Response.json({items:[{snippet:{title:"Uploads"}}]});
    if(url.pathname.endsWith("/playlistItems")){
      assert.equal(url.searchParams.get("playlistId"),uploads);
      assert.equal(url.searchParams.get("maxResults"),"5");
      return Response.json({items:[{contentDetails:{videoId:"aaaaaaaaaaa"},snippet:{position:0}},{contentDetails:{videoId:"bbbbbbbbbbb"},snippet:{position:1}}],nextPageToken:"NEXT"});
    }
    if(url.pathname.endsWith("/videos"))return Response.json({items:[{id:"aaaaaaaaaaa",snippet:{title:"Aprenda as cores"},contentDetails:{duration:"PT4M"},status:{embeddable:true}},{id:"bbbbbbbbbbb",snippet:{title:"Vídeo indisponível"},status:{embeddable:false}}]});
    throw Error("Unexpected provider");
  });
  async function request(authorization,link="https://www.youtube.com/@infantil/videos",pageSize=5){
    let status=200,data;await handler({method:"POST",body:{links:[link],...(link.includes("youtube.com")&&{pageSize})},headers:{authorization}},{setHeader(){},status(n){status=n;return this},json(x){data=x}});
    return {status,data};
  }
  assert.equal((await request("Bearer wrong")).status,401);
  assert.equal(called.length,0);
  assert.equal((await request("Bearer "+key,undefined,500)).status,400);
  assert.equal(called.length,0);
  const {data}=await request("Bearer "+key);
  assert.equal(data.nextPlaylistPage,"NEXT");
  assert.equal(data.drafts[0].title,"Aprenda as cores");
  assert.equal(data.drafts[0].kind,"Filme");
  assert.equal(data.drafts[1].blocked,true);
  assert.match(data.messages.join(" "),/Canal educativo/);
  const before=called.length;
  const invalid=await request("Bearer "+key,"https://evil.example/@infantil");
  assert.equal(invalid.data.drafts.length,0);
  assert.equal(called.length,before);
});
