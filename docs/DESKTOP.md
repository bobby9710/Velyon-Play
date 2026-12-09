# Velyon Play Desktop
Tauri 2 reuses the Vite frontend. Windows x64 NSIS and Linux x64 DEB/AppImage are experimental targets. No separate login or server is required. Windows uses WebView2; Linux uses WebKitGTK 4.1. Playback codec support and CORS depend on the platform and stream.
## CI
Open Actions > Desktop installers > Run workflow on main. Download the platform installer from private Releases. No Actions artifact storage is used. Builds are unsigned; verify origin and checksums before installation.
## Local development
Install Rust stable, Node 22 and Tauri prerequisites for your OS. Run npm install, npx tauri icon public/favicon.svg, npm run desktop:dev. For packages run npm run desktop:build -- --bundles nsis (Windows) or --bundles deb,appimage (Linux).
## Acceptance
Verify install/uninstall, fullscreen, keyboard navigation, back behavior, favorites persistence, HLS/MP4 playback, offline startup and memory. Windows 10/11 and Linux Mint must be tested. Windows 7 and macOS are not supported by this initial build.
