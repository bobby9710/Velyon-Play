import assert from "node:assert/strict";
import {test} from "node:test";
import {detailMetadata,exactMatch,metadataHealth,resolveMetadata,searchMetadata,fanart} from "../metadata.ts";
import {identify,publishDraft,validateDraft} from "../../api/community.ts";
import {parseSharedCatalog} from "../../src/sharedCatalog.ts";
import metadataHandler from "../../api/catalog-tmdb.ts";

const withKeys=(t,values)=>{
  const old={};
  for(const [k,v] of Object.entries(values)){old[k]=process.env[k];if(v===undefined)delete process.env[k];else process.env[k]=v}
  t.after(()=>{for(const [k,v] of Object.entries(old)){if(v===undefined)delete process.env[k];else process.env[k]=v}});
};

test("TMDB preserva os dados principais e Fanart complementa a capa com ID certo",async t=>{
  withKeys(t,{TMDB_READ_TOKEN:"fixture",TVDB_API_KEY:undefined,OMDB_API_KEY:undefined,FANART_API_KEY:"fanart-fixture"});
  const calls=[];
  const result=await resolveMetadata("movie","O Filme","2024",undefined,async(input,options)=>{
    const url=new URL(input);calls.push(url.hostname);
    if(url.hostname==="api.themoviedb.org"){
      const record={id:42,title:"O Filme",release_date:"2024-03-01",overview:"Sinopse PT",genre_ids:[28],runtime:91};
      return Response.json(url.pathname.includes("/search/")?{results:[record]}:record);
    }
    assert.equal(url.hostname,"webservice.fanart.tv");
    assert.equal(url.pathname,"/v3.2/movies/42");
    assert.equal(url.searchParams.get("source"),"tmdb");
    assert.equal(options.headers["api-key"],"fanart-fixture");
    return Response.json({movieposter:[{lang:"en",url:"https://assets.fanart.tv/en.jpg",width:"2000"},{lang:"pt",url:"https://assets.fanart.tv/pt.jpg",width:"1000"}]});
  });
  assert.equal(result.image,"https://assets.fanart.tv/pt.jpg");
  assert.equal(result.description,"Sinopse PT");
  assert.equal(result.duration,91);
  assert.deepEqual(result.metadataSources,["TMDB","Fanart.tv"]);
  assert.deepEqual(calls,["api.themoviedb.org","api.themoviedb.org","webservice.fanart.tv"]);
});
test("fallback TheTVDB com login, busca em português e episódios",async t=>{
  withKeys(t,{TMDB_READ_TOKEN:"tmdb-fixture",TVDB_API_KEY:"tvdb-fixture",TVDB_PIN:"pin-fixture",OMDB_API_KEY:undefined,FANART_API_KEY:undefined});
  const fetcher=async(input,options)=>{
    const u=new URL(input);
    if(u.hostname==="api.themoviedb.org")return Response.json({results:[]});
    if(u.hostname==="api.tvmaze.com")return Response.json([]);
    if(u.pathname.endsWith("/login")){
      assert.deepEqual(JSON.parse(options.body),{apikey:"tvdb-fixture",pin:"pin-fixture"});
      return Response.json({data:{token:"server-token"}});
    }
    assert.equal(options.headers.Authorization,"Bearer server-token");
    if(u.pathname.endsWith("/search"))return Response.json({data:[{tvdb_id:"123",name:"Série Teste",year:"2022",overview:"Sinopse",image_url:"https://artworks.thetvdb.com/poster.jpg",genres:["Drama"]}]});
    if(u.pathname.endsWith("/episodes/default"))return Response.json({data:{episodes:[{seasonNumber:2,number:4,name:"Episódio certo",overview:"Sinopse do episódio"}]}});
    throw Error("Unexpected "+u.pathname);
  };
  const draft=await identify("https://example.org/video.mp4","Série.Teste.S02E04",fetcher);
  assert.equal(draft.seriesTitle,"Série Teste");assert.equal(draft.title,"Episódio certo");
  assert.equal(draft.season,2);assert.equal(draft.episode,4);
  assert.equal(draft.description,"Sinopse do episódio");
  assert.deepEqual(draft.metadataSources,["TheTVDB"]);
  const catalog=publishDraft({version:1,revision:0,items:[]},validateDraft(draft));
  assert.deepEqual(parseSharedCatalog(catalog).items[0].metadataSources,["TheTVDB"]);
});
test("TVmaze gratuito, segura contra remakes e retorna episódio correto",async t=>{
  withKeys(t,{TMDB_READ_TOKEN:undefined,TVDB_API_KEY:undefined,OMDB_API_KEY:undefined,FANART_API_KEY:undefined});
  const fetcher=async(input)=>{
    const u=new URL(input);assert.equal(u.hostname,"api.tvmaze.com");
    if(u.pathname.endsWith("episodebynumber")){assert.equal(u.searchParams.get("season"),"1");return Response.json({name:"Piloto",summary:"<p>Um começo.</p>"})}
    return Response.json([{show:{id:123,name:"Drama",premiered:"2000-01-01",genres:["Drama"],summary:"<b>Sinopse</b>",image:{original:"https://static.tvmaze.com/image.jpg"}}},{show:{id:321,name:"Drama",premiered:"2020-01-01"}}]);
  };
  assert.equal(await resolveMetadata("tv","Drama","",undefined,fetcher),undefined);
  const d=await resolveMetadata("tv","Drama","2000",{season:1,episode:1},fetcher);
  assert.equal(d.episodeTitle,"Piloto");assert.equal(d.episodeDescription,"Um começo.");
  assert.deepEqual(d.metadataSources,["TVmaze"]);assert.equal(d.image,"https://static.tvmaze.com/image.jpg");
});
test("OMDb busca por título e consulta detalhes pelo ID IMDb",async t=>{
  withKeys(t,{TMDB_READ_TOKEN:undefined,TVDB_API_KEY:undefined,OMDB_API_KEY:"omdb-fixture",FANART_API_KEY:undefined});
  const fetcher=async(input)=>{
    const u=new URL(input);assert.equal(u.hostname,"www.omdbapi.com");assert.equal(u.searchParams.get("apikey"),"omdb-fixture");
    const movie={Title:"Curta Teste",Year:"2021",imdbID:"tt1234567",Poster:"https://image.example/poster.jpg"};
    return u.searchParams.has("s")?Response.json({Search:[movie],Response:"True"}):Response.json({...movie,Plot:"Story",Runtime:"20 min",Genre:"Comedy",Response:"True"});
  };
  const matches=await searchMetadata("movie","Curta Teste",fetcher);
  assert.equal(matches[0].provider,"OMDb");
  const d=await detailMetadata("OMDb","movie","tt1234567",fetcher);
  assert.equal(d.genre,"Comédia");assert.equal(d.duration,20);
  assert.equal(d.description,"Story");assert.equal(d.image,"https://image.example/poster.jpg");
});
test("não mistura filmes homônimos nem repassa credenciais pelas respostas",async t=>{
  withKeys(t,{TMDB_READ_TOKEN:"primary-secret",TVDB_API_KEY:undefined,OMDB_API_KEY:"secondary-secret",FANART_API_KEY:undefined,VELYON_CATALOG_ADMIN_KEY:"a".repeat(40)});
  const fetcher=async(input)=>{
    const url=new URL(input);
    if(url.hostname==="api.themoviedb.org")return Response.json({results:[{id:42,title:"Mesmo nome",release_date:"2024-01-01",overview:"Sinopse certa"}]});
    if(url.hostname==="www.omdbapi.com")return Response.json({Search:[{Title:"Mesmo nome",Year:"1980",imdbID:"tt1234567",Poster:"https://wrong.example/poster.jpg"}],Response:"True"});
    if(url.hostname==="api.tvmaze.com")return Response.json([]);
    throw Error("unexpected");
  };
  const result=await resolveMetadata("movie","Mesmo nome","2024",undefined,fetcher);
  assert.equal(result.image,undefined);assert.equal(result.description,"Sinopse certa");
  const state=await metadataHealth(false,fetcher);
  assert.equal(state.length,5);
  assert.ok(!JSON.stringify(state).includes("primary-secret"));
  assert.equal(state.find(s=>s.provider==="TVmaze").state,"configured");
  assert.equal(state.find(s=>s.provider==="TheTVDB").state,"missing");
  async function call(authorization){
    const res={code:200,setHeader(){},status(code){this.code=code;return this},json(value){this.value=value},end(){}};
    await metadataHandler({method:"GET",query:{status:"1"},headers:{authorization}},res);return res;
  }
  assert.equal((await call("Bearer wrong")).code,401);
  assert.equal((await call("Bearer "+"a".repeat(40))).value.providers.length,5);
});
test("verificação real distingue chave inválida, limite e serviço online",async t=>{
  withKeys(t,{TMDB_READ_TOKEN:"fixture",TVDB_API_KEY:undefined,OMDB_API_KEY:"fixture",FANART_API_KEY:"fixture"});
  const states=await metadataHealth(true,async input=>{
    const host=new URL(input).hostname;
    if(host==="api.themoviedb.org")return new Response("",{status:401});
    if(host==="www.omdbapi.com")return Response.json({Response:"False",Error:"Request limit reached!"});
    if(host==="api.tvmaze.com")return Response.json([]);
    return Response.json({name:"Fight Club",movieposter:[]});
  });
  assert.deepEqual(states.map(s=>s.state),["error","missing","online","error","online"]);
  assert.match(states[0].message,/Chave/);assert.match(states[3].message,/Limite/);
});
