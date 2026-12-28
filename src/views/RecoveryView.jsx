import { useState } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { CompassView } from "./CompassView.jsx";
import { MapView } from "./MapView.jsx";

export function RecoveryView() {
  const [focus, setFocus] = useState(null);
  function expand(name) {
    return <button className="expand" aria-label={focus ? "Restore split view" : "Expand " + name}
      onClick={() => setFocus(focus ? null : name)}>
      {focus ? <Minimize2 /> : <Maximize2 />}
    </button>;
  }
  return <section className="recovery-view" data-focus={focus}>
    <div className="geo" hidden={focus === "compass"}>
      <MapView compact={!focus} />
      {expand("map")}
    </div>
    <div className="bearing" hidden={focus === "map"}>
      <CompassView />
      {expand("compass")}
    </div>
  </section>;
}
