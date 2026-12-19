# Velyon Performance — 0.2.27 (preview)
 
## Design and boundaries
- First validated public catalogue page can populate adult Home while remaining
  pages load in order. Only standalone items appear early; series, search,
  Kids, administrative and private Drive consumers continue to wait for the
  complete revision to avoid incomplete episode queues or approval lists.
- Initial preview cached one public revision in runtime memory; see second preview below; re-fetch and compare first
  page on every load, with a 120-second reuse window and an 8 MiB serialized
  response budget. Never cache authenticated catalogue or Drive edit payloads.
  Invalidate after edits, fallback to legacy, or revision conflicts. No offline
  use of cached approval data.
- Artwork has one viewport observer (240 px prefetch margin); real thumbnail
  requests, including the native bridge, start only as artwork approaches the
  viewport. Hero and detail art retain eager loading; older TVs fall back to
  native image behavior. Native thumbnail cache bounded by 24 entries and
  12 MiB of completed blobs; active object URLs revoked on unmount.
- Memoize filtering, grouping and facets; keep existing card limits and D-pad
  navigation. The complete catalog is still assembled once for cross-catalog
  discovery/search, full episode ordering, and legacy compatibility. Full
  server-side scoped queries/windowed data are a later evolution, not claimed
  by this release.
- No data migration, schema change, production configuration or secrets; second preview adds an opt-in read query.
- Tests: mocked 10,000 fictitious entries across 50 pages, mobile 390x844,
  Smart TV 1280x720 and Fire Stick 960x540 browser/remote simulation. Block
  external network, pause pages after first response, assert Home renders,
  search the final record, check initial cards and lazy images. Record
  timings as runner diagnostics, not hardware or production benchmarks.
- Physical Android, Smart TV and Fire Stick measurements (RAM, cold start,
  D-pad, playback) remain a release gate; validate Vercel preview and CI before
  merging. Preserve legacy client 3 MiB compatibility rule.

## Second preview — comparative validation

- Public read-only category queries on migrated V2: `kind=Filme` (also
  Curtas, filtered in the client), `kind=episodic` (Série and Anime, together
  to preserve cross-kind episode queues). Exact kinds are also supported by
  the API. Mongo reads only matching entries with the existing indexes,
  original ordering, revision/visibility/category-bound cursors and size caps.
  The response advertises `scopedQueries:true`; older servers/legacy JSON
  keep the previous full-catalog path. Authenticated admin and writes reject
  scope parameters. No index/data changes are applied to production.
- Switching from an unfinished Home load cancels its client requests when the
  selected category is supported. Category listings retain only their
  complete category dataset. Search, Home, Kids, Shorts, favorites/history,
  Doramas, Music and Admin still require the complete revision for accurate
  results, personalized shelves, complete episodes or approvals. Private
  Drive access uses the complete revision. This is scoped loading, not yet
  server-side per-title search or infinite cursor scrolling in each category.
- Public cache now survives reload in the same tab, within the 120 s
  revalidation window: one sessionStorage entry, <=3 MiB serialized, quota
  failures tolerated. First live page/signature must match; no offline
  fallback or Kids/private/admin persistence. Constrained devices do not
  keep an extra runtime catalog reference after unmount.
- On constrained devices (TV/Android, low device-memory hint, data saver)
  off-screen poster components release their art while retaining stable
  focusable card shells. TMDB known sizes prefer w342 for lazy cards, with
  original and existing fallbacks; eager hero/detail untouched. Native
  thumbnail cache reduces to 8 entries/4 MiB. Other browsers use lazy
  artwork and CSS content visibility; TV focus remains available.
- Music and Kids welcome components join already lazy-loaded Shorts,
  Community, Admin, Radio and Games chunks.
- Comparison CI builds the exact production baseline
  `73d42ca6018f160417d2d7baf13c806ed2d2c749` (0.2.26) alongside this preview.
  Identical synthetic mixed-kind 10k data, cold category path and a 1,316
  item same-tab reload, 65 ms per catalog page, 2x Chromium CPU throttle,
  blocked external traffic, mobile/TV/Fire Stick viewports. Records first
  shelf, category and full search elapsed time, catalog JSON payload bytes
  and requests, cover requests, Chromium JS heap after GC, frame p95 proxy.
  Transfer improvement is asserted; timings/heap are diagnostic, not
  hardware measurements. No production requests, credentials or writes.
  Physical hardware and actual full-system RAM still require validation.
