import {test} from "node:test";
import assert from "node:assert/strict";
import {kidsCategoryOf,kidsItems,kidsMusicalItems,kidsMusicMix,shuffleMusicQueue,recommendKidsVideos} from "../../src/kidsCatalog.ts";
import {parseSharedCatalog} from "../../src/sharedCatalog.ts";
const make=(id,extra={})=>({id:"shared-"+id,title:id,kind:"Filme",genre:"Outros",description:"Teste",image:"https://example.test/image.jpg",sourcePage:"https://example.test",stream:"https://example.test/video.mp4",license:"Teste",kidsApproved:true,...extra});
test("Legacy catalog classifies four mutually exclusive Kids categories, with explicit override",()=>{
  for(const name of ["Bob Zoom","Bento e Totó","Palavra Cantada","Mundo Bita","Animadinhos","Bolofofos"])assert.equal(kidsCategoryOf(make(name,{kind:"Série",genre:"Animação",seriesTitle:name})),"music");
  assert.equal(kidsCategoryOf(make("Episódio",{kind:"Série",genre:"Animação",seriesTitle:"Maria Clara e JP"})),"videos");
  assert.equal(kidsCategoryOf(make("Desenho",{kind:"Série",genre:"Animação",seriesTitle:"Peppa Pig"})),"cartoons");
  assert.equal(kidsCategoryOf(make("Filme infantil",{genre:"Animação",durationMinutes:75})),"movies");
  assert.equal(kidsCategoryOf(make("Música",{genre:"Musical",kidsCategory:"videos"})),"videos");
});
test("a musical clip never turns the entire mixed playlist into music",()=>{
  const video=make("Brincando",{seriesId:"mixed",kind:"Série",genre:"Vídeos"});
  const music=make("Cantiga",{seriesId:"mixed",kind:"Série",genre:"Musical"});
  assert.deepEqual(kidsMusicalItems([video,music]),[music]);
  assert.deepEqual(kidsMusicMix([video,music]),[music]);
});
test("approved individual videos rotate without duplicate media or bypassing Kids YouTube permission",()=>{
  const clips=[make("a",{seriesId:"channel-a",youtubeId:"aaaaaaaaaaa",kidsCategory:"videos"}),make("b",{seriesId:"channel-a",youtubeId:"bbbbbbbbbbb",kidsCategory:"videos"}),make("c",{seriesId:"channel-b",youtubeId:"ccccccccccc",kidsCategory:"videos"}),make("copy",{youtubeId:"aaaaaaaaaaa",kidsCategory:"videos"}),make("music",{kidsCategory:"music"}),make("pending",{kidsApproved:false,kidsCategory:"videos"})];
  const allowed=kidsItems([],clips,new Set(),true);
  const first=recommendKidsVideos(allowed,undefined,()=>.5,1);
  assert.equal(first.length,3);
  assert.notEqual(first[0].seriesId,first[1].seriesId);
  const next=recommendKidsVideos(allowed,first[0].id,()=>.5,1);
  assert.notEqual(next[0].id,first[0].id);
  assert.deepEqual(new Set(next.map(i=>i.id)),new Set(first.map(i=>i.id)));
  assert.equal(recommendKidsVideos(kidsItems([],clips,new Set(),false)).length,0);
});
test("optional category survives validation; invalid category rejected; approval unchanged",()=>{
  const entry=make("test",{kidsApproved:false,kidsCategory:"videos"});
  assert.equal(parseSharedCatalog({version:1,revision:0,items:[entry]}).items[0].kidsCategory,"videos");
  assert.equal(parseSharedCatalog({version:1,revision:0,items:[entry]}).items[0].kidsApproved,false);
  assert.throws(()=>parseSharedCatalog({version:1,revision:0,items:[{...entry,kidsCategory:"invalid"}]}));
});
test("10,000 fictitious videos can rotate with no loss or repetition",()=>{
  const items=Array.from({length:10000},(_,i)=>make("video-"+i,{seriesId:"channel-"+(i%100),kidsCategory:"videos"}));
  const first=recommendKidsVideos(items,undefined,()=>.5,1);
  const next=recommendKidsVideos(items,first[0].id,()=>.5,1);
  assert.equal(first.length,10000);assert.equal(new Set(first.map(i=>i.id)).size,10000);
  assert.notEqual(first[0].id,next[0].id);
});

test("Kids music excludes incidental song titles and legacy musical genre from cartoon and entertainment channels",()=>{
  const allowed=["Bob Zoom","Bento e Totó","Palavra Cantada","Mundo Bita","Animadinhos","Patati Patatá","Bolofofos"].map((name,i)=>make("song-"+i,{kind:"Série",genre:"Animação",seriesTitle:name,seriesId:"music-"+i}));
  const excluded=[
    make("Masha canta uma música",{kind:"Série",genre:"Musical",seriesTitle:"Masha e o urso"}),
    make("Canções divertidas",{kind:"Série",genre:"Animação",seriesTitle:"Peppa Pig"}),
    make("Música do dia",{kind:"Série",genre:"Musical",seriesTitle:"Nick.Jr"}),
    make("Adivinhe a música",{kind:"Série",genre:"Musical",seriesTitle:"Maria Clara e J.P."}),
    make("Desafio da música",{kind:"Série",genre:"Animação",seriesTitle:"Canal desconhecido"}),
    make("Aprendendo com música",{kind:"Série",genre:"Vídeos"})
  ];
  assert.deepEqual(excluded.map(kidsCategoryOf),["cartoons","cartoons","cartoons","videos","cartoons","videos"]);
  const approvedClip=make("Canção revisada",{kind:"Série",genre:"Animação",seriesTitle:"Peppa Pig",kidsCategory:"music"});
  const approvedGenre=make("Clipe musical",{genre:"Música"});
  const pending=make("Não aprovado",{genre:"Musical",kidsApproved:false});
  const input=kidsItems([], [...allowed,...excluded,approvedClip,approvedGenre,pending],new Set(),true);
  const expected=[...allowed,approvedClip,approvedGenre];
  assert.deepEqual(kidsMusicalItems(input),expected);
  assert.deepEqual(kidsMusicMix(input),expected);
  for(const random of [()=>0,()=>.5,()=>.99]) {
    assert.deepEqual(new Set(shuffleMusicQueue(kidsMusicMix(input),random)),new Set(expected));
  }
});
