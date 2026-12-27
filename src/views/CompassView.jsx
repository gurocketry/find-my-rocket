import { useEffect, useState } from "react";
import { Compass, Crosshair, LocateFixed, Pencil, Rocket } from "lucide-react";
import { ManualLocationDialog } from "../components/ManualLocationDialog.jsx";
import { useTracker } from "../tracker/TrackerContext.jsx";
import { cardinal, formatDistance } from "../tracker/formatters.js";
import { fixAge, guidance } from "../recovery.js";

const degrees = angle => Math.round(angle) % 360 + "°";
const coordinates = p => p.lat.toFixed(6) + ", " + p.lon.toFixed(6);

function Dial({ heading, turn }) {
  return <svg className="dial" viewBox="-160 -160 320 320" role="img" aria-label="Direction to rocket">
    <circle r="155" fill="var(--panel)" stroke="var(--line)" />
    <g transform={`rotate(${-(heading ?? 0)})`}>
      {Array.from({ length: 72 }, (_, i) => <path key={i} transform={`rotate(${5*i})`}
        d={i % 9 ? "M0 -146v6" : "M0 -146v15"} stroke={i % 3 ? "#515d6d" : "#c5ccd4"} strokeWidth="2" />)}
      {["N","E","S","W"].map((letter, i) => <text key={letter} textAnchor="middle" y="6"
        transform={`rotate(${90*i}) translate(0 -112) rotate(${-90*i + (heading ?? 0)})`}
        fill={i ? "var(--muted)" : "#ff8274"} fontSize="19" fontWeight="600">{letter}</text>)}
    </g>
    {turn == null ? <circle r="5" fill="var(--muted)" /> : <g transform={`rotate(${turn})`}>
      <path d="M0 -94 36 40 0 19 -36 40Z" fill="var(--accent)" />
      <path d="M0 -94 0 19 36 40Z" fill="#d49010" />
    </g>}
    {heading != null && <path d="M-6 -159H6L0 -149Z" fill="white" />}
  </svg>;
}

export function FixLabel() {
  const { target } = useTracker();
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!target) return "No rocket fix";
  if (target.manual) return "Manual target";
  return <span className={target.saved || now - Date.parse(target.receivedAt) > 15000 ? "old-fix" : ""}>
    {target.saved ? "Saved" : "Last"} fix · {fixAge(target.receivedAt, now)}
  </span>;
}

export function CompassView({ landing }) {
  const { target: measured, userLocation, heading, locating, compassEnabled, useDeviceLocation, enableCompass, status, setManualTarget } = useTracker();
  const [edit, setEdit] = useState(null);
  const target = landing ?? measured;
  const { distance, bearing, turn } = guidance(userLocation, target, heading);
  const relative = heading != null;
  const accuracy = userLocation?.accuracy;
  const error = /compass|location unavailable|location is not available/i.test(status.detail);
  return <section className="finder">
    <div className="instrument">
      <div className="reference">{relative ? "Heading " + degrees(heading) : "North up"}</div>
      <Dial heading={heading} turn={turn} />
      <div className="direction">{turn == null ? distance < 1 ? "At target" : "Waiting for positions"
        : !relative ? "Align N with north" : Math.abs(turn) < 5 ? "Straight ahead"
        : `Turn ${Math.round(Math.abs(turn))}° ${turn < 0 ? "left" : "right"}`}</div>
    </div>
    <div className="fixes">
      <div className="range">
        <div>Distance<strong>{formatDistance(distance ?? null)}</strong></div>
        <div>Bearing<strong>{bearing == null ? "—" : degrees(bearing) + " " + cardinal(bearing)}</strong></div>
      </div>
      <button className="position" disabled={!!landing} onClick={() => setEdit("rocket")}>
        <Rocket /><span>{landing ? "Estimated landing · RocketPy" : <FixLabel />}<strong>{target ? coordinates(target) : "Enter rocket coordinates"}</strong></span>{!landing && <Pencil />}
      </button>
      {target?.manual && <button onClick={() => setManualTarget(null)}>Clear manual target</button>}
      <button className="position" onClick={() => setEdit("user")}>
        <Crosshair /><span>Your position {accuracy != null ? "±" + Math.round(accuracy) + " m" : userLocation ? "· Manual" : ""}
          <strong>{userLocation ? coordinates(userLocation) : "Enter your coordinates"}</strong></span><Pencil />
      </button>
      <div className="position-actions">
        <button className={userLocation ? "" : "primary"} disabled={locating || userLocation?.source === "gps"} onClick={useDeviceLocation}>
          <LocateFixed />{locating ? "Locating…" : userLocation?.source === "gps" ? "GPS on" : "Use GPS"}
        </button>
        <button disabled={compassEnabled} onClick={enableCompass}><Compass />{relative ? "Compass on" : compassEnabled ? "North up" : "Enable compass"}</button>
      </div>
      {error && <small role="status">{status.detail}</small>}
      {edit && <ManualLocationDialog open rocket={edit === "rocket"} onClose={() => setEdit(null)} />}
    </div>
  </section>;
}
