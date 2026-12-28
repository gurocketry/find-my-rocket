import { useEffect, useRef, useState } from "react";
import { groundMap } from "../groundMap.js";
import { Box, Route } from "lucide-react";
import {
  AmbientLight, BufferGeometry, ConeGeometry, CylinderGeometry, DirectionalLight,
  DoubleSide, Group, Line, LineBasicMaterial, Mesh, MeshLambertMaterial, OrthographicCamera,
  Scene, Shape, ShapeGeometry, SphereGeometry, Vector3,
} from "three";
import { SVGRenderer } from "three/addons/renderers/SVGRenderer.js";

function line(parent, points, color, linewidth = 1) {
  const geometry = new BufferGeometry().setFromPoints(points);
  const stroke = new Line(geometry, new LineBasicMaterial({ color, linewidth }));
  parent.add(stroke);
  return stroke;
}

function vehicle(profile) {
  const { nose, body, radius: r, fins } = profile;
  const rocket = new Group();
  const length = body + nose;
  function part(geometry, z, color) {
    const mesh = new Mesh(geometry, new MeshLambertMaterial({ color, side:DoubleSide }));
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = z - length / 2;
    rocket.add(mesh);
    return mesh;
  }
  part(new CylinderGeometry(r,r,body,16), body/2, 0xe8edf5);
  part(new ConeGeometry(r,nose,16), body + nose/2, 0xffb928);
  for (const z of [body*.28,body*.78,body*.85]) {
    part(new CylinderGeometry(r*1.02,r*1.02,body*.045,16), z, 0x233044);
  }
  part(new CylinderGeometry(r,r*.64,2*r,12), -r, 0x8894a8);
  const fin = new Shape();
  fin.moveTo(r,0);
  fin.lineTo(r,fins.root_chord);
  fin.lineTo(r + fins.span,fins.root_chord - fins.sweep_length);
  fin.lineTo(r + fins.span,fins.root_chord - fins.sweep_length - fins.tip_chord);
  fin.closePath();
  for (let i=0; i<fins.n; i++) {
    const mesh = part(new ShapeGeometry(fin), fins.offset_from_rear_of_body_tube || 0, i%2 ? 0xffb928 : 0x536681);
    mesh.rotateOnWorldAxis(new Vector3(0,0,1), i*2*Math.PI/fins.n);
  }
  const flame = part(new ConeGeometry(r*.7,body*.35,10), -2*r-body*.175, 0xff7927);
  flame.rotation.x *= -1;
  const canopy = part(new SphereGeometry(length*.45,16,6,0,Math.PI*2,0,Math.PI/2), length*1.6, 0xff6846);
  for (let i=0;i<8;i++) {
    const angle = i*Math.PI/4;
    line(canopy, [new Vector3(), new Vector3(length*.45*Math.cos(angle),0,length*.45*Math.sin(angle))], 0xadbdd0);
    line(canopy, [new Vector3(0,-length*.6,0), new Vector3(length*.45*Math.cos(angle),0,length*.45*Math.sin(angle))], 0xadbdd0);
  }
  return { rocket, flame, canopy, length };
}

function makeScene(host, profile) {
  const scene = new Scene();
  const camera = new OrthographicCamera(-1,1,1,-1,.1,1e7);
  camera.up.set(0,0,1);
  const renderer = new SVGRenderer();

  renderer.setPrecision(2);
  host.appendChild(renderer.domElement);
  const sun = new DirectionalLight(0xffffff, 1.15);
  sun.position.set(-1,-2,3);
  scene.add(sun, new AmbientLight(0xffffff, .66));
  const { rocket, flame, canopy, length } = vehicle(profile);
  const terrain = new Group();
  scene.add(rocket, terrain);
  const track = profile.samples.filter((_,i) => i%6 === 0).map(r => new Vector3(...r.slice(1,4)));
  const impact = new Vector3(...profile.samples.at(-1).slice(1,4));
  track.push(impact);
  let extent = Math.max(10,...track.map(v => v.length()));
  const center = new Vector3();
  for (const axis of ["x","y","z"]) {
    const values = track.map(v => v[axis]);
    center[axis] = (Math.min(...values) + Math.max(...values))/2;
  }
  let width = 2*Math.max(...track.map(p => Math.hypot(p.x-center.x,p.y-center.y)));
  const grid = extent / 10;
  const ground = groundMap(host, impact, extent);
  const future = line(terrain,track,0x63dbce,2);
  const past = line(terrain,track.map(v => new Vector3(v.x,v.y,0)),0x536681);
  const ring = Array.from({length:33},(_,i) => new Vector3(Math.cos(i*Math.PI/16), Math.sin(i*Math.PI/16),0).multiplyScalar(grid*.26));
  line(terrain,ring,0xffffff,3);
  const marker = line(terrain,ring,0xff9768,3);
  marker.position.copy(impact);
  let active;
  function revise(solution, history) {
    active = solution;
    const points = rows => rows.map(r => new Vector3(...r.slice(1,4)));
    const path = points(solution.samples);
    const trail = [new Vector3(),...points(history)];
    for (const [stroke,vertices] of [[future,path],[past,trail]]) {
      stroke.geometry.dispose();
      stroke.geometry = new BufferGeometry().setFromPoints(vertices);
    }
    past.material.color.set(0xffcb44);
    past.material.linewidth = 2;
    impact.copy(path.at(-1));
    impact.z = 0;
    marker.position.copy(impact);
    for (const p of [...trail,...path]) {
      width = Math.max(width,2*Math.hypot(p.x-center.x,p.y-center.y));
      extent = Math.max(extent,2*Math.abs(p.z-center.z));
    }
  }
  const drop = new Group();
  line(drop,[new Vector3(),new Vector3(0,0,-1)],0xffcb44);
  terrain.add(drop);

  let yaw = Math.atan2(impact.y,impact.x) + .36, pitch = .62;
  function draw(row, close, landing, solution, history) {
    if (solution && solution !== active) revise(solution, history);
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    const [t,x,y,z,,qw,qx,qy,qz] = row;
    const { deploy } = solution ?? profile;
    const chute = deploy != null && t >= deploy;
    // RocketPy freezes the rigid body at parachute deployment. Illustrate the suspended vehicle.
    if (chute) rocket.quaternion.identity();
    else rocket.quaternion.set(qx,qy,qz,qw).normalize();
    flame.visible = t > 0 && t < profile.burn;
    canopy.visible = chute;
    rocket.position.set(x,y,z);
    drop.position.copy(rocket.position);
    drop.scale.z = z;
    terrain.visible = !close;
    const span = close ? length*(chute ? 2.65 : 1.7) : extent*1.28;
    rocket.scale.setScalar(close ? 1 : extent*(chute ? .075 : .15)/length);
    const target = close ? rocket.position.clone() : center;
    if (close && chute) target.z += length*.52;
    const unit = close ? span / Math.min(w,h) : Math.max(span/h, extent*.8/w, 1.4*width/w);
    camera.left = -w*unit/2; camera.right = -camera.left;
    camera.top = h*unit/2; camera.bottom = -camera.top;
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),-Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)).multiplyScalar(span*3).add(target);
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    renderer.setSize(w,h);
    renderer.render(scene,camera);
    if (!close) ground.draw(camera,w,h,landing);
  }
  return { draw, rotate(dx,dy) {
    yaw -= dx*.009;
    pitch = Math.max(.25,Math.min(1.42,pitch + dy*.009));
  }, dispose() {
    ground.dispose();
    scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    renderer.domElement.remove();
  }};
}

export function RocketScene({ profile, row, landing, solution, history }) {
  const host = useRef(null);
  const [close,setClose] = useState(false);
  const view = useRef(null);
  const drag = useRef(null);
  useEffect(() => {
    const scene = makeScene(host.current,profile);
    view.current = scene;
    const observer = new ResizeObserver(() => scene.refresh());
    observer.observe(host.current);
    return () => { observer.disconnect(); scene.dispose(); };
  },[profile,!!solution]);
  useEffect(() => {
    const scene = view.current;
    scene.refresh = () => scene.draw(row,close,landing,solution,history);
    scene.refresh();
  },[profile,row,close,landing,solution,history]);
  return <div className="scene" data-close={close}>
    <div className="orbit" ref={host} role="img" aria-label="3D RocketPy trajectory. Drag to orbit."
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = [e.clientX,e.clientY]; }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPointerMove={e => {
        if (!drag.current) return;
        view.current.rotate(e.clientX-drag.current[0], e.clientY-drag.current[1]);
        drag.current = [e.clientX,e.clientY];
        view.current.refresh();
      }} />
    <button aria-label={close ? "Show trajectory" : "Inspect rocket"} onClick={() => setClose(!close)}>{close ? <Route /> : <Box />}</button>
    {!close && <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>}
  </div>;
}
