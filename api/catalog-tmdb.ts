import { catalogAdminAuthorized } from "../scripts/catalog-admin-auth.ts";

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).end();
  const admin = process.env.VELYON_CATALOG_ADMIN_KEY;
  if (!admin || admin.length < 32 || !catalogAdminAuthorized(req.headers.authorization, admin)) {
    return res.status(401).json({ error: "Chave de administração inválida." });
  }
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) return res.status(503).json({ error: "Configure TMDB_READ_TOKEN na prévia da Vercel." });
  const { type, title, id } = req.query;
  if (type !== "movie" && type !== "tv") return res.status(400).end();
  if (id !== undefined ? typeof id !== "string" || !/^\d{1,10}$/.test(id)
    : typeof title !== "string" || !title.trim() || title.length > 250) return res.status(400).end();
  const url = new URL(id ? "/3/" + type + "/" + id : "/3/search/" + type, "https://api.themoviedb.org");
  url.searchParams.set("language", "pt-BR");
  if (id) url.searchParams.set("append_to_response", "videos");
  else {
    url.searchParams.set("query", title.trim());
    url.searchParams.set("include_adult", "false");
  }
  try {
    const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) return res.status(502).json({ error: "O TMDB não respondeu à consulta." });
    const data = await response.json();
    const summarize = (entry: any) => ({
      id: entry.id,
      title: entry.title || entry.name,
      year: (entry.release_date || entry.first_air_date || "").slice(0, 4),
    });
    if (!id) return res.json({ matches: (data.results ?? []).filter((entry: any) => !entry.adult).slice(0, 6).map(summarize) });
    if (data.adult) return res.status(404).end();
    const trailer = data.videos?.results?.find((video: any) =>
      video.official && video.site === "YouTube" && video.type === "Trailer" && /^[\w-]{11}$/.test(video.key));
    return res.json({
      ...summarize(data),
      description: data.overview,
      image: /^\/[\w.-]+$/.test(data.poster_path) ? "https://image.tmdb.org/t/p/w780" + data.poster_path : "",
      duration: type === "movie" ? data.runtime : undefined,
      trailerId: trailer?.key,
    });
  } catch {
    return res.status(502).json({ error: "Consulta ao TMDB indisponível no momento." });
  }
}
