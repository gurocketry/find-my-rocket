import L from "leaflet";
import { Vector3 } from "three";

export function addTiles(map) {
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom:19, attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
  }).addTo(map);
}

// The map is centred on impact, so GPS corrections move the entire ground plane.
export function groundMap(host, impact, extent) {
  const layer = document.createElement("div");
  layer.className = "ground";
  host.prepend(layer);
  const map = L.map(layer, { keyboard:false, zoomControl:false, attributionControl:false, fadeAnimation:false, zoomAnimation:false });
  addTiles(map);
  let last;
  function draw(camera, w, h, landing) {
    const circumference = 2*Math.PI*6371000*Math.max(.001,Math.cos(landing.lat*Math.PI/180));
    const zoom = Math.max(0,Math.min(19,Math.round(Math.log2(circumference/(extent*.85)))));
    const metres = circumference/(256*2**zoom);
    if (last?.lat !== landing.lat || last?.lon !== landing.lon) {
      map.setView(landing, zoom, { animate:false });
      last = landing;
    }
    // Project east and south basis vectors with the same orthographic camera as the rocket.
    const project = (x,y) => {
      const p = new Vector3(impact.x+x,impact.y+y,0).project(camera);
      return [(1+p.x)*w/2,(1-p.y)*h/2];
    };
    const [x,y] = project(0,0), [a,b] = project(metres,0), [c,d] = project(0,-metres);
    layer.style.transform = `translate(${x}px,${y}px) matrix(${a-x},${b-y},${c-x},${d-y},0,0) translate(-50%,-50%)`;
  }
  return { draw, dispose() { map.remove(); layer.remove(); } };
}
