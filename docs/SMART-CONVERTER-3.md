# Velyon Smart Converter 3.0 — preview

- No paid conversion service or separate software installation is required by the browser conversion path.
- MP4 and WebM follow the existing upload/approval flow unchanged. MKV files up to 10 GiB may be selected, with the existing 5 GiB limit for the final MP4; the existing daily and batch quotas still apply.
- Small MKV files retain the previous FFmpeg/WASM path, including support for text subtitles. Large MKV files use a dedicated worker, read-only FFprobe/WORKERFS inspection and Mediabunny packet-by-packet conversion. A 4 MiB write buffer stores the output in origin-private disk storage (OPFS). Compatible H264/AAC can be copied without re-encoding. AC3/EAC3 can be decoded with the bundled software codec and encoded to AAC; existing channel count and language must match.
- WebCodecs transcoding depends on the codecs available on the device. Multiple video tracks, unsupported or unrecognized tracks, missing storage, and incomplete conversions fail before upload. Internal subtitles on large MKV files are currently blocked instead of dropped; small MKV text subtitles use the old converter.
- Original file remains untouched. Temporary output is released after transfer or single-file reset; stale abandoned files are cleared from the dedicated OPFS directory after 48 hours. Retrying within the same screen retains the already-completed conversion and existing resumable upload ticket.
- HTTPS direct MKV links can be submitted for review or imported by admin; Android uses its existing Media3 player, desktop may use existing MPV when installed. Playback on web/TV depends on container and codecs. Direct MKV files are not accepted by the Drive upload API: the automatic converter outputs MP4 to retain compatibility. Never approve a direct link without testing it.
- Preview only: no production deployment, database migration, new credentials, or additional paid service. No real media was used in testing. Physical Android/TV/Fire Stick devices are not covered by browser automation.

## Tests

```sh
npm ci
npm run build
node --test scripts/tests/*.test.mjs
npx playwright test tests/community-batch.spec.mjs tests/community-mkv.spec.mjs tests/smart-converter-stream.spec.mjs
# Optional larger fixture (~4.7 GiB, requires sufficient local disk)
VELYON_LARGE_FIXTURE_SECONDS=900 npx playwright test tests/smart-converter-stream.spec.mjs --grep 'MKV grande'
```

The multi-GiB tests use synthetic H264 media, Chromium with a persistent isolated browser profile (OPFS quota), and FFprobe/FFmpeg only for generating and independently decoding the test fixtures. They do not upload to Drive or any network media service.

Optional boundary case: `VELYON_TEST_10GB=1 npx playwright test tests/smart-converter-stream.spec.mjs --grep 'aproximadamente 10 GB'`. This creates a real 10 GB synthetic MKV and verifies that a lossless output exceeding 5 GiB is blocked with no partial temporary output.

Local validation (2026-12-22): 2,024,481,888 → 2,024,463,475 bytes and 5,062,046,615 → 5,062,007,500 bytes converted; duration and sampled decoding at the start/end verified. A 10,124,654,543-byte file was safely rejected by the output cap. Separate dual-audio 5.1 AC3/AAC conversion preserved Portuguese/English and channel count. Web build passed; 187 unit tests passed, 2 environment-dependent tests skipped; 16 Community/storage browser scenarios passed after updating the expected source-format list.
