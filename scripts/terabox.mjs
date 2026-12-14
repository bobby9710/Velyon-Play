const accessToken = process.env.VELYON_TERABOX_TOKEN?.trim();
const root = process.env.VELYON_TERABOX_FOLDER?.trim();
export const teraboxEnabled = !!(accessToken && root?.startsWith("/"));
const official = url => url.protocol === "https:" && !url.username && !url.password && !url.port &&
  /^(?:[a-z0-9-]+\.)*terabox\.(?:com|app)$/.test(url.hostname);

let domain;
let expires = 0;
async function apiDomain(signal) {
  if (expires > Date.now()) return domain;
  const response = await fetch("https://www.terabox.com/oauth/tokeninfo", {
    method: "POST", body: new URLSearchParams({ access_token: accessToken }),
    signal: withTimeout(signal, 15000), redirect: "error",
  });
  if (!response.ok) throw new Error("O TeraBox recusou a autenticação.");
  const info = await response.json();
  const address = info.data?.api_domain;
  if (typeof address !== "string") throw new Error("Verifique o token do TeraBox.");
  const base = new URL(address.startsWith("https://") ? address : "https://" + address);
  if (!official(base)) throw new Error("O TeraBox retornou um domínio inválido.");
  domain = base.origin;
  expires = Date.now() + 5 * 60000;
  return domain;
}

function withTimeout(signal, ms) {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function call(operation, params, signal) {
  const url = new URL("/openapi/api/" + operation, await apiDomain(signal));
  url.search = new URLSearchParams({ ...params, access_tokens: accessToken });
  const response = await fetch(url, { signal: withTimeout(signal, 25000), redirect: "error" });
  if (!response.ok) throw new Error("O TeraBox retornou HTTP " + response.status + ".");
  // The provider can return uint64 file IDs as JSON numbers.
  const data = JSON.parse((await response.text()).replace(/("fs_id"\s*:\s*)(\d+)(?=\s*[,}])/g, '$1"$2"'));
  if (Number(data.errno) !== 0) throw new Error("O TeraBox recusou a operação.");
  return data;
}

export async function scanTerabox(files, catalogEntry, signal) {
  const path = root.replace(/\/$/, "");
  const queue = [{ path, id: path, name: path.split("/").at(-1) }];
  const seen = new Set();
  while (queue.length) {
    const folder = queue.shift();
    if (seen.has(folder.path)) continue;
    if (seen.size >= 2000 || files.size >= 5000) throw new Error("Limite do acervo do TeraBox atingido.");
    seen.add(folder.path);
    for (let page = 1; page <= 200; page++) {
      const data = await call("list", { dir: folder.path, page: String(page), num: "100", order: "name" }, signal);
      for (const value of data.list || []) {
        const id = String(value.fs_id);
        if (!/^\d{1,20}$/.test(id) || typeof value.path !== "string" ||
            !value.path.startsWith(path + "/") || typeof value.server_filename !== "string") continue;
        if (Number(value.isdir) === 1) {
          queue.push({ path: value.path, id, name: value.server_filename });
        } else if (/\.(mkv|mp4|webm|avi|mov|m4v)$/i.test(value.server_filename)) {
          const file = { id: "tb-" + id, name: value.server_filename, provider: "TeraBox", teraboxId: id };
          const entry = catalogEntry(file, folder);
          if (entry) files.set(file.id, { file, entry });
        }
      }
      if (!Number(data.has_more)) break;
      if (page === 200) throw new Error("Limite de páginas do TeraBox atingido.");
    }
  }
}

export async function openTerabox(file, range, signal) {
  const data = await call("download", { fidlist: "[" + file.teraboxId + "]", type: "dlink" }, signal);
  const address = data.dlink?.[0]?.dlink;
  if (!address) throw new Error("O TeraBox não retornou o vídeo.");
  let url = new URL(address);
  url.searchParams.set("access_tokens", accessToken);
  for (let redirect = 0; redirect < 4; redirect++) {
    if (!official(url)) throw new Error("O TeraBox retornou um endereço de mídia inválido.");
    const response = await fetch(url, { signal, headers: range ? { Range: range } : {}, redirect: "manual" });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const next = response.headers.get("location");
    await response.body?.cancel();
    if (!next) break;
    url = new URL(next, url);
  }
  throw new Error("O TeraBox não conseguiu abrir o link de mídia.");
}
