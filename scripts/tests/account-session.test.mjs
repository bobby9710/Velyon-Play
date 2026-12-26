import {test} from "node:test";
import assert from "node:assert/strict";
import {cookieName, readAccount, signSession, secureCookie} from "../account-session.ts";

test("account session accepts only a correctly signed and unexpired cookie", () => {
  const secret = "local-test-secret".repeat(3);
  process.env.VELYON_ACCOUNT_SESSION_SECRET = secret;
  const id = "a".repeat(64);
  const signed = signSession(id,Date.now()+60000,secret);
  assert.equal(readAccount("other=cookie; " + cookieName + "=" + signed),id);
  assert.equal(readAccount(cookieName + "=" + signed.replace(/^a/,"b")),null);
  assert.equal(readAccount(cookieName + "=" + signSession(id,Date.now()-1,secret)),null);
  assert.match(secureCookie(cookieName,signed,60),/Secure; HttpOnly; SameSite=Lax/);
});
