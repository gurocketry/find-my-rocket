import test from "node:test";
import assert from "node:assert/strict";
import profile from "../src/example-flight.json" with { type:"json" };
import { observeLive, solverState, applySolution } from "../src/liveFlight.js";
import { startFlight, observeFlight, forecast } from "../src/flightModel.js";
import { offsetLocation } from "../src/telemetry.js";

const start = () => startFlight(profile, 1, 100);
const gps = (north, alt) => ({ kind:"gps", sender:1, ...offsetLocation(profile.lat,profile.lon,north,0), alt });
const pressure = { kind:"baro", sender:1, baroAltitude:530, verticalVelocity:-9 };

test("live state uses GPS motion and prefers fresh barometer readings", () => {
  let run = observeLive(start(), gps(10,500), 110);
  run = observeLive(run, gps(24,510), 111);
  assert.deepEqual(solverState(run).map(Math.round), [11,510,10,0,24,0,14]);
  run = observeLive(run, pressure, 111.5);
  assert.deepEqual(solverState(run).map(Math.round), [12,530,-9,0,31,0,14]);
  assert.equal(observeLive(run, gps(100,600), 110), run);
  assert.equal(observeLive(run, { ...pressure, sender:2 }, 113), run);
});

test("barometer alone can restart an off-nominal flight and the path survives dropout", () => {
  const run = observeLive(start(), pressure, 120);
  const [t,h,v] = solverState(run);
  assert.deepEqual([t,h,v], [20,530,-9]);
  const rows = [[t,0,0,h,v,1,0,0,0],[80,120,0,0,-8,1,0,0,0]];
  const patch = applySolution(run, {samples:rows}, t);
  const prediction = forecast(patch.solution, run, 50);
  assert.equal(prediction.remaining,30);
  assert.equal(prediction.row[3],265);
  assert.deepEqual(prediction.landing, offsetLocation(profile.lat,profile.lon,0,120));
  assert.throws(() => applySolution(run, {samples:rows.slice(0,1)}, t));
});

test("burn retains the worker and landing freezes telemetry updates", () => {
  let run = observeFlight(profile,{ armed:true, sender:1, worker:"session" },{ sender:1, stage:1 },100);
  assert.equal(run.worker,"session");
  run = observeFlight(profile,run,{ ...gps(30,0), kind:"flight", stage:4 },160);
  assert.equal(run.landedAt,60);
  assert.equal(observeLive(run,pressure,161),run);
  assert.equal(forecast(profile,run,70).landing.lat,gps(30,0).lat);
});

test("recent spread and provenance are tied to successful solver inputs", () => {
  let run = start();
  for (const [t,x] of [[15,0],[16,80],[17,50]]) {
    run = observeLive(run,pressure,100+t);
    const samples = [[t,0,0,530,-9],[80,x,0,12,-8]];
    run = { ...run, ...applySolution(run,{samples,ground:12},t) };
  }
  assert.equal(run.spread,50);
  assert.equal(run.inputs.horizontal,"Model");
  assert.equal(run.inputs.altitude,"Barometer");
  assert.equal(run.solution.ground,12);
});
