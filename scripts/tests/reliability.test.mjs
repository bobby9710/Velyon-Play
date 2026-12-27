import {test} from "node:test";
import assert from "node:assert/strict";
import {initialCatalogHealth,observeCatalog,recordCatalogHealth,readCatalogHealth} from "../../src/catalogHealth.ts";

test("diagnóstico conta somente resultados de leituras e mede média dos sucessos",()=>{
  let health=initialCatalogHealth();
  health=observeCatalog(health,"failure",40);
  health=observeCatalog(health,"success",100.4);
  health=observeCatalog(health,"success",200.6);
  assert.deepEqual(health,{successes:2,failures:1,totalMs:301,last:"success",lastMs:201});
  assert.equal(Math.round(health.totalMs/health.successes),151);
});

test("diagnóstico normaliza tempos inválidos e retorna cópia isolada",()=>{
  const health=observeCatalog(initialCatalogHealth(),"failure",NaN);
  assert.equal(health.lastMs,0);
  assert.equal(health.totalMs,0);
  recordCatalogHealth("success",10);
  const copy=readCatalogHealth();
  copy.successes=999;
  assert.notEqual(readCatalogHealth().successes,999);
  assert.deepEqual(Object.keys(copy).sort(),["failures","last","lastMs","successes","totalMs"]);
});
