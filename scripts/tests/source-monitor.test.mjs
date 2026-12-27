import {test} from "node:test";
import assert from "node:assert/strict";
import {summarizeSources,validateTelemetry} from "../../src/sourceTelemetry.ts";

test("central monitor aggregates by source and platform without mixing timing and starts", () => {
  const rows = summarizeSources(validateTelemetry([
    {source:"media.example.com",platform:"Web",kind:"início",milliseconds:500},
    {source:"media.example.com",platform:"Web",kind:"início"},
    {source:"media.example.com",platform:"TV",kind:"falha"},
  ]));
  assert.deepEqual(rows,[
    {source:"media.example.com",platform:"Web",starts:2,failures:0,stalls:0,timingCount:1,timingTotal:500},
    {source:"media.example.com",platform:"TV",starts:0,failures:1,stalls:0,timingCount:0,timingTotal:0},
  ]);
});

test("central monitor rejects URLs, oversized batches and invalid measurements", () => {
  const sample = {source:"media.example.com",platform:"Web",kind:"início"};
  assert.throws(() => validateTelemetry([{...sample,source:"https://media.example.com/video?private=1"}]));
  assert.throws(() => validateTelemetry(Array(17).fill(sample)));
  assert.throws(() => validateTelemetry([{...sample,milliseconds:-1}]));
});
test("source-specific telemetry does not mix two URLs at the same hostname or leak URLs",()=>{
 const events=validateTelemetry([{source:"media.example.com",platform:"Web",kind:"início",channel:"channel.br",sourceId:"a"},{source:"media.example.com",platform:"Web",kind:"falha",channel:"channel.br",sourceId:"b"}]);
 const result=summarizeSources(events);
 assert.equal(result.length,2);assert.equal(result[0].starts,1);assert.equal(result[1].failures,1);
 assert.throws(()=>validateTelemetry([{...events[0],sourceId:"https://private"}]));
});
