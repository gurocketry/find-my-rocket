import { bearingDegrees, distanceMetres } from "./telemetry.js";

export function absoluteHeading(event, rotation = 0) {
  const { webkitCompassHeading, alpha, absolute, type } = event;
  const heading = Number.isFinite(webkitCompassHeading) && webkitCompassHeading >= 0
    ? webkitCompassHeading
    : (absolute || type === "deviceorientationabsolute") && Number.isFinite(alpha) ? -alpha : null;
  return heading == null ? null : (heading + rotation + 720) % 360;
}

export function guidance(origin, target, heading) {
  if (!origin || !target) return {};
  const distance = distanceMetres(origin, target);
  if (distance < 1) return { distance };
  const bearing = bearingDegrees(origin, target);
  const turn = (bearing - (heading ?? 0) + 540) % 360 - 180;
  return { distance, bearing, turn };
}

export function fixAge(receivedAt, now = Date.now()) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(receivedAt)) / 1000));
  if (seconds < 60) return seconds + "s ago";
  if (seconds < 3600) return Math.floor(seconds / 60) + " min ago";
  if (seconds < 86400) return Math.floor(seconds / 3600) + " h ago";
  return Math.floor(seconds / 86400) + " d ago";
}
