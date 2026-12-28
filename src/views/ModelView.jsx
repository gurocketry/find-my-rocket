import { useMemo, useState } from "react";
import { FileUp, Timer } from "lucide-react";
import { useTracker } from "../tracker/TrackerContext.jsx";
import { RocketScene } from "../components/RocketScene.jsx";
import { ReplayBar } from "../components/ReplayBar.jsx";
import { forecast, startFlight } from "../flightModel.js";


function coordinates(p) {
  return p.lat.toFixed(5) + ", " + p.lon.toFixed(5);
}

export function ModelSettings() {
  const { model, point, mesh } = useTracker();
  const { profile, run, start, stop, replace, bundled } = model;
  const [sender, select] = useState(point ? point.sender : 1);
  const ids = new Set([1,2,...mesh.nodes.filter(n => n.kind !== "ground").map(n => n.id)]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function simulate() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rocketpy", { method:"POST", headers:{ "x-flight-model":"latest" } });
      if (!response.ok) throw Error(await response.text());
      replace(await response.json(), response.headers.get("x-flight-model"));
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
    {model.worker && <p>Live RocketPy ready</p>}
    {!bundled && <div className="model-actions">
        {run ? <><span>Sender {run.sender ?? "legacy"}</span><button onClick={stop}>Reset model</button></> : <>

          <select aria-label="Model sender" value={String(sender)} onChange={e => select(e.target.value === "null" ? null : Number(e.target.value))}>
            {[...ids].map(id => <option key={id} value={id}>Node {id}</option>)}<option value="null">Legacy</option>
          </select>
          <button title="Start model clock on burn packet" onClick={() => start(sender,true)}>Auto start</button>
        </>}
        {(!run || run.armed) && <button className="primary" onClick={() => start(run ? run.sender : sender,false)}><Timer />T+0</button>}
      </div>}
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
  const { model } = useTracker();
  const { profile, estimate, run, duration } = model;
  const [elapsed, seek] = useState(model.bundled ? 8 : 0);
  const sample = useMemo(() => estimate ?? forecast(profile, startFlight(profile, 1, 0), run ? 0 : elapsed), [profile, run, elapsed, estimate]);
  const { row, current, landing, remaining } = sample;
  const [t,,,alt,vz] = row;
  const path = run?.solution ?? profile;
  const phase = !remaining ? "Touchdown" : !t ? "Pad" : t < profile.burn ? "Burn" :
    t < path.apogee ? "Coast" : path.deploy != null && t >= path.deploy ? "Parachute" : "Descent";
  return <section className="model-view">
    <RocketScene profile={profile} solution={run?.solution} history={run?.history} row={row} landing={landing} />
    <div className="flight-readout">
      <span className="badge">{run?.armed ? "Waiting for burn" : run?.landed ? "Landed" : estimate ? "Estimate" : "Simulation"} · {phase}</span>
      <div><strong>{Math.round(alt)}</strong> m above pad　{!run?.landed && vz.toFixed(1) + " m/s"}</div>
      {run && <small>T+{(run.landedAt ?? t).toFixed(1)} s · {model.source}{!run.landed && run.worker && !run.fix ? " · No GPS" : !run.landed && run.fix && " · GPS " + Math.max(0, Math.floor(model.elapsed-run.fix.t)) + " s ago"}</small>}
    </div>
    <details className="landing">
      <summary>{remaining ? "Landing in " + Math.ceil(remaining) + " s" : "Landing position"}</summary>
      <div>Landing　{coordinates(landing)}</div>
      <div>Current　{coordinates(current)}</div>
      {run?.inputs && <>
        <div>Last solve · {run.solved.toFixed(1)} s after launch</div>
        <div>Position · {run.inputs.horizontal}</div>
        <div>Height · {run.inputs.altitude}</div>
        <div>Vertical speed · {run.inputs.velocity}</div>
        {run.spread != null && <div>Last {run.impacts.length} predictions · {Math.ceil(run.spread)} m spread</div>}
      </>}
      <div>{path.ground == null ? "Assumes level ground" : "Terrain · " + Math.round(path.ground) + " m relative to pad"}</div>
      <small>{profile.name} · {profile.site}</small>
    </details>
    {!run && <ReplayBar duration={duration} cursor={elapsed} playhead={elapsed} seek={seek} />}
  </section>;
}
