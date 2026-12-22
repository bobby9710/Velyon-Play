import type {Item} from "./catalog.ts";
export type SelectedStation = {id:string; handle:string; title:string; genre:string; kids?:true; region?:"RS"; audioLanguage?:"pt-BR"; allowJapanesePortugueseCaptions?:true};
const stations: [string,string,string,string,("kids"|"RS")?][] = [
 ["discovery","@DiscoveryBR","Discovery Brasil","Documentários"],
 ["sbt","@sbt","SBT","Variedades"],
 ["tv-brasil-int","@tvbrasilinternacional","TV Brasil Internacional","Variedades"],
 ["jovem-pan","@jovempannews","Jovem Pan News","Notícias"],
 ["caze","@CazeTV","CazéTV","Esportes"],
 ["cnn","@CNNbrasil","CNN Brasil","Notícias"],
 ["gol","@canalgolbrasil","Canal Gol Brasil","Esportes"],
 ["gaucha","@gaucha","Gaúcha","Notícias","RS"],
 ["aparecida","@tvaparecida","TV Aparecida","Religioso"],
 ["sbt-news","@SBTNews","SBT News","Notícias"],
 ["sporty","@SportyNetBrasil","SportyNet Brasil","Esportes"],
 // Official public channels, not the linear subscription feeds.
 ["goat","@canalgoatbr","Canal GOAT","Esportes"],
 ["ge-tv","@getv","ge tv","Esportes"],
 ["espn-public","@espnbrasil","ESPN Brasil — lives públicas","Esportes"],
 ["tnt-sports-public","@TNTSportsBR","TNT Sports Brasil — lives públicas","Esportes"],
 ["nsports-public","UCf9WJPpsh5BHDY-OeISgIqA","N Sports — lives públicas","Esportes"],
 ["bluey","@blueyportuguesbrasil-canal","Bluey em Português","Desenhos","kids"],
 ["miraculous","@Miraculous_Ladybug_Brasil","Miraculous Brasil","Desenhos","kids"],
 ["nature","@NatureTimeBrasil","Nature Time Brasil","Documentários"],
 ["folha","@FolhaPoliticaOficial","Folha Política","Notícias"],
 ["zigalu","@ZigaluZigalu","Zigalu","Variedades"],
 ["gptv","@GPTV","GPTV","Variedades"],
 ["pica-pau","@PicaPau","Pica-Pau","Desenhos","kids"],
 ["cartoon","@BRCartoonNetworkvideos","Cartoon Network Brasil","Desenhos"],
 ["nick","UCMryAHWeLf3TxDyDxSWs4AQ","Nickelodeon em Português","Desenhos"],
 ["rick-morty","@RickandMortyBrasil","Rick and Morty Brasil","Animação adulta"],
 ["espias","@TresEspiasDemaisPortugues","Três Espiãs Demais","Desenhos","kids"],
 ["supertoons","@supertoonstv-BR","Super Toons TV","Desenhos","kids"],
 ["wildbrain","@WildBrainJardimzoológico","WildBrain Jardim Zoológico","Desenhos","kids"],
 ["chicky","@OndeEstaChicky","Onde Está Chicky?","Desenhos","kids"],
 ["leo","@LeothetruckinPortuguese","Leo, o Caminhão","Desenhos","kids"],
 ["bebefinn","@Bebefinn_Portuguese","Bebefinn Português","Desenhos","kids"],
 ["nick-jr","@nickjrportugues","Nick Jr. Português","Desenhos","kids"],
 ["cancoes","@Cancoesparacriancas","Canções para Crianças","Música","kids"],
 ["canal-uc","UCb08zJgXapidkizIaEN5EfQ","Canal selecionado","Variedades"],
 ["peppa","@PeppaPigPortuguesOficial","Peppa Pig Português","Desenhos","kids"],
 ["giramille","@Giramille","Giramille","Desenhos","kids"],
 ["adrenalina","@AdrenalinaPuraTVBR","Adrenalina Pura TV","Filmes"],
 // SOFA DGTL's public linear channels in Portuguese. Resolve each current live, never a recorded video.
 ["filmelier-paixao","UC8Rp9cdiYFjG-l8aRRBNoew","Filmelier TV Paixão","Filmes"],
 ["filmelier-esperanca","UCMvVBK7AzvgnKaL_6xQISyw","Filmelier TV Esperança","Filmes"],
 ["filmelier-vida-real","UClV6H-y8_Pn-hJpQK1Mg3zQ","Filmelier TV Vida Real","Filmes;Documentários"],
 ["noverama","UCTszm6wt7uLhkiPmvThkbAA","Noverama TV","Séries"],
 ["pokemon-tv-br","UC8wrbl5viYtQmRUgdFdf4ew","Pokémon TV — PT-BR","Animes"],
];
export const selectedStations:readonly SelectedStation[]=stations.map(([id,handle,title,genre,flag])=>({id,handle,title,genre,...(flag==="kids"?{kids:true as const}:flag==="RS"?{region:"RS" as const}:{}),...(id==="pokemon-tv-br"?{audioLanguage:"pt-BR" as const,allowJapanesePortugueseCaptions:true as const}:{})}));
export const selectedStation=(id:unknown)=>selectedStations.find(s=>s.id===id);
export function selectedLiveItems(kids=false):Item[]{
 return selectedStations.filter(s=>!kids||s.kids).map(s=>({id:"yt-live-"+s.id,selectedLiveId:s.id,title:s.title,kind:"Canal",genre:s.genre,description:"Busca de transmissão pública ativa no YouTube.",image:"",sourcePage:"https://www.youtube.com/"+(s.handle.startsWith("@")?encodeURI(s.handle):"channel/"+s.handle)}));
}
export type LiveResult={state:"live"|"offline"|"unavailable"|"limited";title?:string;channelTitle?:string;image?:string;logo?:string;videoId?:string;subtitleLanguage?:"pt"|"pt-BR"|"pt-PT";message?:string};

// Fixed broadcaster-published HLS sources only. Never extract YouTube media URLs.
const directSelectedSources: Readonly<Record<string,{stream:string;sourcePage:string}>> = {
 "tv-brasil-int": {stream:"https://tvbrasilinternacional-stream.ebc.com.br/index.m3u8",sourcePage:"https://tvbrasilinternacional.ebc.com.br/"},
};
export function directSelectedItem(item:Item,kids=false):Item|undefined {
 if(kids||item.kind!=="Canal"||!selectedStation(item.selectedLiveId))return undefined;
 const direct=directSelectedSources[item.selectedLiveId!];
 if(!direct)return undefined;
 return {...item,stream:direct.stream,sources:[],sourcePage:direct.sourcePage};
}
