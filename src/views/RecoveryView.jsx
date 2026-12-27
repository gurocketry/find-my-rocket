import { useState, useEffect } from "react";
import { CompassView } from "./CompassView.jsx";
import { MapView } from "./MapView.jsx";
import { useTracker } from "../tracker/TrackerContext.jsx";

export function RecoveryView() {
  const { model } = useTracker();
  const [mode, setMode] = useState("Both");
  const [landing, selectLanding] = useState(false);
  useEffect(() => { selectLanding(false); }, [model.run?.start]);
  const estimate = landing ? model.estimate?.landing : null;
  return <section className="recovery-view" data-view={mode}>
    <div className="recovery-options">
      <select aria-label="Recovery layout" value={mode} onChange={e => setMode(e.target.value)}>
        <option value="Both">Map + compass</option><option>Compass</option><option>Map</option>
      </select>
      {model.estimate && <select aria-label="Compass target" value={estimate ? "model" : "fix"}
        onChange={e => selectLanding(e.target.value === "model")}>
        <option value="fix">Rocket fix</option><option value="model">Model landing</option>
      </select>}
    </div>
    <div className="recovery-body">
      {mode !== "Compass" && <div className="geo"><MapView /></div>}
      {mode !== "Map" && <CompassView landing={estimate} />}
    </div>
  </section>;
}
