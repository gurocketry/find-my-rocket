import { useEffect, useMemo, useState } from "react";
import { SlidersHorizontal, Pause, Play, Minimize, Maximize } from "lucide-react";
import { useTracker } from "../tracker/TrackerContext.jsx";
import { altitude, velocity, channels, liveSeries, loadLayout, replay, sampleAt } from "../dashboard.js";
import { ReplayBar } from "../components/ReplayBar.jsx";
import { Plot } from "../components/Plot.jsx";
import { LayoutEditor } from "../components/LayoutEditor.jsx";
import { MapView } from "./MapView.jsx";

import { STAGES } from "../telemetry.js";

function readSettings() {
  try { return JSON.parse(localStorage.getItem("graph-layouts")) || {}; }
  catch { return {}; }
}

export function DataView({ preset }) {
  const { status, point, trackPoints, streams, mesh } = useTracker();
  const [settings, configure] = useState(readSettings);
  const [editing, setEditing] = useState(false);
  const [selected, select] = useState("");
  const [snapshot, hold] = useState(null);
  const [allowReplay, changeMode] = useState(false);
  useEffect(() => { if (status.connected) changeMode(false); }, [status.connected]);
  const [windowSize, setWindowSize] = useState(60);
  const [focus, setFocus] = useState(null);
  const [immersive, setImmersive] = useState(false);
  const [hover, inspect] = useState(null);
  const [playhead, seek] = useState(60);
  const [now, tick] = useState(Date.now() / 1000);
  const recovery = preset === "Recovery";
  const tracking = preset === "Tracking";
  const sources = new Map(Object.values(streams).map(s => [String(s.sender), s.source]));
  if (point && !sources.has(String(point.sender))) sources.set(String(point.sender), "Flight");
  const preview = !recovery && !status.connected && !sources.size && allowReplay;
  const sender = recovery && point ? String(point.sender)
    : sources.has(selected) ? selected : point ? String(point.sender) : sources.keys().next().value;
  const frozen = snapshot && snapshot.sender === sender && snapshot.preset === preset && sources.size ? snapshot : null;
  const layout = useMemo(() => loadLayout(preset, settings[preset], frozen?.streams ?? streams, sender),
    [preset, settings, frozen, streams, sender]);
  const visible = focus && layout.includes(focus) ? [focus] : layout;
  const latest = Math.max(now, ...Object.values(streams).map(s => s.samples.at(-1).time), Date.parse(point?.receivedAt) / 1000 || 0);
  const end = preview ? 60 : frozen?.end ?? latest;
  const plotStreams = frozen?.streams ?? streams;
  const plotPoints = frozen?.trackPoints ?? trackPoints;
  const estimate = plotStreams[sender + "/" + channels.get(altitude).id];
  const peak = useMemo(() => {
    if (estimate) return estimate.peaks.altitude_m;
    if (!plotPoints.length || String(plotPoints.at(-1).sender) !== sender) return null;
    return Math.max(...plotPoints.map(p => p.alt));
  }, [estimate, plotPoints, sender]);
  const start = preview ? 0 : end - windowSize;
  const cursor = hover ?? (preview ? playhead : null);
  const node = mesh.nodes.find(n => String(n.id) === sender);
  const stage = preview ? sampleAt(replay["StateChanged.state"], cursor)?.v
    : node?.stage ?? (sender === String(point?.sender) ? point?.stage : null);
  useEffect(() => {
    setFocus(null); inspect(null); hold(null);
  }, [preset, preview, sender, status.connected]);
  useEffect(() => {
    if (preview || !status.connected) return;
    const timer = setInterval(() => tick(Date.now() / 1000), 1000);
    return () => clearInterval(timer);
  }, [preview, status.connected]);
  useEffect(() => {
    const escape = e => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      if (focus) setFocus(null);
      else setImmersive(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [focus]);
  const series = useMemo(() => Object.fromEntries(layout.map(key => {
    if (preview) return [key, replay[key] || []];
    const data = liveSeries(channels.get(key), sender, plotStreams, plotPoints);
    return [key, data.filter(sample => sample.t >= start && sample.t <= end)];
  })), [layout, preview, plotStreams, plotPoints, sender, start, end]);
  function save(keys) {
    const next = { ...settings, [preset]: keys };
    if (!keys) delete next[preset];
    localStorage.setItem("graph-layouts", JSON.stringify(next));
    configure(next); setEditing(false); setFocus(null);
  }
  const readout = preset === "Readouts" && !focus;
  const showMap = (recovery || tracking) && !preview && !focus && !immersive && (!point || sender === String(point.sender));
  return <section className={"deck" + (immersive ? " immersive" : "")}>
    <div className="controls">
      {!preview && !sources.size && <span className="phase">{status.connected ? "Listening" : "Offline"}</span>}
      {!recovery && sources.size > 1 && <select aria-label="Telemetry source" value={sender} onChange={e => select(e.target.value)}>
        {[...sources].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>}
      {!preview && !recovery && !status.connected && !sources.size && <button onClick={() => changeMode(true)}>Replay Astra</button>}
      {stage != null && <span className="phase">{STAGES.get(stage) || "State " + stage}</span>}
      {!preview && peak != null && <span className="session">{stage === 3 || stage === 4 ? "Apogee" : "Max"} {peak.toFixed(1)} m</span>}
      <div className="control-end">
        {!preview && !!sources.size && <button className={frozen ? "held" : ""} aria-label={frozen ? "Resume graphs" : "Pause graphs"}
          onClick={() => hold(frozen ? null : { streams, trackPoints, end, preset, sender })}>
          {frozen ? <><Play />Held</> : <Pause />}
        </button>}
        {!preview && !!sources.size && <select aria-label="Graph window" value={windowSize} onChange={e => setWindowSize(+e.target.value)}>
          {[10,30,60,120,300].map(n => <option key={n} value={n}>{n} s</option>)}
        </select>}
        <button title="Edit graphs" aria-label="Edit graphs" onClick={() => setEditing(true)}><SlidersHorizontal /></button>
        <button title="Focus mode" aria-label="Focus mode" aria-pressed={immersive} onClick={() => setImmersive(!immersive)}>{immersive ? <Minimize /> : <Maximize />}</button>
      </div>
    </div>
    <div className={showMap ? (tracking ? "tracking" : "recovery") : "graphics"}>
      {showMap && <div className="geo"><MapView /></div>}
      <div className={readout ? "plots readouts" : "plots"} data-count={visible.length} key={preset}>
        {visible.map(key => {
          const channel = channels.get(key);
          const gpsFallback = !preview && !plotStreams[sender + "/" + channel.id] && [altitude, velocity].includes(key) && series[key].length;
          return <Plot readout={readout} key={key} channel={channel} samples={series[key]} start={start} end={end}
            index={layout.indexOf(key)} cursor={cursor} inspect={inspect} source={gpsFallback ? "GPS" : null}
            expanded={focus === key} toggle={() => { setFocus(focus === key ? null : key); inspect(null); }} />;
        })}
      </div>
    </div>
    {preview && <ReplayBar playhead={playhead} seek={seek} cursor={cursor} exit={() => changeMode(false)} />}
    {editing && <LayoutEditor preset={preset} layout={layout} close={() => setEditing(false)} save={save}
      available={c => preview ? !!replay[c.key] : !!streams[sender + "/" + c.id]} />}
  </section>;
}
