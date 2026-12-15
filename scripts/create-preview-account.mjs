import { randomBytes } from "node:crypto";
import { MongoClient } from "mongodb";
import { normalizeEmail, passwordHash } from "./account-password.mjs";

const email = normalizeEmail(process.argv[2]);
const uri = process.env.VELYON_MONGODB_URI?.trim();

if (!email || !uri) {
  console.error("Informe o e-mail como argumento e configure VELYON_MONGODB_URI para a prévia.");
  process.exit(1);
}

if (process.stdin.isTTY) {
  console.error("Forneça a senha pela entrada padrão com o eco do terminal desativado.");
  process.exit(1);
}

let password = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) {
  password += chunk;
  if (password.length > 130) break;
}
password = password.replace(/\r?\n$/, "");
if (password.length < 15 || password.length > 128) {
  console.error("Use uma senha de 15 a 128 caracteres.");
  process.exit(1);
}

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
try {
  const salt = randomBytes(16).toString("hex");
  const db = client.db("velyon_play");
  await db.collection("preview_login_attempts").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("preview_accounts").insertOne({
    _id: email, accountId: randomBytes(32).toString("hex"), salt, hash: await passwordHash(password, salt),
  });
  console.log("Conta criada na prévia.");
} catch (error) {
  console.error(error?.code === 11000 ? "Já existe uma conta para esse e-mail." : "Não foi possível criar a conta.");
  process.exitCode = 1;
} finally {
  await client.close();
}
