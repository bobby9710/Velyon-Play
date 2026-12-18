export const games = [
  ["letters","Mundo das Letras","Alfabeto e leitura","#c6a5ff"],
  ["numbers","Aventura dos Números","Contagem e matemática","#ffd477"],
  ["animals","Descobrindo os Animais","Bichos e natureza","#83e2c0"],
  ["speech","Ouça e Repita","Palavras e expressão oral","#ffadbd"],
  ["shapes","Cores e Formas","Percepção e lógica","#8cdcf4"],
  ["memory","Jogo da Memória","Atenção e associação","#c8a5ff"],
  ["emotions","Mundo das Emoções","Sentimentos e convivência","#ffba91"],
  ["words","Minhas Primeiras Palavras","Vocabulário cotidiano","#86dfbf"],
  ["music","Pequenos Músicos","Ritmo e memória auditiva","#ffd783"],
  ["puzzle","Quebra-Cabeças","Observação e raciocínio","#a7c3ff"],
] as const;
export type Game = typeof games[number][0];
export type Choice = {label:string; art?:string; color?:string; shape?:string};
export type Round = {prompt:string; art?:string; choices:Choice[]; answer:string};
export const roundsFor = (age:number) => [5,6,8,10][age] ?? 5;
export const pairsFor = (age:number) => [3,4,6,8][age] ?? 3;
export const puzzleSize = (age:number) => [2,2,3,4][age] ?? 2;
export const sequenceSize = (age:number) => [2,3,4,5][age] ?? 2;
export function shuffle<T>(items:readonly T[],random=Math.random):T[]{
  const result=[...items];for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]]}return result;
}
const letters="ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const vowels=["A","E","I","O","U"];
const words=[["Maçã","🍎"],["Banana","🍌"],["Bola","⚽"],["Casa","🏠"],["Sol","☀️"],["Livro","📚"],["Copo","🥛"],["Sapato","👟"],["Peixe","🐟"],["Flor","🌷"],["Pera","🍐"],["Lua","🌙"],["Uva","🍇"],["Elefante","🐘"],["Igreja","⛪"],["Ovo","🥚"]] as const;
const animals=[
  ["Cachorro","🐶","Au au","mamífero"],["Gato","🐱","Miau","mamífero"],["Vaca","🐮","Muuu","mamífero"],["Pato","🦆","Quá quá","ave"],["Leão","🦁","Rugido","mamífero"],["Sapo","🐸","Coaxar","anfíbio"],["Abelha","🐝","Zumbido","inseto"],["Galinha","🐔","Cocoricó","ave"],["Cobra","🐍","Silvo","réptil"],["Peixe","🐟","Bolhas","peixe"],["Coruja","🦉","Pio","ave"],["Borboleta","🦋","Asas","inseto"],
] as const;
const feelings=[["Alegria","😊","Você ganhou um abraço."],["Tristeza","😢","Seu brinquedo quebrou."],["Raiva","😠","Alguém tomou seu brinquedo sem pedir."],["Medo","😨","Você ouviu um barulho assustador."],["Surpresa","😲","Uma festa surpresa apareceu."],["Calma","😌","Você está descansando em um lugar tranquilo."]] as const;
const colors=[["Vermelho","#f35d69"],["Azul","#4d9cff"],["Amarelo","#ffcf43"],["Verde","#48cb90"],["Roxo","#a984ff"],["Laranja","#ff9a42"]] as const;
const shapes=[["Círculo","circle"],["Quadrado","square"],["Triângulo","triangle"],["Estrela","star"],["Retângulo","rectangle"],["Losango","diamond"]] as const;
const grammar=[["Qual é o plural de animal?","Animais","Animal","Animalos","Animales"],["Qual é o contrário de alto?","Baixo","Grande","Longo","Cheio"],["Qual é o sinônimo de feliz?","Alegre","Triste","Bravo","Distante"],["Qual palavra indica uma ação?","Correr","Cadeira","Azul","Janela"],["Qual palavra tem acento?","Lápis","Papel","Flor","Mar"],["Qual é o plural de pão?","Pães","Pãos","Pão","Pãoses"],["Qual é o contrário de quente?","Frio","Morno","Doce","Claro"],["Qual é um substantivo?","Cachorro","Pular","Lindo","Devagar"],["Qual palavra rima com mão?","Pão","Mesa","Livro","Bola"],["Qual palavra indica uma qualidade?","Bonito","Copo","Dormir","Casa"]] as const;
const vocabulary=[["Qual objeto usamos para escrever?","Lápis","Copo","Bola","Sapato"],["Qual objeto usamos para medir o tempo?","Relógio","Prato","Cadeira","Livro"],["Qual palavra significa muito grande?","Enorme","Minúsculo","Lento","Leve"],["Qual meio de transporte navega na água?","Barco","Carro","Bicicleta","Avião"],["Qual profissional cuida dos dentes?","Dentista","Músico","Padeiro","Pintor"],["Qual palavra é uma fruta?","Abacaxi","Arroz","Cenoura","Alface"],["O que usamos para observar estrelas distantes?","Telescópio","Microscópio","Bússola","Régua"],["Qual objeto indica direções?","Bússola","Garrafa","Livro","Pincel"],["O que protege da chuva?","Guarda-chuva","Chinelo","Colher","Lápis"],["Qual objeto guarda alimentos frios?","Geladeira","Sofá","Armário","Mesa"]] as const;
const choice=(label:string,art?:string):Choice=>({label,art});
function question(prompt:string,correct:Choice,pool:Choice[],count:number,random:()=>number,art?:string):Round{
  return {prompt,art,answer:correct.label,choices:shuffle([correct,...shuffle(pool.filter(c=>c.label!==correct.label),random).slice(0,count-1)],random)};
}
const fromTable=(row:readonly string[],random:()=>number)=>question(row[0],choice(row[1]),row.slice(2).map(s=>choice(s)),4,random);
export function makeRounds(game:Game,age:number,random=Math.random,all=false):Round[]{
  const count=age===0?3:4;
  let out:Round[]=[];
  if(game==="letters"){
    if(age===3)out=grammar.map(r=>fromTable(r,random));
    else if(age===2)out=words.map(([word,art])=>question("Qual letra completa "+word.slice(0,1)+" _ "+word.slice(2)+"?",choice(word[1].toUpperCase()),letters.map(l=>choice(l)),count,random,art));
    else if(age===1)out=letters.slice(0,-1).map((l,i)=>question("Qual letra vem depois de "+l+"?",choice(letters[i+1]),letters.map(l=>choice(l)),count,random));
    else out=vowels.map(l=>question("Encontre a letra "+l,choice(l),vowels.map(l=>choice(l)),count,random));
  }else if(game==="numbers"){
    out=Array.from({length:age===0?5:16},(_,i)=>{
      const a=i+1,b=1+i%5,ans=age===3?a*b:age===2?a+b:age===1?a%2===0?a+b:a:a;
      const prompt=age===3?`Quanto é ${a} vezes ${b}?`:age===2||age===1&&a%2===0?`Quanto é ${a} mais ${b}?`:"Quantas maçãs você vê?";
      const options=Array.from({length:count+2},(_,j)=>choice(String(Math.max(1,ans-2)+j)));
      return question(prompt,choice(String(ans)),options,count,random,prompt.startsWith("Quantas")?"🍎 ".repeat(a).trim():undefined);
    });
  }else if(game==="animals"){
    out=animals.map(([name,art,sound,group])=>age>=2?question(`A qual grupo pertence ${name.toLowerCase()}?`,choice(group),["mamífero","ave","inseto","réptil","anfíbio","peixe"].map(g=>choice(g)),count,random,art):age===1?question("Qual animal faz "+sound+"?",choice(name,art),animals.map(r=>choice(r[0],r[1])),count,random):question("Onde está "+(["Vaca","Abelha","Galinha","Cobra","Coruja","Borboleta"].includes(name)?"a ":"o ")+name.toLowerCase()+"?",choice(name,art),animals.map(r=>choice(r[0],r[1])),count,random));
  }else if(game==="shapes"){
    out=[...colors.map(([label,color])=>question("Encontre a cor "+({Vermelho:"vermelha",Azul:"azul",Amarelo:"amarela",Verde:"verde",Roxo:"roxa",Laranja:"laranja"}[label])+".",{label,color,shape:"circle"},colors.map(([label,color])=>({label,color,shape:"circle"})),count,random)),...shapes.map(([label,shape])=>question("Encontre: "+label.toLowerCase()+".",{label,shape,color:"#b69aff"},shapes.map(([label,shape])=>({label,shape,color:"#b69aff"})),count,random))];
    if(age>=2)out=shapes.map(([label,shape],i)=>question("Qual forma combina com a figura?",choice(label),shapes.map(r=>choice(r[0])),count,random,["⚪","◼️","🔺","⭐","▰","🔶"][i]));
    if(age>=2)out=[...out,...[["Quantos lados tem um triângulo?","3","4","5","6"],["Quantos lados tem um quadrado?","4","3","5","6"],["Quantos lados tem um pentágono?","5","3","4","6"],["Quantos lados tem um hexágono?","6","3","4","5"]].map(r=>fromTable(r,random))];
  }else if(game==="emotions"){
    out=feelings.map(([label,art,situation])=>question(age===0?"Encontre o rosto de "+label.toLowerCase():situation+" Como alguém pode se sentir?",choice(label,art),feelings.map(r=>choice(r[0],r[1])),count,random));
    if(age>=2)out=[...out,...[["Um amigo está triste. O que podemos fazer?","Oferecer ajuda","Gritar","Zombar","Empurrar"],["Você está com raiva. O que pode ajudar?","Respirar e conversar","Bater","Quebrar coisas","Gritar"],["Um amigo errou. Como agir?","Incentivar","Rir dele","Xingar","Ignorar"],["Você quer um brinquedo emprestado. O que fazer?","Pedir com gentileza","Tomar","Esconder","Gritar"]].map(r=>fromTable(r,random))];
  }else if(game==="words"){
    out=age>=2?vocabulary.map(r=>fromTable(r,random)):words.map(([label,art])=>age===0?question("Encontre "+label.toLowerCase(),choice(label,art),words.map(r=>choice(r[0],r[1])),count,random):question("Qual é o nome desta figura?",choice(label),words.map(r=>choice(r[0])),count,random,art));
  }
  return all?out:shuffle(out,random).slice(0,roundsFor(age));
}
export function speechWords(age:number,random=Math.random,all=false):Choice[]{
  const pool=age<=1?words.map(([label,art])=>choice(label,art)):["O gato dormiu no sofá.","A menina leu um livro.","O avião voou muito alto.","Eu gosto de aprender coisas novas.","O pássaro cantou pela manhã.","Minha família mora perto da escola.","Vamos cuidar da natureza.","O sol ilumina nosso planeta.","Posso ajudar um amigo.","Hoje descobri uma palavra nova."].map(label=>choice(label,"💬"));
  return all?pool:shuffle(pool,random).slice(0,roundsFor(age));
}
export const memoryArt=["🦊","🐼","🐰","🐶","🦁","🐸","🦋","🐙"];
export function makeMemory(age:number,random=Math.random){return shuffle(memoryArt.slice(0,pairsFor(age)).flatMap((art,i)=>[{id:i*2,art},{id:i*2+1,art}]),random)}
export function makePuzzle(age:number,random=Math.random){const ordered=Array.from({length:puzzleSize(age)**2},(_,i)=>i);const mixed=shuffle(ordered,random);if(mixed.every((v,i)=>v===i))[mixed[0],mixed[1]]=[mixed[1],mixed[0]];return mixed}
export type GameProgress = Record<string,number>;
export const gameProgressKey="velyon-kids-games-progress";
export function validateGameProgress(input:unknown):GameProgress{
  if(!input||typeof input!=="object"||Array.isArray(input))throw new Error("Progresso de jogos inválido.");
  const entries=Object.entries(input);if(entries.length>40)throw new Error("Progresso de jogos acima do limite.");
  for(const [k,v] of entries)if(!games.some(g=>[0,1,2,3].some(a=>k===a+":"+g[0]))||!Number.isInteger(v)||v<1||v>3)throw new Error("Progresso de jogos inválido.");
  return Object.fromEntries(entries);
}
export function mergeGameProgress(a:GameProgress,b:GameProgress){const result={...a};for(const [key,v] of Object.entries(b))result[key]=Math.max(result[key]??0,v);return result}
