import test from "node:test";
import assert from "node:assert/strict";
import { altitude, channels, liveSeries, loadLayout, presets, replay, sampleAt, velocity } from "../src/dashboard.js";
import { appendSample, decodeRow } from "../src/registry.js";

test("presets and the recorded preview use registry fields", () => {
  for (const key of [...Object.values(presets).flat(), ...Object.keys(replay)]) assert.ok(channels.has(key), key);
  for (const key of presets.Action) {
    assert.equal(replay[key].at(-1).t, 60);
    assert.ok(replay[key].every(({ v }) => Number.isFinite(v)));
  }
  assert.equal(sampleAt(replay["StateChanged.state"], 30).v, 3);
});

test("saved layouts preserve order and tolerate obsolete fields", () => {
  assert.deepEqual(loadLayout("Action", ["old", velocity, velocity, altitude]), [velocity, altitude]);
  assert.deepEqual(loadLayout("Recovery", ["old"]), presets.Recovery);
});

test("shared cursor never shows a future sample", () => {
  const samples = [{t:1,v:4},{t:1,v:5},{t:4,v:8}];
  assert.equal(sampleAt(samples, 0), undefined);
  assert.equal(sampleAt(samples, 1).v, 5);
  assert.equal(sampleAt(samples, 3).v, 5);
  assert.equal(sampleAt(samples, 4).v, 8);
});

test("held streams remain unchanged and peaks survive rolling history", () => {
  const held = appendSample({}, decodeRow("1 14 500 10"), 1);
  let streams = appendSample(held, decodeRow("2 14 800 15"), 2);
  const sample = decodeRow("1 14 100 -2");
  for (let i = 0; i < 650; i++) streams = appendSample(streams, sample, i + 3);
  assert.deepEqual(liveSeries(channels.get(altitude), "1", held, []), [{t:1,v:500}]);
  assert.equal(streams["1/14"].samples.length, 600);
  assert.equal(streams["1/14"].peaks.altitude_m, 500);
  assert.equal(liveSeries(channels.get(velocity), "2", streams, [])[0].v, 15);
});

test("GPS fallback handles midnight and never crosses senders", () => {
  const points = [86399, 1].map((elapsed, i) => ({ elapsed, alt:100 + i*10, sender:1, receivedAt:new Date(i*2000).toISOString() }));
  assert.deepEqual(liveSeries(channels.get(velocity), "1", {}, points).at(-1), { t:2, v:5 });
  assert.deepEqual(liveSeries(channels.get(altitude), "2", {}, points), []);
});

test("display presets distinguish map, readouts and six-axis motion", () => {
  assert.deepEqual(loadLayout("Map", [altitude]), []);
  assert.ok(loadLayout("Readouts").includes("StateChanged.state"));
  assert.equal(new Set(presets.Motion).size, 6);
  for (const key of presets.Motion) assert.ok(replay[key].length);
});

test("automatic sensor layouts follow the selected source until customised", () => {
  let streams = appendSample({}, decodeRow("1 14 500 10"));
  streams = appendSample(streams, decodeRow("2 12 42"));
  assert.deepEqual(loadLayout("Sensors", null, streams, "1"), [altitude, velocity]);
  assert.deepEqual(loadLayout("Sensors", null, streams, "2"), ["MethaneReading.raw"]);
  assert.deepEqual(loadLayout("Sensors", [velocity], streams, "1"), [velocity]);
});
