import example from "./example-telemetry.json" with { type: "json" };

// Vite discovers the optional local registry at build time. Node tests use the example.
const local = import.meta.env ? import.meta.glob("./telemetry.json", { eager: true, import: "default" }) : {};
const schema = local["./telemetry.json"] ?? example;

function flatten(fields, prefix = "") {
  return fields.flatMap((field) => {
    const path = prefix + field.name;
    if (field.fields) return flatten(field.fields, path + ".");
    if (!field.count) return [{ ...field, path }];
    return Array.from({ length: field.count }, (_, i) => ({
      ...field, path: `${path}[${i}]`, label: `${field.label || field.name} [${i}]`,
    }));
  });
}

export const messages = new Map(Object.entries(schema.messages).map(([id, message]) => [
  Number(id), { type: message.type, fields: flatten(message.fields) },
]));

function valid(value, type) {
  if (!Number.isFinite(value)) return false;
  if (type === "float64") return true;
  if (type === "float32") return Number.isFinite(Math.fround(value));
  const integer = /^(u?)int(8|16|32)$/.exec(type);
  if (!integer || !Number.isInteger(value)) return false;
  const range = 2 ** Number(integer[2]);
  return integer[1] ? value >= 0 && value < range : value >= -range / 2 && value < range / 2;
}

export function decodeRow(raw) {
  const tokens = raw.split(/\s+/);
  if (!tokens.every((s) => /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(s))) return null;
  const [sender, structId, ...values] = tokens.map(Number);
  const message = messages.get(structId);
  if (!valid(sender, "uint8") || !message || values.length !== message.fields.length) return null;
  const data = {};
  for (const [i, field] of message.fields.entries()) {
    if (!valid(values[i], field.type)) return null;
    data[field.path] = values[i];
  }

  // Only the recovery map and flight tracker need message-specific semantics.
  const packet = { sender, structId, data, raw, sequence: null, timestamp: null, kind: "sensor" };
  switch (message.type) {
    case "GPSReading": {
      const lat = data["location.latitude"], lon = data["location.longitude"];
      if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
      return { ...packet, kind: schema.sources[sender] ? "gps" : "ground", lat, lon, alt: data["location.altitude_m"] };
    }
    case "StateChanged": return { ...packet, kind: "state", stage: data.state };
    case "BarometerEstimate": return { ...packet, kind: "baro", baroAltitude: data.altitude_m, verticalVelocity: data.vertical_velocity_mps };
    case "GroundStationAssignment": return { ...packet, kind: "assignment", assignedId: data.assigned_id };
    default: return packet;
  }
}

export function appendSample(streams, { sender, structId, data }, time = Date.now() / 1000) {
  const key = `${sender}/${structId}`;
  const source = schema.sources[sender] || `Node ${sender}`;
  const samples = [...(streams[key]?.samples || []).slice(-599), { ...data, time }];
  const message = messages.get(structId);
  const peaks = { ...streams[key]?.peaks };
  for (const { path } of message.fields) peaks[path] = Math.max(peaks[path] ?? -Infinity, data[path]);
  return { ...streams, [key]: { key, sender, source, ...message, samples, peaks } };
}

export function deviceStatuses(streams) {
  return Object.values(streams).flatMap(({ source, sender, type, fields, samples }) => {
    const field = fields.find((f) => f.name === "status" && f.values);
    if (!field) return [];
    const code = samples.at(-1)[field.path];
    const status = field.values[code] ?? `unknown status ${code}`;
    return [{ sender, type, name: source + " · " + type.replace(/Status$/, ""), code, status, fault: status !== "ready" }];
  });
}
