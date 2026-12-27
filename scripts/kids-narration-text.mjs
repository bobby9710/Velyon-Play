import {games, makeRounds, speechWords} from "../src/kidsGamesData.ts";
const phrases = new Set(["Muito bem!", "Vamos tentar outra vez!", "Encontrou um par!", "Você montou o foguete!", "Parabéns! Você terminou a atividade.", "Encontre os pares!", "Monte o foguete!", "Toque as notas na mesma ordem!"]);
for (let age=0; age<4; age++) {
  for (const [id] of games) for (const r of makeRounds(id, age, ()=>.42, true)) phrases.add(r.prompt);
  for (const word of speechWords(age, ()=>.42, true)) phrases.add(word.label);
}
console.log(JSON.stringify([...phrases].sort(),null,2));
