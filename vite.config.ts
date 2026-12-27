import {defineConfig} from "vite";
// Smart Converter's worker lazy-loads only the codecs needed by each file.
export default defineConfig({worker:{format:"es"}});
