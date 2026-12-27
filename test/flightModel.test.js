import test from "node:test";
import assert from "node:assert/strict";
import profile from "../src/example-flight.json" with { type: "json" };
import { checkProfile, forecast, observeFlight, startFlight, stateAt } from "../src/flightModel.js";
import { distanceMetres, parsePackets } from "../src/telemetry.js";

const start = () => startFlight(profile, 1, 100);
const observe = (run, row, time) => observeFlight(profile, run, parsePackets(row).packets[0], time);

test("bundled flight reaches the RocketPy impact point without GPS", () => {
  assert.equal(checkProfile(profile), profile);
  const run = start();
  const launch = forecast(profile, run, 0);
  assert.equal(launch.current.lat, profile.lat);
  assert.equal(launch.current.lon, profile.lon);
  assert.ok(Math.abs(launch.landing.lat - profile.lat + 0.00221) < .00001);
  assert.ok(Math.abs(launch.landing.lon - profile.lon - 0.001055) < .00001);
  const end = forecast(profile, run, 1000);
  assert.equal(end.remaining, 0);
  assert.deepEqual(end.current, launch.landing);
  assert.ok(forecast(profile, run, profile.apogee).row[3] > 900);
});

test("invalid profiles cannot replace the flight model", () => {
  assert.throws(() => checkProfile(null));
  for (const bad of [{version:0}, {lat:91}, {fins:{n:1e7}}, {samples:[]},
    {samples:[profile.samples[0],profile.samples[0],profile.samples[1]]}]) {
    assert.throws(() => checkProfile({...profile, ...bad}));
  }
});

test("time interpolation handles unequal intervals and quaternion sign inversions", () => {
  const model = {samples:[[0,0,0,0,0,1,0,0,0],[2,4,6,8,10,-1,0,0,0]]};
  assert.deepEqual(stateAt(model, .5).slice(0,6), [.5,1,1.5,2,2.5,1]);
});

test("only the selected vehicle starts the clock and controls stage transitions", () => {
  const armed = {armed:true, sender:1};
  assert.equal(observe(armed, "2 15 1", 98), armed);
  assert.equal(observe(armed, "1 15 0", 99), armed);
  const run = observe(armed, "1 15 1", 100);
  assert.equal(run.start, 100);
  assert.equal(observe(run, "1 15 1", 101).start, 100);
  const descent = observe(run, "1 15 3", 112);
  assert.equal(forecast(profile, descent, 12).row[0], profile.apogee);
  const landed = observe(descent, "1 15 4", 201);
  assert.ok(landed.landed);
  assert.equal(forecast(profile, landed, 101).remaining, 0);
});

test("GPS corrects the remaining path and dropout preserves the last correction", () => {
  const row = "6 55.72 -4.81 700 2026 11 02 18 00 05";
  const run = start();
  assert.equal(observe(run, "2 "+row, 105), run);
  const corrected = observe(run, "1 "+row, 105);
  const fix = forecast(profile, corrected, 5);
  assert.deepEqual(fix.current, {lat:55.72,lon:-4.81});
  assert.equal(observe(corrected, "1 6 0 0 0 2026 11 02 18 00 06", 106), corrected);
  const later = forecast(profile, corrected, 10);
  assert.ok(distanceMetres(fix.current, later.current) > 50);
  assert.deepEqual(later.landing, fix.landing);
});

test("barometer correction stays on the same leg and rejects distant samples", () => {
  const run = start();
  assert.equal(observe(run, "1 14 8000 80", 103), run);
  const expected = profile.samples[40][3];
  const synced = observe(run, "1 14 " + expected + " 148", 103);
  assert.ok(synced.baro);
  assert.ok(Math.abs(forecast(profile, synced, 3).row[3] - expected) < .1);
  assert.ok(forecast(profile, synced, 3).row[0] < profile.apogee);
});
