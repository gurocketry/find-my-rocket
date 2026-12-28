import test from "node:test";
import assert from "node:assert/strict";
import { absoluteHeading, guidance, fixAge } from "../src/recovery.js";

test("relative orientation cannot supply a compass heading", () => {
  assert.equal(absoluteHeading({ alpha: 300, absolute: false }), null);
  assert.equal(absoluteHeading({ alpha: 300, absolute: true }), 60);
  assert.equal(absoluteHeading({ type: "deviceorientationabsolute", alpha: 90 }, 90), 0);
  assert.equal(absoluteHeading({ webkitCompassHeading: 12 }, 270), 282);
  assert.equal(absoluteHeading({ webkitCompassHeading: -1 }), null);
});

test("north up and phone-relative directions cross north correctly", () => {
  const origin = { lat: 0, lon: 0 }, target = { lat: 1, lon: 0 };
  assert.equal(guidance(origin, target, null).turn, 0);
  assert.equal(guidance(origin, target, 350).turn, 10);
  assert.equal(guidance(origin, target, 10).turn, -10);
  assert.equal(guidance(origin, origin, 10).turn, undefined);
  assert.deepEqual(guidance(null, target, 10), {});
});

test("recovery works from coordinates without network or heading", () => {
  const result = guidance({ lat:55.871, lon:-4.3 }, {lat:55.87, lon:-4.29}, null);
  assert.equal(Math.round(result.distance), 634);
  assert.equal(Math.round(result.bearing), 100);
  assert.equal(fixAge(new Date(0).toISOString(), 120000), "2 min ago");
});
