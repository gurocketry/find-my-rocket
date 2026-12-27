import test from "node:test";
import assert from "node:assert/strict";
import { appendSample, deviceStatuses, messages } from "../src/registry.js";
import { MeshNetwork, PacketFramer, parsePackets } from "../src/telemetry.js";

function read(line) {
  const { packets, rejected } = parsePackets(line);
  assert.deepEqual(rejected, []);
  assert.equal(packets.length, 1);
  return packets[0];
}

test("every exported message accepts its declared number of numeric fields", () => {
  for (const [id, { fields }] of messages) {
    const packet = read([255, id, ...fields.map(() => 0)].join(" "));
    assert.deepEqual(Object.keys(packet.data), fields.map((f) => f.path));
  }
  assert.deepEqual(read("255 20 1 2 4294967295 15").data, {
    "uid[0]": 1, "uid[1]": 2, "uid[2]": 4294967295, max_id: 15,
  });
});

test("rejects unknown IDs, invalid fields, ranges and counts", () => {
  for (const row of ["256 12 0", "-1 12 1", "1 256 0", "1 0 2 3", "1 14 2 3 4",
    "1 12 -1", "1 12 0.5", "1 14 NaN 1", "1 14 1e50 1", "1 6 91 0 0 0 0 0 0 0 0",
    "1 10 -32769 0 0 0", "1 20 0 0 0 256"]) {
    assert.deepEqual(parsePackets(row), { packets: [], rejected: [row] });
  }
});

test("chunked GPS, state and estimates preserve per-sender recovery data", () => {
  const framer = new PacketFramer();
  const mesh = new MeshNetwork();
  const gps = "6 55.87 -4.29 125.2 2026 12 23 14 30 05";
  const rows = ["1 15 2\n2 15 3\n1 14 124.", "6 -3.2\r\n1  " + gps + "\n2 " + gps + "\n"]
    .flatMap((chunk) => framer.push(chunk).lines).map(read);
  const observations = rows.map((packet) => mesh.observe(packet));
  assert.equal(rows[3].data["time.second"], 5);
  assert.equal(observations[3].flight.stage, 2);
  assert.equal(observations[4].flight.stage, 3);
  assert.equal(observations[3].flight.lon, -4.29);
  assert.equal(mesh.nodes.get(1).baro.velocity, -3.2);
  assert.equal(mesh.nodes.get(1).duplicates, 0);
  assert.equal(read("3 " + gps).kind, "ground");
});

test("histories and device statuses stay separate by sender and struct", () => {
  let streams = {};
  for (const line of ["1 0 1e-2 2 3 4", "2 0 5 6 7 8", "1 7 2", "2 7 1", "1 0 9 10 11 12"]) {
    streams = appendSample(streams, read(line));
  }
  assert.deepEqual(streams["1/0"].samples.map((s) => s.x_mss), [0.01, 9]);
  assert.equal(streams["2/0"].samples.length, 1);
  assert.equal(deviceStatuses(streams).find((s) => s.fault).status, "no_fix");
  streams = appendSample(streams, read("1 7 1"));
  assert.ok(deviceStatuses(streams).every((s) => !s.fault));
});
