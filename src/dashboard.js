import { messages } from "./registry.js";
import recording from "./astra.json" with { type: "json" };

export const channels = new Map();
for (const [id, { type, fields }] of messages) {
  for (const field of fields) {
    const key = type + "." + field.path;
    const group = type.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/Reading$/, "").trim();
    const title = field.name === "status" ? group : field.label || field.path;
    channels.set(key, { ...field, key, id, group, title });
  }
}

export const altitude = "BarometerEstimate.altitude_m";
export const velocity = "BarometerEstimate.vertical_velocity_mps";
export const presets = {
  Tracking: [altitude, velocity],
  Action: [altitude, velocity, "AccelerometerReading.x_mss", "GyroscopeReading.x_rads"],
  Readouts: [altitude, velocity, "StateChanged.state", "AccelerometerReading.x_mss"],
  Motion: ["x", "y", "z"].flatMap(axis => [`AccelerometerReading.${axis}_mss`, `GyroscopeReading.${axis}_rads`]),
  Map: [],
  Recovery: ["GPSReading.location.altitude_m", velocity],
  Sensors: ["AccelerometerReading.temperature_c", "BarometerReading.temperature_c", "MagnetometerReading.x", "MagnetometerReading.y"],
};

export const replay = Object.fromEntries(Object.entries(recording).map(([key, values]) => [
  key, values.flatMap((v, i) => v == null ? [] : [{ t: i / 10, v }]),
]));

export function liveSeries(channel, sender, streams, points) {
  const stream = streams[sender + "/" + channel.id];
  if (stream) return stream.samples.map(sample => ({ t: sample.time, v: sample[channel.path] }));
  if (!points.length || String(points.at(-1).sender) !== sender) return [];
  if (![altitude, velocity, "GPSReading.location.altitude_m", "GPSReading.location.latitude", "GPSReading.location.longitude", "StateChanged.state"].includes(channel.key)) return [];
  return points.slice(-600).filter(point => String(point.sender) === sender).map((point, i, rows) => {
    const previous = rows[i - 1];
    const dt = previous && (point.elapsed - previous.elapsed + 86400) % 86400;
    const v = {
      "GPSReading.location.altitude_m": point.alt,
      "GPSReading.location.latitude": point.lat,
      "GPSReading.location.longitude": point.lon,
      "StateChanged.state": point.stage,
      [altitude]: point.alt,
      [velocity]: dt ? (point.alt - previous.alt) / dt : 0,
    }[channel.key];
    return { t: Date.parse(point.receivedAt) / 1000, v };
  }).filter(({ v }) => Number.isFinite(v));
}

export function sampleAt(samples, time) {
  let lo = 0, hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= time) lo = mid + 1;
    else hi = mid;
  }
  return samples[lo - 1];
}

export function loadLayout(name, saved, streams = {}, sender) {
  if (name === "Map") return [];
  if (name === "Sensors" && !saved) {
    const detected = Object.values(streams).filter(s => String(s.sender) === sender)
      .flatMap(s => s.fields.map(field => s.type + "." + field.path));
    if (detected.length) return detected;
  }
  const keys = Array.isArray(saved) ? [...new Set(saved.filter(key => channels.has(key)))] : [];
  return keys.length ? keys : presets[name];
}
