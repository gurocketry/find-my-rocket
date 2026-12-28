import { useEffect, useRef, useState } from "react";
import { useTracker } from "../tracker/TrackerContext.jsx";

export function ManualLocationDialog({ open, onClose, rocket = false }) {
  const dialog = useRef(null);
  const { userLocation, useManualLocation, target, setManualTarget } = useTracker();
  const position = rocket ? target : userLocation;
  const [error, setError] = useState("");
  useEffect(() => { if (open) dialog.current?.showModal(); else dialog.current?.close(); }, [open]);
  const submit = (event) => {
    event.preventDefault();
    try {
      const lat = Number(event.currentTarget.latitude.value);
      const lon = Number(event.currentTarget.longitude.value);
      if (rocket) setManualTarget({ lat, lon, manual: true });
      else useManualLocation(lat, lon);
      setError("");
      onClose();
    }
    catch (nextError) { setError(nextError.message); }
  };
  return <dialog ref={dialog} className="dialog" onClose={onClose}>
    <form onSubmit={submit}>
      <p className="eyebrow">{rocket ? "ROCKET" : "YOUR POSITION"}</p><h2>Enter coordinates</h2>
      <p className="supporting">{rocket ? "Used until the next rocket fix or page reload." : "Shared with the connected board every 10 seconds."}</p>
      <div className="field-grid">
        <label>Latitude<input name="latitude" type="number" min="-90" max="90" step="any" defaultValue={position?.lat} placeholder="55.870758" required /></label>
        <label>Longitude<input name="longitude" type="number" min="-180" max="180" step="any" defaultValue={position?.lon} placeholder="-4.286921" required /></label>
      </div>
      <p className="form-error" role="alert">{error}</p>
      <div className="button-row end"><button type="button" onClick={onClose}>Cancel</button><button className="primary">Use coordinates</button></div>
    </form>
  </dialog>;
}
