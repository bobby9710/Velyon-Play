import { addAbortListener } from "node:events";
import { sign } from "node:crypto";

// Cancel only the wait. Other callers may still need the shared OAuth request.
async function waitForToken(promise, signal) {
  signal?.throwIfAborted();
  if (!signal) return promise;
  let listener;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      listener = addAbortListener(signal, () => reject(signal.reason));
    })]);
  } finally {
    listener?.[Symbol.dispose]();
  }
}

export const idPattern = /^[A-Za-z0-9_-]{10,150}$/;
const folderType = "application/vnd.google-apps.folder";
const shortcutType = "application/vnd.google-apps.shortcut";
export const api = "https://www.googleapis.com/drive/v3/files";
const tokenEndpoint = "https://oauth2.googleapis.com/token";
export function parseFolders(value = "") {
  return value.split(",").map(value => value.trim()).filter(Boolean).map(value => {
  if (idPattern.test(value)) return { id: value };
  const url = new URL(value);
  const id = url.pathname.match(/\/folders\/([A-Za-z0-9_-]+)\/?$/)?.[1];
  const key = url.searchParams.get("resourcekey");
  if (url.origin !== "https://drive.google.com" || !idPattern.test(id || "") ||
    (key && !idPattern.test(key))) throw new Error("Link de pasta inválido.");
  return { id, key };
});
}

const fields = "size,id,name,createdTime,mimeType,thumbnailLink,resourceKey,capabilities(canDownload),videoMediaMetadata(durationMillis,width,height),shortcutDetails(targetId,targetMimeType,targetResourceKey)";
const seasonEpisodePattern = /(?:^|[^a-z0-9])(S(\d{1,3})[ ._-]*E(\d{1,4}))(?![a-z0-9])/i;
const numberedEpisodePattern = /(?:^|[^a-z0-9])((?:EP(?:IS[ÓO]DIO)?|E)[ ._-]*(\d{1,4}))(?![a-z0-9])/i;
const seasonFolderPattern = /^(?:season|temporada|s)[ ._-]*(\d+)$/i;

function folderCategory(name) {
  switch (name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim()) {
    case "anime": case "animes": return "Anime";
    case "serie": case "series": return "Série";
    case "filme": case "filmes": case "curta": case "curtas": return "Filme";
  }
}
function readLanguageTags(label, inherited = {}) {
  const languages = { ...inherited };
  const name = label.replace(/\[((?:[ÁA]udio|Legendas?)\s+(?:JA|JPN|Japon[eê]s|PT-BR))\]/gi, (_, tag) => {
    const [type, value] = tag.trim().split(/\s+/);
    languages[/^legenda/i.test(type) ? "subtitleLanguages" : "audioLanguages"] = [
      value.toUpperCase() === "PT-BR" ? "pt-BR" : "ja",
    ];
    return "";
  }).trim();
  return { name, languages };
}

function titleOf(value) {
  return value.replace(/[._]+/g, " ").replace(/\s+/g, " ").trim();
}

export function catalogEntry(file, context) {
  const provider = file.provider || "Google Drive";
  const { name, languages } = readLanguageTags(file.name.replace(/\.[^.]+$/, ""), context.languages);
  const duration = Number(file.videoMediaMetadata?.durationMillis) / 60000;
  const marked = name.match(seasonEpisodePattern);
  const numbered = !marked && (context.category === "Anime" || context.category === "Série")
    ? name.match(numberedEpisodePattern) : null;
  const marker = marked || numbered;
  const episode = Number(marked?.[3] || numbered?.[2] || 0);
  const season = Number(marked?.[2] || context.season || 1);
  const kind = context.category || (episode ? "Série" : "Filme");
  if (episode && kind === "Série" && Number.isFinite(duration) && duration < 18) return;
  const cutoff = marker ? marker.index + marker[0].length : name.length;
  const title = titleOf(episode ? name.slice(cutoff).replace(/^[ ._-]+/, "") : name);
  const prefix = marker ? titleOf(name.slice(0, marker.index).replace(/[ ._-]+$/, "")) : "";
  const seriesTitle = context.category && context.name && !folderCategory(context.name)
    ? titleOf(context.name) : prefix || titleOf(context.name || "Série do Drive");
  return {
    id: "drive-" + file.id, title: title || (episode ? "Episódio " + episode : file.name),
    kind, genre: provider,
    ...(Date.parse(file.createdTime) > 0 && { addedAt: Date.parse(file.createdTime) }),
    ...languages,
    description: "Arquivo da sua pasta no " + provider + ".", image: "/favicon.svg",
    driveId: file.id, ...(Number.isInteger(file.videoMediaMetadata?.width)&&file.videoMediaMetadata.width>0&&Number.isInteger(file.videoMediaMetadata?.height)&&file.videoMediaMetadata.height>0?{sourceWidth:file.videoMediaMetadata.width,sourceHeight:file.videoMediaMetadata.height}:{}), durationMinutes: Number.isFinite(duration) ? duration : undefined,
    ...(episode && kind !== "Filme" && {
      seriesId: "cloud-series-" + provider + ":" + (context.seriesId || context.id) + ":" + seriesTitle, seriesTitle,
      season, episode,
    }),
  };
}


export function createGoogleDrive(credentials, { allowShortcuts = true } = {}) {
  let session;
  let tokenRequest;
  async function token() {
    if (session?.expires > Date.now() + 60000) return session.value;
    tokenRequest ??= (async () => {
      const encode = data => Buffer.from(JSON.stringify(data)).toString("base64url");
      const now = Math.floor(Date.now() / 1000);
      const body = encode({ alg: "RS256", typ: "JWT" }) + "." + encode({
        iss: credentials.client_email, aud: tokenEndpoint, iat: now, exp: now + 3600,
        scope: "https://www.googleapis.com/auth/drive.readonly",
      });
      const assertion = body + "." + sign("RSA-SHA256", Buffer.from(body), credentials.private_key).toString("base64url");
      const response = await fetch(tokenEndpoint, {
        method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error("Autenticação Google Drive falhou (HTTP " + response.status + ").");
      const data = await response.json();
      session = { value: data.access_token, expires: Date.now() + data.expires_in * 1000 };
      return session.value;
    })().finally(() => { tokenRequest = undefined; });
    return tokenRequest;
  }

  async function drive(url, { keys = [], range, signal, redirect, streaming = false } = {}) {
    const timeout = AbortSignal.timeout(25_000);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    requestSignal.throwIfAborted();
    const accessToken = await waitForToken(token(), requestSignal);
    requestSignal.throwIfAborted();
    const headers = { Authorization: "Bearer " + accessToken };
    const resources = keys.filter(item => item.key && idPattern.test(item.key)).map(item => item.id + "/" + item.key);
    if (resources.length) headers["X-Goog-Drive-Resource-Keys"] = resources.join(",");
    if (range) headers.Range = range;
    return fetch(url, { headers, redirect, signal: requestSignal });
  }

  async function scan(root, visited, files, signal) {
    const queue = [root];
    while (queue.length) {
      signal?.throwIfAborted();
      const current = queue.shift();
      if (visited.has(current.id)) continue;
      if (visited.size >= 2000 || files.size >= 5000) throw new Error("Limite do acervo atingido. Configure uma pasta menor.");
      visited.add(current.id);
      let pageToken;
      do {
        const url = new URL(api);
        url.search = new URLSearchParams({
          q: "'" + current.id + "' in parents and trashed = false", pageSize: "100",
          fields: "nextPageToken,files(" + fields + ")", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
          ...(pageToken && { pageToken }),
        });
        const response = await drive(url, { keys: [current], signal });
        if (!response.ok) {
          await response.body?.cancel();
          if (current !== root && [403, 404].includes(response.status)) break;
          throw new Error("Falha ao ler pasta no Google Drive (HTTP " + response.status + ").");
        }
        const data = await response.json();
        for (let file of data.files || []) {
          if (file.mimeType === shortcutType) {
            if (!allowShortcuts) continue;
            const target = file.shortcutDetails;
            if (!idPattern.test(target?.targetId || "")) continue;
            if (target.targetMimeType !== folderType) {
              const metadata = await drive(api + "/" + target.targetId + "?supportsAllDrives=true&fields=" + encodeURIComponent(fields),
                { keys: [{ id: target.targetId, key: target.targetResourceKey }], signal });
              if (!metadata.ok) { await metadata.body?.cancel(); continue; }
              file = await metadata.json();
            } else {
              file = { id: target.targetId, name: file.name, mimeType: folderType, resourceKey: target.targetResourceKey };
            }
          }
          if (!idPattern.test(file.id)) continue;
          if (file.mimeType === folderType) {
            const { name, languages } = readLanguageTags(file.name, current.languages);
            const seasonFolder = name.match(seasonFolderPattern);
            const category = current.category || folderCategory(name);
            queue.push({ id: file.id, key: file.resourceKey, name: seasonFolder ? current.name : name, languages,
              seriesId: seasonFolder ? current.seriesId || current.id : file.id, category,
              season: seasonFolder ? Number(seasonFolder[1]) : current.season });
          } else if (file.capabilities?.canDownload && (/^video\//.test(file.mimeType) || /\.(mkv|mp4|webm|avi|mov|m4v)$/i.test(file.name))) {
            const entry = catalogEntry(file, current);
            if (entry) files.set(file.id, { file, entry });
          }
        }
        pageToken = data.nextPageToken;
      } while (pageToken);
    }
  }
  return { drive, scan };
}
