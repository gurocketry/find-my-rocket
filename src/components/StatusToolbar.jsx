import { useEffect, useState } from "react";
import { useTracker } from "../tracker/TrackerContext.jsx";


export function StatusToolbar() {
  const { point, status, lastPacketAt, devices, mesh } = useTracker();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const age = lastPacketAt ? Math.max(0, Math.floor((now - new Date(lastPacketAt).getTime()) / 1000)) : null;
  const registered = point?.structId != null;
  const gps = registered
    ? devices.find((item) => item.sender === point.sender && item.type === "GPSStatus")
    : devices.find((item) => item.name === "GPS");
  const lastFix = mesh.nodes.find((node) => node.id === point?.sender)?.lastFix;
  const fix = registered
    ? lastFix != null && now - lastFix < 15000 && !gps?.fault
    : !!point && (point.sats != null ? point.sats >= 4 : gps?.code === 1);
  const fresh = status.connected && age !== null && age < 15;
  if (!status.connected && !point) return null;
  return <div className="signal" role="status">
    <span>{status.connected ? age == null ? "Listening" : age + "s ago" : "Disconnected"}</span>
    <span className={fix && fresh ? "good-text" : ""}>{fix && fresh ? "GPS fix" : "No fix"}</span>
  </div>;
}
