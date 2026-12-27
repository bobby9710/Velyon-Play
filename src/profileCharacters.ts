import portraits from "./profilePortraits.json" with { type: "json" };

export const characterCategories = ["Filmes", "Séries", "Doramas", "Desenhos", "Animes"] as const;
export type CharacterCategory = (typeof characterCategories)[number];

type Character = {
  id: string;
  name: string;
  title: string;
  category: CharacterCategory;
  kids?: true;
  portrait?: string;
  source?: string;
  keywords?: string;
  legacy?: true;
  position?: string;
};

const legacyCharacters: Character[] = [
  { id: "hermione", name: "Hermione Granger", title: "Harry Potter", category: "Filmes", portrait: "https://media.harrypotterfanzone.com/hermione-granger-order-of-the-phoenix-portrait-7.jpg", position: "50% 27%" },
  { id: "jack-sparrow", name: "Jack Sparrow", title: "Piratas do Caribe", category: "Filmes", portrait: "https://images8.alphacoders.com/677/677866.jpg" },
  { id: "shrek", name: "Shrek", title: "Shrek", category: "Filmes", kids: true, portrait: "https://ygo-assets-entities-us.yougov.net/270f9141-aaca-11ec-b457-5716c866170a.jpg?zch=1000&zcl=0&zct=343&zcw=1000" },
  { id: "eleven", name: "Eleven", title: "Stranger Things", category: "Séries", portrait: "https://dnm.nflximg.net/api/v6/BvVbc2Wxr2w6QuoANoSpJKEIWjQ/AAAAQc4LLTQCHzhcgBCm7HsiOQLps8e6U7NIzZZuFlO_q6pUIq01eYkd8C-OHHMOnr8d8lN2iOZJuvc1ZAxpe79cwUt-p0jiexumqwllTI9pCSX5N4Bxj4bTaHezZ-ltwhp2tt_m4me-oupYXbvoTVTpQE466Bo.jpg?r=58e" },
  { id: "wandinha", name: "Wandinha Addams", title: "Wandinha", category: "Séries", portrait: "https://hips.hearstapps.com/hmg-prod/images/wednesday-jenna-ortega-1660718014.jpg?crop=0.668xw%3A1.00xh%3B0.167xw%2C0&resize=1200%3A%2A" },
  { id: "yoon-se-ri", name: "Yoon Se-ri", title: "Pousando no Amor", category: "Doramas", portrait: "https://media.vogue.co.jp/photos/5ed9f831a783a304e516c2b3/16%3A9/w_1279%2Ch_719%2Cc_limit/CLOY_Unit_08.jpg", position: "53% 35%" },
  { id: "hong-du-sik", name: "Hong Du-sik", title: "Hometown Cha-Cha-Cha", category: "Doramas", portrait: "https://cdn.grid.id/crop/0x0%3A0x0/filters%3Aformat%28webp%29%3Aquality%28100%29/photo/2021/09/30/photo1357627jpg-20210930023910.jpg", position: "50% 30%" },
  { id: "pica-pau", name: "Pica-Pau", title: "Pica-Pau", category: "Desenhos", kids: true, portrait: "https://img.icons8.com/color/600/woody-woodpecker.png" },
  { id: "sam", name: "Sam", title: "Três Espiãs Demais", category: "Desenhos", kids: true, portrait: "https://ilarge.lisimg.com/image/27043839/740full-sam-%28totally-spies%29.jpg" },
  { id: "scooby", name: "Scooby-Doo", title: "Scooby-Doo", category: "Desenhos", kids: true, portrait: "https://p2.trrsf.com.br/image/fget/cf/478/481/smart/images.terra.com/2023/07/26/51946918-17-scooby-doo.jpg" },
  { id: "naruto", name: "Naruto Uzumaki", title: "Naruto", category: "Animes", portrait: "https://static.independent.co.uk/2024/02/23/23/newFile.jpg?crop=1200%3A800&height=800&width=1200", position: "50% 30%" },
  { id: "goku", name: "Son Goku", title: "Dragon Ball", category: "Animes", portrait: "https://dragonball.guru/wp-content/uploads/2021/03/goku-profile-e1616173641804-400x400.png" },
  { id: "sailor-moon", name: "Sailor Moon", title: "Sailor Moon", category: "Animes", kids: true, portrait: "https://up.gc-img.net/post_img_web/2018/08/FUN7NIdMGg9HGSU.jpeg" },
  { id: "pikachu", name: "Pikachu", title: "Pokémon", category: "Animes", kids: true, portrait: "https://cdn.mos.cms.futurecdn.net/v2/t%3A0%2Cl%3A420%2Ccw%3A1080%2Cch%3A1080%2Cq%3A80%2Cw%3A1080/8Zjs76TVWDbfNVaWSCz3AV.jpg" },
];

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
const identity = (name:string) => normalize(name).replace(/[^a-z0-9]/g,"");

// Use the provider's stable character identifiers, but retain the IDs of pre-existing
// portraits when an equivalent character is found. Never use actor photos as a fallback.
const characters:Character[]=legacyCharacters.map(c=>({...c}));
const names=new Set(characters.map(c=>identity(c.name)));
const aliases:Record<string,string>={janeelevenhopper:"eleven",janehopper:"eleven",elevenjanehopper:"eleven",wednesdayaddams:"wandinha",yoonseri:"yoon-se-ri",hongdusik:"hong-du-sik"};
const providerCharacters=portraits as Character[];
const localized:Record<string,Record<string,string>>={
  "Bluey":{"Dad":"Bandit Heeler (Papai)","Mum":"Chilli Heeler (Mamãe)"},
  "Bob Esponja":{"SpongeBob SquarePants":"Bob Esponja","Squidward Tentacles":"Lula Molusco","Patrick Star":"Patrick Estrela","Mr. Eugene H. Krabs":"Seu Siriguejo","Sandy Cheeks":"Sandy Bochechas","Mrs. Puff":"Sra. Puff","Mermaid Man":"Homem Sereia","Barnacle Boy":"Mexilhãozinho"},
  "Peppa Pig":{"Mummy Pig":"Mamãe Pig","Daddy Pig":"Papai Pig","Grandpa Pig":"Vovô Pig","Granny Pig":"Vovó Pig"},
  "Pokémon":{"Satoshi":"Ash Ketchum","Kasumi":"Misty","Takeshi":"Brock","Musashi":"Jessie","Kojirou":"James","Professor Oak":"Professor Carvalho"},
  "Os Smurfs":{"Papa Smurf":"Papai Smurf","Smurfette":"Smurfette"},
  "DuckTales":{"Scrooge McDuck":"Tio Patinhas","Donald Duck":"Pato Donald","Huey Duck":"Huguinho","Dewey Duck":"Zezinho","Louie Duck":"Luizinho"},
  "Dora, a Aventureira":{"Dora the Explorer":"Dora","Boots":"Botas","Swiper":"Raposo","Backpack":"Mochila","Map":"Mapa"},
  "Vila Sésamo":{"Cookie Monster":"Come-Come","Abby Cadabby":"Abby Cadabby"},
  "Dragon Ball Z":{"Artificial Human No. 18":"Android 18","Artificial Human No. 17":"Android 17","Master Roshi":"Mestre Kame","Freeza":"Freeza"},
  "Naruto Shippuden":{"Hatake Kakashi":"Kakashi Hatake"}
};
for(const raw of providerCharacters){
  if(raw.name==="Future Trunks"||raw.name==="Dr. Harrison \"Harry\" Wells / Earth-2")continue;
  const name=localized[raw.title]?.[raw.name]??raw.name;
  const portrait={...raw,name,keywords:raw.name,position:"50% 25%"};
  const key=identity(portrait.name);
  const previous=characters.find(c=>identity(c.name)===key||aliases[key]===c.id);
  if(previous){
    // Keep the legacy identity while preferring the actual character portrait.
    if(!previous.source){previous.portrait=portrait.portrait;previous.source=portrait.source;previous.position=portrait.position}
    continue;
  }
  if(names.has(key)||characters.some(c=>c.id===portrait.id||c.portrait===portrait.portrait))continue;
  names.add(key);
  characters.push(portrait);
}
// The old color/emoji choices are no longer selectable. Keep their identifiers valid
// for account records already saved on any device, without displaying the emoji.
const oldBadge=/^velyon-[0-7]-[0-4]-[0-4]$/;
export function characterFor(id:string,kids?:boolean):Character|undefined{
  return characters.find(character=>character.id===id&&(!kids||character.kids)) ??
    (oldBadge.test(id)?{id,name:"Avatar anterior",title:"Velyon",category:"Desenhos",kids:true,legacy:true}:undefined);
}

export function findCharacters(category: CharacterCategory | "Todos", query: string, kids?: boolean) {
  const needle=normalize(query.trim());
  const matches=characters.filter(character=>(!kids||character.kids)&&
    (category==="Todos"||character.category===category)&&
    normalize(character.name+" "+character.title+" "+(character.keywords??"")).includes(needle));
  if(category!=="Todos"||needle)return matches;
  // Interleave the categories in the initial gallery rather than listing dozens
  // of portraits from a single show before other genres.
  const groups=characterCategories.map(kind=>matches.filter(c=>c.category===kind));
  const result:Character[]=[];
  for(let index=0;groups.some(group=>index<group.length);index++)for(const group of groups)if(group[index])result.push(group[index]);
  return result;
}
