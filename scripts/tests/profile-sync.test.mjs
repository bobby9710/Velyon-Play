import assert from "node:assert/strict";
import {test} from "node:test";
import {mergeSyncData, validateSyncData} from "../../src/syncData.ts";

test("sync preserves unrelated remote progress and propagates local deletion", () => {
  const base = {"velyon-progress-a":"12","velyon-history":"[]"};
  const local = {"velyon-history":"[]"};
  const remote = {...base, "velyon-progress-b":"42", "velyon-history":'["b"]'};
  assert.deepEqual(mergeSyncData(base,local,remote), {"velyon-progress-b":"42","velyon-history":'["b"]'});
});

test("sync rejects keys outside watch data and invalid progress", () => {
  assert.throws(() => validateSyncData({"velyon-profile-pin":"1234"}));
  assert.throws(() => validateSyncData({"velyon-progress-a":"Infinity"}));
  assert.throws(() => validateSyncData({"velyon-favorites":"{}"}));
});
