# Velyon Performance — 0.2.27 (preview)
 
## Design and boundaries
- First validated public catalogue page can populate adult Home while remaining
  pages load in order. Only standalone items appear early; series, search,
  Kids, administrative and private Drive consumers continue to wait for the
  complete revision to avoid incomplete episode queues or approval lists.
- Cache one public revision in runtime memory only; re-fetch and compare first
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
- No data migration, API/schema change, production configuration or secrets.
- Tests: mocked 10,000 fictitious entries across 50 pages, mobile 390x844,
  Smart TV 1280x720 and Fire Stick 960x540 browser/remote simulation. Block
  external network, pause pages after first response, assert Home renders,
  search the final record, check initial cards and lazy images. Record
  timings as runner diagnostics, not hardware or production benchmarks.
- Physical Android, Smart TV and Fire Stick measurements (RAM, cold start,
  D-pad, playback) remain a release gate; validate Vercel preview and CI before
  merging. Preserve legacy client 3 MiB compatibility rule.
