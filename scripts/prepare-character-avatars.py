"""Curated character portraits from TVmaze's public API (CC BY-SA data, CDN hotlinking).
Run from repository root; all artwork stays on TVmaze's CDN.
"""
import concurrent.futures, json, os, ssl, re, time, unicodedata, urllib.request, urllib.parse, urllib.error
from pathlib import Path

# (exact show name, localized label, category, infantil, maximum characters, show type)
SHOWS = [
 ("Bluey","Bluey","Desenhos",True,8,"Animation"),
 ("Peppa Pig","Peppa Pig","Desenhos",True,12,"Animation"),
 ("SpongeBob SquarePants","Bob Esponja","Desenhos",True,12,"Animation"),
 ("PAW Patrol","Patrulha Canina","Desenhos",True,12,"Animation"),
 ("My Little Pony: Friendship is Magic","My Little Pony","Desenhos",True,12,"Animation"),
 ("Dora the Explorer","Dora, a Aventureira","Desenhos",True,8,"Animation"),
 ("Daniel Tiger's Neighborhood","Daniel Tigre","Desenhos",True,8,"Animation"),
 ("Sesame Street","Vila Sésamo","Desenhos",True,12,None),
 ("The Magic School Bus","O Ônibus Mágico","Desenhos",True,8,"Animation"),
 ("Curious George","George, o Curioso","Desenhos",True,8,"Animation"),
 ("Doc McStuffins","Doutora Brinquedos","Desenhos",True,10,"Animation"),
 ("Sofia the First","Princesinha Sofia","Desenhos",True,12,"Animation"),
 ("Mickey Mouse Clubhouse","A Casa do Mickey Mouse","Desenhos",True,10,"Animation"),
 ("PJ Masks","PJ Masks","Desenhos",True,8,"Animation"),
 ("Octonauts","Octonautas","Desenhos",True,10,"Animation"),
 ("Pocoyo","Pocoyo","Desenhos",True,7,"Animation"),
 ("Thomas & Friends","Thomas e Seus Amigos","Desenhos",True,10,"Animation"),
 ("The Smurfs","Os Smurfs","Desenhos",True,12,"Animation"),
 ("DuckTales","DuckTales","Desenhos",True,12,"Animation"),
 ("Chip 'n Dale Rescue Rangers","Tico e Teco","Desenhos",True,8,"Animation"),
 ("The Lion Guard","A Guarda do Leão","Filmes",True,10,"Animation"),
 ("The Powerpuff Girls","As Meninas Superpoderosas","Desenhos",True,9,"Animation"),
 ("The Amazing World of Gumball","O Incrível Mundo de Gumball","Desenhos",True,10,"Animation"),
 ("Miraculous: Les aventures de Ladybug et Chat Noir","Miraculous","Desenhos",True,12,"Animation"),
 ("Pokémon","Pokémon","Animes",True,12,"Animation"),
 ("Digimon Adventure","Digimon Adventure","Animes",True,12,"Animation"),
 ("Beyblade","Beyblade","Animes",True,10,"Animation"),
 ("Sonic Boom","Sonic Boom","Desenhos",True,8,"Animation"),
 ("Totally Spies!","Três Espiãs Demais","Desenhos",True,8,"Animation"),
 ("What's New, Scooby-Doo?","Scooby-Doo","Desenhos",True,8,"Animation"),
 ("Trolls: The Beat Goes On!","Trolls","Desenhos",True,10,"Animation"),
 ("Lilo & Stitch: The Series","Lilo & Stitch: A Série","Filmes",True,8,"Animation"),
 ("Kung Fu Panda: Legends of Awesomeness","Kung Fu Panda","Desenhos",True,10,"Animation"),
 ("DreamWorks Dragons","Dragões: Como Treinar o Seu Dragão","Filmes",True,12,"Animation"),
 ("The Penguins of Madagascar","Os Pinguins de Madagascar","Filmes",True,12,"Animation"),
 ("The Boss Baby: Back in Business","O Poderoso Chefinho","Filmes",True,10,"Animation"),
 ("The Adventures of Puss in Boots","As Aventuras do Gato de Botas","Filmes",True,10,"Animation"),
 ("Monsters at Work","Monstros no Trabalho","Filmes",True,10,"Animation"),
 ("Big Hero 6: The Series","Operação Big Hero: A Série","Filmes",True,12,"Animation"),
 ("Star Wars: The Clone Wars","Star Wars: The Clone Wars","Filmes",False,12,"Animation"),
 ("Star Wars Rebels","Star Wars Rebels","Filmes",False,10,"Animation"),
 ("Stranger Things","Stranger Things","Séries",False,16,"Scripted"),
 ("Wednesday","Wandinha","Séries",False,12,"Scripted"),
 ("The Office","The Office","Séries",False,12,"Scripted"),
 ("Friends","Friends","Séries",False,8,"Scripted"),
 ("The Big Bang Theory","The Big Bang Theory","Séries",False,10,"Scripted"),
 ("The Mandalorian","The Mandalorian","Séries",False,10,"Scripted"),
 ("The Flash","The Flash","Séries",False,12,"Scripted"),
 ("Arrow","Arrow","Séries",False,10,"Scripted"),
 ("Gotham","Gotham","Séries",False,10,"Scripted"),
 ("Loki","Loki","Séries",False,10,"Scripted"),
 ("The Witcher","The Witcher","Séries",False,10,"Scripted"),
 ("Sherlock","Sherlock","Séries",False,8,"Scripted"),
 ("Cobra Kai","Cobra Kai","Séries",False,10,"Scripted"),
 ("Crash Landing on You","Pousando no Amor","Doramas",False,12,"Scripted"),
 ("Hometown Cha-Cha-Cha","Hometown Cha-Cha-Cha","Doramas",False,12,"Scripted"),
 ("Extraordinary Attorney Woo","Uma Advogada Extraordinária","Doramas",False,10,"Scripted"),
 ("Business Proposal","Pretendente Surpresa","Doramas",False,10,"Scripted"),
 ("Goblin","Goblin","Doramas",False,10,"Scripted"),
 ("Vincenzo","Vincenzo","Doramas",False,10,"Scripted"),
 ("Naruto","Naruto","Animes",False,14,"Animation"),
 ("Naruto: Shippuden","Naruto Shippuden","Animes",False,14,"Animation"),
 ("Dragon Ball Z","Dragon Ball Z","Animes",False,25,"Animation"),
 ("One Piece","One Piece","Animes",False,20,"Animation"),
 ("Bleach","Bleach","Animes",False,15,"Animation"),
 ("One-Punch Man","One-Punch Man","Animes",False,15,"Animation"),
 ("My Hero Academia","My Hero Academia","Animes",False,15,"Animation"),
 ("Demon Slayer","Demon Slayer","Animes",False,15,"Animation"),
 ("Fullmetal Alchemist: Brotherhood","Fullmetal Alchemist","Animes",False,12,"Animation"),
 ("Spy×Family","Spy x Family","Animes",False,12,"Animation"),
]
CTX=ssl.create_default_context(cafile=os.getenv("SSL_CERT_FILE"))
def get(path):
 for attempt in range(3):
  try:
   req=urllib.request.Request("https://api.tvmaze.com/"+path,headers={"User-Agent":"VelyonPlay-AvatarCatalog/1.0"})
   with urllib.request.urlopen(req,context=CTX,timeout=18) as f:return json.load(f)
  except urllib.error.HTTPError as e:
   if e.code not in [429,502,503,504]:raise
   time.sleep(3+attempt*2)
  except (TimeoutError,OSError):
   if attempt==2:raise
   time.sleep(2)
 raise RuntimeError("API unavailable")
def norm(s):return re.sub(r'[^a-z0-9]','',unicodedata.normalize("NFKD",s).lower())
def collect(row):
 name,title,category,kids,limit,kind=row
 try:
  q=urllib.parse.quote(name)
  show=get("singlesearch/shows?q="+q+"&embed=cast")
  if norm(show["name"])!=norm(name) or (kind and show["type"]!=kind):
   choices=get("search/shows?q="+q)
   found=next((x["show"] for x in choices if norm(x["show"]["name"])==norm(name) and (not kind or x["show"]["type"]==kind)),None)
   if not found: print("SKIP",name,"matched",show["name"],show["type"],flush=True);return []
   show=found; cast=get("shows/"+str(show["id"])+"/cast")
  else:cast=show.get("_embedded",{}).get("cast",[])
  out=[]; used=set()
  for item in cast:
   c=item.get("character") or {}; img=(c.get("image") or {}).get("medium")
   if not img or not re.fullmatch(r"https://static\.tvmaze\.com/uploads/images/medium_portrait/\d+/\d+\.jpg",img):continue
   if not c.get("name") or c["id"] in used or len(c["name"])>65:continue
   if re.search(r"\b(self|narrator|various|additional voices|guest|voice|unknown|himself|herself|puppet performer|producer)\b",c["name"],re.I):continue
   used.add(c["id"])
   out.append(dict(id="tvmaze-"+str(c["id"]),name=c["name"],title=title,category=category,**({"kids":True} if kids else {}),portrait=img,source=c["url"]))
   if len(out)>=limit:break
  print("OK",name,show["id"],len(out),flush=True)
  return out
 except Exception as e:print("ERROR",name,str(e)[:120],flush=True);return []
if __name__=="__main__":
 with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
  groups=list(pool.map(collect,SHOWS))
 # preserve curation order, remove duplicate character IDs, portraits, and same character names per franchise.
 seen_ids=set(); seen_portraits=set(); seen_names=set(); result=[]
 for group in groups:
  for c in group:
   name=norm(c["name"])
   if c["id"] in seen_ids or c["portrait"] in seen_portraits or name in seen_names:continue
   seen_ids.add(c["id"]);seen_portraits.add(c["portrait"]);seen_names.add(name);result.append(c)
 Path("src/profilePortraits.json").write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
 print("TOTAL",len(result),"KIDS",sum(bool(c.get("kids")) for c in result),flush=True)
