import { useEffect, useState } from "react";
import { Activity, Antenna, ClipboardCheck, Compass, Download, Ellipsis, HeartPulse, Box, NotebookText } from "lucide-react";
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

const pages = { Pad: ClipboardCheck, Flight: Activity, "3D": Box, Recovery: Compass };
const layouts = ["Tracking", "Action", "Readouts", "Motion", "Sensors", "Recovery"];

export function AppShell() {
  const { status, faults, devices, mesh, rejectedCount, target } = useTracker();
  const [page, navigate] = useState(() => {
    const last = localStorage.getItem("tracker-page");
    if (last === "Map" || last === "Compass") return "Recovery";
    return Object.hasOwn(pages, last) ? last : "Pad";
  });
  const [preset, choose] = useState(() => {
    const last = localStorage.getItem("flight-view");
    return layouts.includes(last) ? last : "Tracking";
  });
  const [panel, open] = useState(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const [install, setInstall] = useState(null);
  useEffect(() => {
    if (status.connected) open(null);
  }, [status.connected]);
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
      {Object.entries(pages).map(([name, Icon]) => <button key={name} aria-current={page === name ? "page" : undefined}
        onClick={() => { navigate(name); localStorage.setItem("tracker-page", name); }}><Icon />{name}</button>)}
    </nav>
    <div className="workspace">
      <header className="mast">
        {page === "Flight" ? <select aria-label="Flight layout" value={preset} onChange={e => {
          choose(e.target.value);
          localStorage.setItem("flight-view", e.target.value);
        }}>{layouts.map(name => <option key={name}>{name}</option>)}</select> : <h1>{page === "Pad" ? "Preflight" : page}</h1>}
        <StatusToolbar />
        <button title="More tools" aria-label="More tools" popoverTarget="tools"><Ellipsis />{!!faults.length && <b>{faults.length}</b>}</button>
        <div id="tools" popover="auto" onClick={e => e.currentTarget.hidePopover()}>
          <button onClick={() => open("Device health")}><HeartPulse />Device health</button>
          <button onClick={() => open("Raw log")}><NotebookText />Raw log</button>
          {install && <button onClick={() => { install.prompt(); setInstall(null); }}><Download />Install offline</button>}
        </div>
        <button className={status.connected ? "connected" : "connect"} title="Receiver settings"
          aria-label={status.connected ? "Connected" : "Connect"} onClick={() => open("Receiver")}>
          <Antenna /><span>{status.connected ? "Connected" : "Connect"}</span>
        </button>
      </header>
      {page === "Pad" && <section className="pad">
        <div>
          <h2>Ground station</h2>
          <SetupView />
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
      {panel === "Receiver" && <SetupView />}
      {panel === "Device health" && <><FaultPanel /><MeshPanel /></>}
      {panel === "Raw log" && <LogPanel />}
    </Panel>}
  </main>;
}
