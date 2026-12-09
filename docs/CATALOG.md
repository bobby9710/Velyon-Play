# Remote catalog
The public/catalog.json manifest is served by Vercel. Set VITE_CATALOG_URL to the deployed HTTPS catalog.json URL before building Android, desktop and TV packages. No secret is needed. Web uses same-origin by default. The remote host must allow CORS for packaged apps.
Schema: {"version":1,"items":[...]}.
Each entry requires id, title, kind (Filme, Série, Anime, Canal), genre, description, HTTPS image and stream, license and HTTPS sourcePage. Optional sources, audioLanguages, subtitleLanguages, seriesId, season, episode. Use stable episode IDs and pt-BR only for verified tracks. Only add authorized streams. Never represent demo videos as live channels.
Remote entries merge with bundled items by ID; removal of bundled entries requires a new build. Cached metadata does not make video playback available offline.
Before release validate manifest, CORS, actual playback, source permissions and language tracks. Initial remote manifest is empty.

## Development checks
Run npm install, npm run dev (uses branch-local catalog), node scripts/validate-catalog.mjs, node scripts/check-sources.mjs and npm run build. HTTP checks are diagnostic only; test playback separately. Keep production main unchanged until a consolidated release is verified.
