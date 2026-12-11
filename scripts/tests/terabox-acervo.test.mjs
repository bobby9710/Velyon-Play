import { test } from "node:test";
import { strict as assert } from "node:assert";
import { createServer } from "node:http";

test("lists only the authorized TeraBox folder and streams a byte range without exposing the token", async () => {
  const token = "fixture-terabox-token";
  process.env.VELYON_TERABOX_TOKEN = token;
  process.env.VELYON_TERABOX_FOLDER = "/Velyon piloto";
  process.env.VELYON_DRIVE_ACCESS_CODE = "fixture-acervo-code-more-than-32-characters";
  const { default: handler } = await import("../../api/acervo.mjs");
  const originalFetch = globalThis.fetch;
  const fileId = "18446744073709551614";
  let redirected = 0;
  globalThis.fetch = async (target, options) => {
    const url = new URL(target);
    assert.ok(url.hostname.endsWith(".terabox.com"));
    if (url.pathname === "/oauth/tokeninfo") {
      assert.equal(options.body.get("access_token"), token);
      return Response.json({ data: { api_domain: "api.terabox.com" } });
    }
    if (url.pathname === "/openapi/api/list") {
      assert.equal(url.searchParams.get("access_tokens"), token);
      assert.equal(url.searchParams.get("dir"), "/Velyon piloto");
      return new Response(`{"errno":0,"has_more":0,"list":[
        {"fs_id":${fileId},"server_filename":"Piloto.mp4","path":"/Velyon piloto/Piloto.mp4","isdir":0},
        {"fs_id":2,"server_filename":"Outro.mp4","path":"/Outra pasta/Outro.mp4","isdir":0},
        {"fs_id":3,"server_filename":"Piloto.mkv","path":"/Velyon piloto/Piloto.mkv","isdir":0}
      ]}`, { headers: { "Content-Type": "application/json" } });
    }
    if (url.pathname === "/openapi/api/download") {
      assert.equal(url.searchParams.get("fidlist"), "[" + fileId + "]");
      return Response.json({ errno: 0, dlink: [{ dlink: "https://media.terabox.com/fixture" }] });
    }
    assert.equal(options.headers.Range, "bytes=2-4");
    if (url.pathname === "/fixture") {
      assert.equal(url.searchParams.get("access_tokens"), token);
      redirected++;
      return new Response(null, { status: 302, headers: { Location: "https://cdn.terabox.com/video" } });
    }
    assert.equal(url.pathname, "/video");
    return new Response("234", { status: 206, headers: { "Content-Type": "video/mp4", "Content-Range": "bytes 2-4/10", "Content-Length": "3" } });
  };
  const app = createServer((req, res) => {
    res.status = code => { res.statusCode = code; return res; };
    res.json = value => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(value)); };
    void handler(req, res);
  });
  await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
  const endpoint = "http://127.0.0.1:" + app.address().port + "/api/acervo";
  try {
    assert.deepEqual(await (await originalFetch(endpoint + "?status=1")).json(),
      { configured: true, issues: [], publicAccess: false });
    assert.equal((await originalFetch(endpoint)).status, 401);
    const auth = await originalFetch(endpoint, {
      method: "POST", headers: { Authorization: "Bearer " + process.env.VELYON_DRIVE_ACCESS_CODE },
    });
    const headers = { cookie: auth.headers.get("set-cookie").split(";")[0] };
    const catalog = await (await originalFetch(endpoint, { headers })).json();
    assert.deepEqual(catalog.items.map(item => ({ title: item.title, genre: item.genre, id: item.driveId })),
      [{ title: "Piloto", genre: "TeraBox", id: "tb-" + fileId }]);
    assert.ok(!JSON.stringify(catalog).includes(token));
    assert.equal((await originalFetch(endpoint + "?id=tb-2", { headers })).status, 404);
    const range = await originalFetch(endpoint + "?id=tb-" + fileId, { headers: { ...headers, Range: "bytes=2-4" } });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get("content-range"), "bytes 2-4/10");
    assert.equal(await range.text(), "234");
    assert.equal(redirected, 1);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise(resolve => app.close(resolve));
  }
});
