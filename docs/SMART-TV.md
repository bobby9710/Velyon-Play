# Smart TV experimental targets
Run npm install, npm run build -- --base ./, npx tauri icon public/favicon.svg, node scripts/prepare-tv.mjs.
LG: use webOS CLI ares-package tv-build/webos, then install the IPK on a registered Developer Mode TV.
Samsung: import tv-build/tizen into Tizen Studio and package/sign using a Samsung TV certificate profile. The package identifier is provisional and must match the certificate/project configuration.
Current player is shared HTML5/HLS.js; AVPlay is not integrated yet. Older engines may require transpilation/polyfills. Verify local storage, asset paths, CORS, remote focus, back, playback and resume on real devices. No store publication or signed packages yet.
