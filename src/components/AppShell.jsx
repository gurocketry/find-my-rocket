import { useEffect, useState } from "react";
import { Activity, ClipboardCheck, Compass, Download, Orbit } from "lucide-react";
import { useTracker } from "../tracker/TrackerContext.jsx";
import { FaultPanel } from "./FaultPanel.jsx";
import { MeshPanel } from "./MeshPanel.jsx";
import { LogPanel } from "./LogPanel.jsx";
import { Panel } from "./Panel.jsx";
import { SetupView } from "../views/SetupView.jsx";
import { DataView } from "../views/DataView.jsx";
import { FixLabel } from "../views/CompassView.jsx";
import { RecoveryView } from "../views/RecoveryView.jsx";
import { ModelSettings, ModelView } from "../views/ModelView.jsx";
import { StatusToolbar } from "./StatusToolbar.jsx";

const pages = { "3D": [Orbit,"Flight"], Flight: [Activity,"Graphs"], Recovery: [Compass,"Recovery"], Pad: [ClipboardCheck,"Setup"] };
const layouts = ["Tracking", "Action", "Readouts", "Motion", "Sensors", "Recovery"];

export function AppShell() {
  const { faults, devices, mesh, rejectedCount, target } = useTracker();
  const [page, navigate] = useState(() => {
    const last = localStorage.getItem("tracker-page");
    if (last === "Map" || last === "Compass") return "Recovery";
    return Object.hasOwn(pages, last) ? last : "3D";
  });
  const [preset, choose] = useState(() => {
    const last = localStorage.getItem("flight-view");
    return layouts.includes(last) ? last : "Tracking";
  });
  const [panel, open] = useState(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const [install, setInstall] = useState(null);
  useEffect(() => {
    const capture = event => { event.preventDefault(); setInstall(event); };
    window.addEventListener("beforeinstallprompt", capture);
    if ("serviceWorker" in navigator && import.meta.env.PROD) {
      navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready)
        .then(() => setOfflineReady(true)).catch(() => setOfflineReady(false));
    }
    return () => window.removeEventListener("beforeinstallprompt", capture);
  }, []);
  return <main className="console">
    <nav aria-label="Tracker">
      {Object.entries(pages).map(([name, [Icon,label]]) => <button key={name} aria-current={page === name ? "page" : undefined}
        onClick={() => { navigate(name); localStorage.setItem("tracker-page", name); }}><Icon />{label}{name === "Pad" && !!faults.length && <b>{faults.length}</b>}</button>)}
    </nav>
    <div className="workspace">
      {page === "Flight" && <header className="mast">
        <select aria-label="Flight layout" value={preset} onChange={e => {
          choose(e.target.value);
          localStorage.setItem("flight-view", e.target.value);
        }}>{layouts.map(name => <option key={name}>{name}</option>)}</select>
        <StatusToolbar />
      </header>}
      {page === "Pad" && <section className="pad">
        <div>
          <h2>Ground station</h2>
          <SetupView />
          {install && <button onClick={() => { install.prompt(); setInstall(null); }}><Download />Install offline</button>}
          <small className={offlineReady ? "good-text" : ""}>{offlineReady ? "App cached for offline use" : import.meta.env.DEV ? "Development preview · online only" : "Offline cache unconfirmed"}</small>
          <h2>Rocket GPS</h2>
          <div className="data-card"><FixLabel />{target && <p>{target.lat.toFixed(6)}, {target.lon.toFixed(6)}</p>}</div>
        </div>
        <div>
          <h2>RocketPy</h2>
          <ModelSettings />
          <h2>Telemetry</h2>
          <div className="data-card">
            <p>{mesh.nodes.length} nodes · {rejectedCount} rejected packets</p>
            {!devices.length && <p>Waiting for device reports</p>}
            {devices.map(d => <div className="device-row" key={d.name}>{d.name}<b className={d.fault ? "danger-text" : "good-text"}>{d.status}</b></div>)}
            <button onClick={() => open("Device health")}>Mesh details</button>
            <button onClick={() => open("Raw log")}>Raw log</button>
          </div>
        </div>
      </section>}
      {page === "Flight" && <DataView preset={preset} />}
      {page === "3D" && <ModelView />}
      {page === "Recovery" && <RecoveryView />}
    </div>
    {panel && <Panel title={panel} close={() => open(null)}>
      {panel === "Device health" && <><FaultPanel /><MeshPanel /></>}
      {panel === "Raw log" && <LogPanel />}
    </Panel>}
  </main>;
}
