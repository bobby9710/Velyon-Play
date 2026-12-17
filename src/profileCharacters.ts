export const characterCategories = ["Filmes", "Séries", "Doramas", "Desenhos", "Animes", "Animais", "Espaço", "Fantasia", "Natureza", "Esportes", "Tecnologia", "Diversão", "Música"] as const;
export type CharacterCategory = (typeof characterCategories)[number];

type Character = {
  id: string;
  name: string;
  title: string;
  category: CharacterCategory;
  kids?: true;
  portrait?: string;
  glyph?: string;
  palette?: string;
  position?: string;
};

const characters: Character[] = [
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

// Original Velyon badges: Unicode glyphs rendered by the device, with our own palettes.
const originalGroups: {category:CharacterCategory; entries:[string,string][]; kids:boolean}[] = [
  {category:"Animais",kids:true,entries:[["Panda","🐼"],["Leão","🦁"],["Raposa","🦊"],["Coelho","🐰"],["Gato","🐱"]]},
  {category:"Espaço",kids:true,entries:[["Astronauta","🧑‍🚀"],["Foguete","🚀"],["Saturno","🪐"],["Estrela","🌟"],["Lua","🌙"]]},
  {category:"Fantasia",kids:true,entries:[["Unicórnio","🦄"],["Dragão","🐉"],["Fada","🧚"],["Mago","🧙"],["Castelo","🏰"]]},
  {category:"Natureza",kids:true,entries:[["Girassol","🌻"],["Cogumelo","🍄"],["Cacto","🌵"],["Borboleta","🦋"],["Oceano","🌊"]]},
  {category:"Esportes",kids:true,entries:[["Futebol","⚽"],["Basquete","🏀"],["Skate","🛹"],["Natação","🏊"],["Ciclismo","🚴"]]},
  {category:"Tecnologia",kids:true,entries:[["Robô","🤖"],["Controle","🎮"],["Computador","💻"],["Fone","🎧"],["Arcade","🕹️"]]},
  {category:"Diversão",kids:true,entries:[["Sorvete","🍦"],["Pizza","🍕"],["Donut","🍩"],["Balão","🎈"],["Tigre","🐯"]]},
  {category:"Música",kids:true,entries:[["Guitarra","🎸"],["Piano","🎹"],["Bateria","🥁"],["Microfone","🎤"],["Saxofone","🎷"]]},
];
const palettes = [
  ["Aurora","#43226e,#a855f7"],["Oceano","#123968,#2b9ed5"],["Floresta","#104536,#4bbf91"],
  ["Sol","#87441e,#ef9d54"],["Nebulosa","#462548,#ce5399"],
];
originalGroups.forEach((group,g)=>group.entries.forEach(([name,glyph],i)=>palettes.forEach(([variant,palette],v)=>{
  characters.push({id:"velyon-"+g+"-"+i+"-"+v,name:name+" "+variant,title:"Velyon Originals",category:group.category,
    kids:group.kids?true:undefined,glyph,palette});
})));

export function characterFor(id: string, kids?: boolean) {
  return characters.find(character => character.id === id && (!kids || character.kids));
}

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export function findCharacters(category: CharacterCategory | "Todos", query: string, kids?: boolean) {
  const needle = normalize(query.trim());
  return characters.filter(character => (!kids || character.kids) &&
    (category === "Todos" || character.category === category) &&
    normalize(character.name + " " + character.title).includes(needle));
}
