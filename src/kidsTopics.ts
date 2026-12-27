export const topics=["Educação","Música","Ciência","Histórias","Natureza","Saúde e hábitos","Arte e criatividade","Movimento","Emoções e valores","Mundo e cultura","Curtas infantis","Desafios educativos"] as const;
export type Topic=typeof topics[number];
export const ages=["Pequenos · 3–4 anos","Exploradores · 5–6 anos","Descobridores · 7–8 anos","Jovens exploradores · 9–10 anos"] as const;
export const ageLabels=["3–4","5–6","7–8","9–10"];
export const goals:[string,number,number[]][]=[
  ["Desenhos e animações",75,[10]],["Música infantil",45,[1]],["Histórias e contos",35,[3]],
  ["Educação",35,[0,5,11]],["Ciência e curiosidades",30,[2]],["Natureza e animais",25,[4]],
  ["Arte e criatividade",20,[6,7]],["Emoções e valores",15,[8]],["Curtas e cultura",20,[9]]
];
export const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const rules:[number,RegExp][]=[
 [11,/quiz|adivinh|charada|enigma|desafio|raciocinio|logica|jogo da memoria|escolha o presente/],
 [5,/higiene|banho|escovar|dentes|saude|alimentacao|lavar as maos|autocuidado|habitos/],
 [8,/emoc|empatia|respeito|amizade|gentileza|sentimentos|saudade|compartilhar|frustracao/],
 [6,/pintur|pintando|desenhar|artesanato|criativ|origami|massinha|recorte|colagem/],
 [9,/geografia|continente|paises|cultura do|folclore|historia do brasil|historia antiga|civiliza|capitais|mapa mundi/],
 [2,/ciencia|experimento|experiencia|planeta|espaco|sistema solar|tecnologia|fisica|quimica|astronomia|inventos|manual do mundo|show da luna/],
 [4,/natureza|animais|animal|bichos|floresta|planta|oceano|meio ambiente|dinossauro|reciclagem|inseto|mamiferos/],
 [3,/conto|fabula|historia|literatura|era uma vez|livros?/],
 [7,/danca|brincad|brincando|exercicio|alongamento|movimento|esporte|coreografia|pular/],
 [0,/alfabet|vogais|numeros|formas|letras|matematica|cores|palavras|silabas|tabuada|aprender|educa/],
 [1,/musica|cantiga|cancao|cantar|cantando|mundo bita|galinha pintadinha|palavra cantada/],
 [10,/animacao|aventura|desenho|curta|pocoyo|turma da monica|peixonauta|maria clara/]
];
export function detectTopic(text:string):Topic|undefined{
 const s=normalize(text);
 const rule=rules.find(([,re])=>re.test(s));
 return rule?topics[rule[0]]:undefined;
}
export function topicName(value?:string):Topic|undefined{
 if(value==="Aprender")return topics[0];
 if(value==="Desafios")return topics[11];
 if(value==="Diversão")return topics[10];
 return topics.find(t=>t===value);
}
export function suggestedAges(title:string,author:string,topic:Topic):number[]{
 const s=normalize(title),channel=normalize(author);
 if(/tecnologia|programacao|robotica|historia antiga|documentario/.test(s))return [3];
 if(/matematica|tabuada|experimento|geografia|capitais|logica|fracao|multiplica/.test(s)||/manual do mundo/.test(channel))return [2,3];
 if(/primeiras palavras|cores|formas|vogais|cantiga|alfabeto/.test(s))return [0,1];
 if(/galinha pintadinha|mundo bita|palavra cantada|pocoyo/.test(channel))return [0,1];
 if(/show da luna|quintal da cultura|turma da monica|peixonauta/.test(channel))return [1,2];
 return [[0,1],[0,1],[2,3],[0,1],[0,1,2],[0,1],[1,2],[0,1],[1,2],[2,3],[1,2],[1,2,3]][topics.indexOf(topic)];
}
export function preference(author:string,age:number){
 return [/galinha pintadinha|mundo bita|palavra cantada|pocoyo/,/show da luna|quintal da cultura|turma da monica|peixonauta/,/show da luna|manual do mundo|turma da monica/,/manual do mundo|documentario/][age]?.test(normalize(author))?0:1;
}
