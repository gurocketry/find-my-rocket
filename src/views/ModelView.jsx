import { useMemo, useState } from "react";
import { FileUp, Play, Timer } from "lucide-react";
import { useTracker } from "../tracker/TrackerContext.jsx";
import { RocketScene } from "../components/RocketScene.jsx";
import { ReplayBar } from "../components/ReplayBar.jsx";
import { forecast, startFlight } from "../flightModel.js";
import { MapView } from "./MapView.jsx";

function coordinates(p) {
  return p.lat.toFixed(5) + ", " + p.lon.toFixed(5);
}

export function ModelSettings() {
  const { model } = useTracker();
  const { profile, run, replace, bundled } = model;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function simulate() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rocketpy", { method:"POST", headers:{ "x-flight-model":"latest" } });
      if (!response.ok) throw Error(await response.text());
      replace(await response.json());
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  async function load(e) {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = "";
    try {
      if (file.size > 4e6) throw Error("Select a flight JSON under 4 MB.");
      replace(JSON.parse(await file.text()));
      setError("");
    } catch (err) { setError(err.message); }
  }
  return <div className="data-card">
    <strong>{profile.name} · {profile.motor} {bundled && "· Example"}</strong>
    <p>{profile.site} · {profile.date.split("T")[0]}<br />{coordinates(profile)} · {profile.elevation} m ASL</p>
    {import.meta.env.MODE === "rocketpy" && <button className="primary" disabled={busy || !!run} onClick={simulate}>
      {busy ? "Simulating…" : "Run latest Mission Control setup"}
    </button>}
    <label className="import"><FileUp size={18} />Import RocketPy flight
      <input type="file" accept=".json" disabled={busy || !!run} onChange={load} />
    </label>
    {!bundled && <button disabled={!!run} onClick={() => replace(null)}>Restore example</button>}
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function ModelView() {
  const { model, mesh, point } = useTracker();
  const { run, estimate, start, stop, duration, profile } = model;
  const [sender, select] = useState(point ? point.sender : 1);
  const [elapsed, seek] = useState(0);
  const [preview, previewing] = useState(false);
  const [map, showMap] = useState(false);
  const sample = useMemo(() => forecast(profile, startFlight(profile, sender, 0), elapsed), [profile, sender, elapsed]);
  const display = estimate || sample;
  const [t,,,alt,vz] = display.row;
  const ids = new Set([1,2,...mesh.nodes.filter(n => n.kind !== "ground").map(n => n.id)]);
  const phase = !display.remaining ? "Model touchdown" : t === 0 ? "Pad" : t < profile.burn ? "Burn" :
    t < profile.apogee ? "Coast" : profile.deploy != null && t >= profile.deploy ? "Parachute" : "Descent";
  return <section className="model-view">
    <div className="model-title">
      <strong>{profile.name} · {profile.motor}</strong>
      <span className="badge">{run?.landed ? "Landed" : run?.armed ? "Waiting for burn" : estimate ? "Estimate" : "Simulation"}</span>
      <button onClick={() => showMap(!map)}>{map ? "3D" : "Map"}</button>
    </div>
    <div className="model-content">
      {map ? <div className="geo"><MapView projection={display} /></div> : <RocketScene profile={profile} row={display.row} />}
      <div className="model-data">
        <div>{phase} · T+{t.toFixed(1)} s</div>
        <div className="range">
          <div>Height AGL<strong>{Math.round(alt)} m</strong></div>
          <div>Vertical speed<strong>{vz.toFixed(1)} m/s</strong></div>
        </div>
        <div>Estimated position<strong>{coordinates(display.current)}</strong></div>
        <div>Model landing · {Math.ceil(display.remaining)} s remaining<strong>{coordinates(display.landing)}</strong></div>
        <small>{profile.site} · {profile.date.split("T")[0]}<br />
          {run?.anchor ? "GPS corrected" : "From model origin"}{run?.baro && " · Barometer synced"} · {model.bundled ? "Example profile" : "Single simulation"}
        </small>
      </div>
    </div>
    {preview ? <ReplayBar duration={duration} label="Model" cursor={elapsed} playhead={elapsed} seek={seek}
      exit={() => { previewing(false); seek(0); }} /> :
      <div className="model-actions">
        {run ? <><span>Sender {run.sender ?? "legacy"}</span><button onClick={stop}>Reset model</button></> : <>
          <button onClick={() => previewing(true)}><Play />Preview</button>
          <select aria-label="Model sender" value={String(sender)} onChange={e => select(e.target.value === "null" ? null : Number(e.target.value))}>
            {[...ids].map(id => <option key={id} value={id}>Node {id}</option>)}<option value="null">Legacy</option>
          </select>
          <button title="Start model clock on burn packet" onClick={() => start(sender,true)}>Auto start</button>
        </>}
        {(!run || run.armed) && <button className="primary" onClick={() => start(run ? run.sender : sender,false)}><Timer />T+0</button>}
      </div>}
  </section>;
}
