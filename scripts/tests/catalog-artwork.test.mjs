import {test} from "node:test";
import assert from "node:assert/strict";
import {catalogArtworkSources} from "../../src/posterArtwork.ts";
test("failed Android covers try only same-title sources before the neutral fallback",()=>{
 assert.deepEqual(catalogArtworkSources({image:"https://image.tmdb.org/t/p/original/picture.jpg",youtubeId:"abcdefghijk"},"fallback"),[
  "https://image.tmdb.org/t/p/original/picture.jpg","https://image.tmdb.org/t/p/w500/picture.jpg",
  "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg","https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg","fallback"]);
 assert.deepEqual(catalogArtworkSources({image:"https://localhost/covers/short.jpg"},"fallback"),[
  "https://localhost/covers/short.jpg","https://velyon-play.vercel.app/covers/short.jpg","fallback"]);
 assert.deepEqual(catalogArtworkSources({image:"https://example.com/picture.jpg"},"fallback"),["https://example.com/picture.jpg","fallback"]);
});

test("manual artwork can fall back to that title's actual Drive thumbnail",()=>{
 const original="https://velyon-play.vercel.app/api/acervo?thumbnail=1&id=drive-original-file";
 assert.deepEqual(catalogArtworkSources({image:"https://example.com/poster.jpg",fallbackImage:original},"fallback"),
   ["https://example.com/poster.jpg",original,"fallback"]);
});

test("compact artwork prefers known TMDB size, retains original and leaves custom URLs intact",async()=>{
 const {adaptiveArtwork}=await import("../../src/posterArtwork.ts");
 const original="https://image.tmdb.org/t/p/original/picture.jpg",custom="https://example.com/original.jpg";
 assert.deepEqual(adaptiveArtwork([original,custom],true),["https://image.tmdb.org/t/p/w342/picture.jpg",original,custom]);
 assert.deepEqual(adaptiveArtwork([original,custom],false),[original,custom]);
});
