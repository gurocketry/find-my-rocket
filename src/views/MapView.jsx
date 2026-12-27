import { FixLabel } from "./CompassView.jsx";
import { Scan } from "lucide-react";
import { useEffect, useRef } from "react";
import L from "leaflet";
import { useTracker } from "../tracker/TrackerContext.jsx";

const centre = [55.8708, -4.2898];
const icon = (className, html, size) => L.divIcon({ className, html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });

export function MapView({ projection }) {
  const target = useRef(null);
  const mapState = useRef(null);
  const { model, target: point, trackPoints, prediction, groundStations, userLocation } = useTracker();
  const estimate = projection ?? model.estimate;
  useEffect(() => {
    const map = L.map(target.current, { zoomControl: false }).setView(centre, 14);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
    mapState.current = { map, rocket: L.marker(centre, { icon: icon("rocket-marker", "<span>▲</span>", 36), zIndexOffset: 1000 }), user: L.marker(centre, { icon: icon("user-marker", "<span></span>", 22) }), accuracy: L.circle(centre, { radius: 1, color: "#276c43", fillOpacity: .12, weight: 1 }), flown: L.polyline([], { color: "#65dfd4", weight: 4 }).addTo(map), predicted: L.polyline([], { color: "#d8a900", weight: 3, dashArray: "8 10" }).addTo(map), grounds: new Map(), centered: false };
    const state = mapState.current;
    state.modelLine = L.polyline([], { color:"#b8a2ff", weight:3, dashArray:"6 6" }).addTo(map);
    state.estimate = L.circleMarker(centre, { color:"#b8a2ff", radius:6, fillOpacity:1 })
      .bindTooltip("Model position");
    state.landing = L.circleMarker(centre, { color:"#ff9778", radius:9, weight:3 })
      .bindTooltip("Estimated landing", { permanent:true, direction:"top" });
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      const bounds = state.modelLine.getBounds();
      if (bounds.isValid() && map.getSize().x > 0) map.fitBounds(bounds, { padding:[55,55], maxZoom:16 });
    });
    observer.observe(target.current);
    return () => { observer.disconnect(); map.remove(); };
  }, []);
  useEffect(() => {
    const state = mapState.current; if (!state) return;
    if (!point && state.map.hasLayer(state.rocket)) { state.rocket.remove(); state.centered = false; }
    for (const [sender, marker] of state.grounds) {
      if (!groundStations.some(station => station.sender === sender)) { marker.remove(); state.grounds.delete(sender); }
    }
    state.flown.setLatLngs(trackPoints.map((item) => [item.lat, item.lon]));
    state.predicted.setLatLngs(point?.manual || projection || model.run ? [] : prediction.map((item) => [item.lat, item.lon]));
    if (point) { state.rocket.setLatLng([point.lat, point.lon]).addTo(state.map); if (!state.centered) { state.map.setView([point.lat, point.lon], 16); state.centered = true; } }
    if (userLocation && !point && !state.centered) { state.map.setView([userLocation.lat, userLocation.lon], 15); state.centered = true; }
    if (userLocation) { state.user.setLatLng([userLocation.lat, userLocation.lon]).addTo(state.map); if (userLocation.accuracy) state.accuracy.setLatLng([userLocation.lat, userLocation.lon]).setRadius(userLocation.accuracy).addTo(state.map); else state.accuracy.remove(); }
    groundStations.forEach((station) => { let marker = state.grounds.get(station.sender); if (!marker) { marker = L.marker([station.lat, station.lon], { icon: icon("ground-marker", "<span></span>", 25) }).addTo(state.map).bindTooltip(`GROUND ${station.sender}`); state.grounds.set(station.sender, marker); } else marker.setLatLng([station.lat, station.lon]); });
  }, [point, trackPoints, prediction, groundStations, userLocation, projection, model.run]);
  useEffect(() => {
    const state = mapState.current;
    state.modelLine.setLatLngs(estimate?.path ?? []);
    if (!estimate) {
      state.estimate.remove();
      state.landing.remove();
      state.fitModel = false;
      return;
    }
    state.estimate.setLatLng(estimate.current).addTo(state.map);
    state.landing.setLatLng(estimate.landing).addTo(state.map);
    if ((!state.fitModel || (!state.anchored && model.run?.anchor)) && state.map.getSize().x > 0) {
      state.map.fitBounds(state.modelLine.getBounds(), { padding:[40,40], maxZoom:16 });
      state.fitModel = true;
      state.anchored = !!model.run?.anchor;
    }
  }, [estimate, model.run]);
  return <div className="map-view">
    <button className="locate" title="Fit positions" aria-label="Fit positions" disabled={!point && !userLocation && !estimate} onClick={() => {
      const positions = [point, userLocation, estimate?.current, estimate?.landing].filter(Boolean).map(({ lat, lon }) => [lat, lon]);
      mapState.current.map.fitBounds(positions, { padding: [50, 50], maxZoom: 17 });
    }}><Scan /></button>
    <div className="map-fix">{estimate ? <>RocketPy · estimated landing<strong>{estimate.landing.lat.toFixed(5)}, {estimate.landing.lon.toFixed(5)}</strong></> :
      <><FixLabel />{point && <strong>{point.lat.toFixed(6)}, {point.lon.toFixed(6)}</strong>}</>}</div>
    <div ref={target} className="map" aria-label="Rocket tracking map" />
  </div>;
}
