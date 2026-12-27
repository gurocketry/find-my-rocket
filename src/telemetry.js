import { decodeRow } from "./registry.js";
const EARTH_RADIUS_M = 6_371_000;
const GRAVITY_M_S2 = 9.80665;

export const STAGES = new Map([
  [0, "PAD"],
  [1, "BURNING"],
  [2, "COASTING"],
  [3, "DESCENT"],
  [4, "LANDED"],
  [255, "UNKNOWN"],
]);

// Device order and status values mirror SustainerFaultRegistry in Astra and
// the status enums in platform-gur. Each device occupies one four-bit nibble.
export const ASTRA_FAULT_DEVICES = [
  { name: "LED", statuses: ["uninitialized", "ready", "invalid colour", "invalid configuration", "invalid operation"] },
  { name: "Radio", statuses: ["uninitialized", "ready", "undetected", "transmit error", "invalid argument", "invalid configuration", "channel busy"] },
  { name: "Flash storage", statuses: ["uninitialized", "ready", "undetected", "I/O error", "invalid argument", "invalid configuration"] },
  { name: "Accelerometer", statuses: ["uninitialized", "ready", "device ID failure", "power failure", "activation failure", "self-test failure", "power-up failure", "mode-set failure", "range-set failure", "output-rate failure", "configuration failure", "fatal error", "read error"] },
  { name: "Barometer", statuses: ["uninitialized", "ready", "undetected", "read error", "filter error", "conversion timeout", "invalid configuration"] },
  { name: "GPS", statuses: ["uninitialized", "ready", "no fix", "read error", "invalid configuration"] },
  { name: "Gyroscope", statuses: ["uninitialized", "ready", "device ID failure", "power failure", "activation failure", "self-test failure", "configuration failure", "fatal error", "read error"] },
  { name: "Magnetometer", statuses: ["uninitialized", "ready", "undetected", "read error", "configuration error"] },
];

export function decodeFaults(flags, { legacy = false } = {}) {
  if (!/^[0-9a-f]+$/i.test(String(flags))) return [];
  const encoded = legacy
    ? String(flags).padStart(ASTRA_FAULT_DEVICES.length, "0").slice(-ASTRA_FAULT_DEVICES.length)
    : String(flags).padEnd(ASTRA_FAULT_DEVICES.length, "0").slice(0, ASTRA_FAULT_DEVICES.length);
  // Serialized registry bytes are printed most-significant nibble first, while
  // Astra packs the first device into each byte's least-significant nibble.
  const hex = legacy
    ? encoded.split("").reverse()
    : encoded.match(/../g).flatMap((byte) => [byte[1], byte[0]]);
  return ASTRA_FAULT_DEVICES.map((device, index) => {
    const code = Number.parseInt(hex[index], 16);
    return { name: device.name, code, status: device.statuses[code] || `unknown status ${code}`, fault: code !== 1 };
  });
}

const PACKET_SOURCE = String.raw`(?:(\d{2}:\d{2}:\d{2}\.\d{3})\s*>\s*)?((?:[0-4]|255))\s*,\s*([0-9a-fA-F]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*(-?\d+)\s*,\s*(\d+?)`;
const NEXT_PACKET = String.raw`(?=\s*(?:(?:\d{2}:\d{2}:\d{2}\.\d{3}\s*>\s*)?(?:[0-4]|255)\s*,\s*[0-9a-fA-F]+\s*,\s*[-\d.]+\s*,|$))`;
const MESH_PACKET_RE = /^(?:(\d{2}:\d{2}:\d{2}\.\d{3})\s*>\s*)?(?:(\d{1,3})\((\d{1,5})\):|\[(\d{1,3})-(\d{1,5})\])\s*(\[flight\]\s*)?(.+?)\s*$/;
const HEALTH_RE = /^\[health\]\s*,?\s*(.+)$/;
const HEALTH_FIELDS = [
  "rssi", "avg_rssi", "snr", "avg_snr", "rx", "accepted", "rejected", "invalid",
  "duplicates", "queue", "queue_drops", "relayed", "relay_failures", "pings",
  "ping_failures", "mesh", "mesh_rx_age_ms", "mesh_age_ms",
];

function packetRegex() {
  return new RegExp(PACKET_SOURCE + NEXT_PACKET, "g");
}

export function clockSeconds(value) {
  const [hours, minutes, seconds] = value.split(":");
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

export function parsePackets(raw) {
  if (!raw.includes(",") && raw.trim()) {
    const packet = decodeRow(raw.trim());
    return packet ? { packets: [packet], rejected: [] } : { packets: [], rejected: [raw.trim()] };
  }
  if (raw.trim().startsWith("@mesh,")) {
    const fields = raw.trim().split(",");
    const sender = Number(fields[1]);
    const sequence = Number(fields[2]);
    const kind = fields[3];
    const expected = { gps: 9, baro: 8, state: 7, ground: 9, assignment: 7 }[kind];
    const values = fields.slice(4).map(Number);
    let packet = null;
    if (fields.length === expected && fields.slice(1).every((field) => field.trim() !== "") &&
        Number.isInteger(sender) && sender >= 0 && sender <= 15 &&
        Number.isInteger(sequence) && sequence >= 0 && sequence <= 65535 &&
        values.every(Number.isFinite)) {
      const common = { kind, sender, sequence, timestamp: null, raw: raw.trim(),
        rssi: values.at(-2), snr: values.at(-1), flags: null, sats: null };
      if (kind === "gps" || kind === "ground") {
        const [lat, lon, alt] = values;
        if (lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)
          packet = { ...common, lat, lon, alt };
      } else if (kind === "baro") {
        packet = { ...common, baroAltitude: values[0], verticalVelocity: values[1] };
      } else if (kind === "assignment" && sender === 1 &&
                 Number.isInteger(values[0]) && values[0] >= 2 && values[0] <= 15) {
        packet = { ...common, assignedId: values[0] };
      } else if (kind === "state" && STAGES.has(values[0])) {
        packet = { ...common, stage: values[0] };
      }
    }
    return packet ? { packets: [packet], rejected: [] } : { packets: [], rejected: [raw.trim()] };
  }
  const meshMatch = raw.trim().match(MESH_PACKET_RE);
  if (meshMatch) {
    const [, timestamp, oldSender, oldSequence, newSender, newSequence, flightMarker, payloadText] = meshMatch;
    const senderText = oldSender ?? newSender;
    const sequenceText = oldSequence ?? newSequence;
    const sender = Number(senderText);
    const sequence = Number(sequenceText);
    const fields = payloadText.split(",").map((field) => field.trim());
    let packet = null;

    if (!flightMarker && fields.length === 3) {
      const [lat, lon, alt] = fields.map(Number);
      packet = {
        kind: "ground", sender, sequence, timestamp: timestamp || null,
        lat, lon, alt, stage: null, flags: null, rssi: null, sats: null, raw: meshMatch[0],
      };
    } else if (fields.length === 5) {
      const [stage, flags, lat, lon, alt] = fields;
      packet = {
        kind: "flight", sender, sequence, timestamp: timestamp || null,
        stage: Number(stage), flags, lat: Number(lat), lon: Number(lon), alt: Number(alt),
        rssi: null, sats: null, faultEncoding: "registry", raw: meshMatch[0],
      };
    }

    const valid = packet && sender >= 0 && sender <= 15 && sequence >= 0 && sequence <= 65535 &&
      Number.isFinite(packet.lat) && packet.lat >= -90 && packet.lat <= 90 &&
      Number.isFinite(packet.lon) && packet.lon >= -180 && packet.lon <= 180 &&
      Number.isFinite(packet.alt) && (packet.kind === "ground" || !(packet.lat === 0 && packet.lon === 0)) &&
      (packet.kind === "ground" || STAGES.has(packet.stage));
    return valid ? { packets: [packet], rejected: [] } : { packets: [], rejected: [raw.trim()] };
  }

  const packets = [];
  const rejected = [];
  const regex = packetRegex();
  let consumed = 0;
  let match;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > consumed && raw.slice(consumed, match.index).trim()) {
      rejected.push(raw.slice(consumed, match.index).trim());
    }
    consumed = regex.lastIndex;
    const [, timestamp, stage, flags, lat, lon, alt, rssi, sats] = match;
    const packet = {
      kind: "flight",
      sender: null,
      sequence: null,
      timestamp: timestamp || null,
      stage: Number(stage),
      flags,
      lat: Number(lat),
      lon: Number(lon),
      alt: Number(alt),
      rssi: Number(rssi),
      sats: Number(sats),
      faultEncoding: "uint32",
      raw: match[0],
    };

    if (
      !STAGES.has(packet.stage) ||
      !Number.isFinite(packet.lat) || packet.lat < -90 || packet.lat > 90 ||
      !Number.isFinite(packet.lon) || packet.lon < -180 || packet.lon > 180 ||
      !Number.isFinite(packet.alt) ||
      packet.sats < 0 || packet.sats > 255 ||
      (packet.lat === 0 && packet.lon === 0)
    ) {
      rejected.push(match[0]);
    } else {
      packets.push(packet);
    }
  }

  if (consumed < raw.length && raw.slice(consumed).trim()) {
    rejected.push(raw.slice(consumed).trim());
  }
  return { packets, rejected };
}

export function parseHealthLine(raw, receivedAt = new Date()) {
  const match = raw.trim().match(HEALTH_RE);
  if (!match) return null;
  const health = { receivedAt: receivedAt.toISOString() };
  const parseValue = (value) => /^-?\d+$/.test(value) ? Number(value) : value;

  if (match[1].includes("=")) {
    for (const field of match[1].matchAll(/([a-z_]+)=([^\s]+)/g)) {
      health[field[1]] = parseValue(field[2]);
    }
  } else {
    const values = match[1].split(",").map((value) => value.trim());
    if (values.length !== HEALTH_FIELDS.length) return null;
    HEALTH_FIELDS.forEach((field, index) => {
      health[field] = parseValue(values[index]);
    });
  }
  return health;
}

export class MeshNetwork {
  constructor() {
    this.nodes = new Map();
    this.health = null;
  }

  observe(packet, receivedAt = new Date()) {
    if (packet.sender === null || packet.sender === undefined) return null;
    const node = this.nodes.get(packet.sender) || {
      id: packet.sender,
      kind: packet.kind,
      packets: 0,
      uniquePackets: 0,
      duplicates: 0,
      missedPackets: 0,
      lastSequence: null,
      lastSeen: null,
      position: null,
    };
    if (packet.kind !== "sensor") node.kind = packet.kind === "ground" || packet.kind === "assignment" ? "ground" : "flight";
    node.packets += 1;
    let duplicate = false;
    if (packet.sequence == null) {
      node.uniquePackets += 1;
    } else if (node.lastSequence === null) {
      node.uniquePackets += 1;
      node.lastSequence = packet.sequence;
    } else {
      const forward = (packet.sequence - node.lastSequence + 65536) % 65536;
      if (forward === 0 || forward > 32768) {
        node.duplicates += 1;
        duplicate = true;
      } else {
        node.uniquePackets += 1;
        node.missedPackets += Math.max(0, forward - 1);
        node.lastSequence = packet.sequence;
      }
    }
    node.lastSeen = receivedAt.toISOString();
    if (!duplicate && packet.kind === "assignment") {
      const assigned = this.nodes.get(packet.assignedId);
      if (assigned) assigned.lastSequence = null;
    }
    if (!duplicate && packet.kind === "state") node.stage = packet.stage;
    if (!duplicate && packet.kind === "baro") node.baro = { altitude: packet.baroAltitude, velocity: packet.verticalVelocity };
    if (!duplicate && packet.kind === "gps") {
      node.gps = { lat: packet.lat, lon: packet.lon, alt: packet.alt };
      node.lastFix = packet.lat || packet.lon ? receivedAt.getTime() : null;
    }
    if (!duplicate && packet.lat !== undefined && (packet.lat !== 0 || packet.lon !== 0)) {
      node.position = { lat: packet.lat, lon: packet.lon, alt: packet.alt };
    }
    this.nodes.set(packet.sender, node);
    const flight = !duplicate && node.gps && (packet.kind === "gps" || packet.kind === "state")
      ? { kind: "flight", sender: packet.sender, sequence: packet.sequence,
        timestamp: packet.timestamp, stage: node.stage ?? 255, flags: null,
        ...node.gps, ...(packet.data ? { structId: packet.structId } : {}), rssi: packet.rssi, sats: null, raw: packet.raw }
      : null;
    return { node, duplicate, flight };
  }

  updateHealth(health) {
    this.health = health;
  }

  snapshot() {
    return [...this.nodes.values()].sort((a, b) => a.id - b.id);
  }
}

export class PacketFramer {
  constructor({ maxBuffer = 8192 } = {}) {
    this.buffer = "";
    this.maxBuffer = maxBuffer;
  }

  push(text) {
    this.buffer += text.replace(/\r\n?/g, "\n");
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() || "";
    const rejected = [];

    if (this.buffer.length > this.maxBuffer) {
      rejected.push(this.buffer.slice(0, -512));
      this.buffer = this.buffer.slice(-512);
    }
    return { lines: lines.filter((line) => line.trim()), rejected };
  }

  flush() {
    const tail = this.buffer;
    this.buffer = "";
    return tail;
  }
}

export function offsetLocation(lat, lon, northM, eastM) {
  return {
    lat: lat + (northM / EARTH_RADIUS_M) * (180 / Math.PI),
    lon: lon + (eastM / (EARTH_RADIUS_M * Math.cos(lat * Math.PI / 180))) * (180 / Math.PI),
  };
}

export function distanceMetres(a, b) {
  const lat1 = a.lat * Math.PI / 180;
  const lat2 = b.lat * Math.PI / 180;
  const dLat = lat2 - lat1;
  const dLon = (b.lon - a.lon) * Math.PI / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function bearingDegrees(a, b) {
  const lat1 = a.lat * Math.PI / 180;
  const lat2 = b.lat * Math.PI / 180;
  const dLon = (b.lon - a.lon) * Math.PI / 180;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

export class FlightTrack {
  constructor(limit = 10000) {
    this.limit = limit;
    this.points = [];
    this.groundAltitude = null;
    this.launched = false;
    this.launchTime = null;
    this.velocity = { north: 0, east: 0, vertical: 0, speed: 0 };
  }

  add(packet, receivedAt = new Date()) {
    const timestamp = packet.timestamp || receivedAt.toISOString().slice(11, 23);
    const point = {
      ...packet,
      timestamp,
      elapsed: packet.timestamp ? clockSeconds(packet.timestamp) : receivedAt.getTime() / 1000,
      receivedAt: receivedAt.toISOString(),
    };
    if (this.groundAltitude === null) this.groundAltitude = point.alt;
    this.points.push(point);
    if (this.points.length > this.limit) this.points.shift();
    this.#updateVelocity();
    return point;
  }

  #updateVelocity() {
    if (this.points.length < 2) return;
    const newest = this.points.at(-1);
    const oldest = this.points.at(-Math.min(5, this.points.length));
    let dt = newest.elapsed - oldest.elapsed;
    if (dt < 0) dt += 86400;
    if (dt <= 0) return;
    const north = (newest.lat - oldest.lat) * Math.PI / 180 * EARTH_RADIUS_M;
    const east = (newest.lon - oldest.lon) * Math.PI / 180 * EARTH_RADIUS_M * Math.cos(newest.lat * Math.PI / 180);
    const vertical = (newest.alt - oldest.alt) / dt;
    this.velocity = {
      north: north / dt,
      east: east / dt,
      vertical,
      speed: Math.hypot(north / dt, east / dt, vertical),
    };
    if (!this.launched && this.points.length >= 4 && newest.alt - this.groundAltitude >= 15 && vertical >= 5) {
      this.launched = true;
      this.launchTime = newest.timestamp;
    }
  }

  prediction() {
    if (!this.launched || !this.points.length) return [];
    const last = this.points.at(-1);
    const result = [];
    for (let second = 1; second <= 120; second += 1) {
      const alt = last.alt + this.velocity.vertical * second - 0.5 * GRAVITY_M_S2 * second ** 2;
      if (alt <= this.groundAltitude) break;
      result.push({
        ...offsetLocation(last.lat, last.lon, this.velocity.north * second, this.velocity.east * second),
        alt,
        second,
      });
    }
    return result;
  }
}
