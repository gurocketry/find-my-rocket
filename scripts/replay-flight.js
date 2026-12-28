// Replay a single Astra-format flight against a matching local Mission Control setup.
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { spawn } from "node:child_process";
import { startFlight, forecast } from "../src/flightModel.js";
import { observeLive, solverState, applySolution } from "../src/liveFlight.js";
import { distanceMetres } from "../src/telemetry.js";

const [file="data/astra_real_log.csv", vehicle, lat, lon] = process.argv.slice(2);
const [header,...lines] = (await readFile(file,"utf8")).trim().split(/\r?\n/);
const keys = header.split(",");
const rows = lines.map(line => {
  const fields = line.split(",");
  const field = key => fields[keys.indexOf(key)]?.trim();
  const number = key => field(key) ? Number(field(key)) : NaN;
  const lat = number("gps_lat"), lon = number("gps_lon");
  const gps = Number.isFinite(lat+lon) && (lat || lon) ? {lat,lon,alt:number("gps_alt"),
    precise:["gps_lat","gps_lon"].every(key => /\.\d{5,}$/.test(field(key))) } : null;
  return { time:number("timestamp")/1e6, stage:number("state"), gps,
    baroAltitude:number("kalman_alt"), verticalVelocity:number("kalman_vel") };
});
const ignition = rows.find(r => r.stage === 1)?.time;
const elapsed = row => +(row.time-ignition).toFixed(3);
const apex = rows.find(r => r.stage === 3);
const landed = rows.find(r => r.stage === 4);
if (!apex || !landed || !(elapsed(apex)>0 && elapsed(landed)>elapsed(apex))) throw Error("Missing ordered burn, descent or landing events");
const first = rows.find(r => r.time >= ignition && r.gps);
const target = lat != null ? {lat:Number(lat),lon:Number(lon)} : rows.find(r => r.time >= landed.time && r.gps?.precise)?.gps;
console.log({descentStart:elapsed(apex), landed:elapsed(landed), firstGPS:first && elapsed(first),
  reference:lat != null ? "supplied" : target ? "landed GPS" : "missing or coarse"});
if (!vehicle || !target) {
  console.log("To score, supply CSV, matching vehicle name and a precise landing latitude and longitude.");
  process.exit(0);
}
if (!(Math.abs(target.lat)<=90 && Math.abs(target.lon)<=180)) throw Error("Invalid reference");
const child = spawn("uv",["run","scripts/simulate.py","--latest","--worker"],{stdio:["pipe","pipe","inherit"]});
const reader = createInterface({input:child.stdout})[Symbol.asyncIterator]();
const read = async () => JSON.parse((await reader.next()).value);
try {
  const profile = await read();
  if (profile.name !== vehicle) throw Error("Prepared vehicle differs from requested vehicle");
  let run = startFlight(profile,1,ignition);
  let index = 0;
  for (const seconds of [elapsed(apex)/2,elapsed(apex),(elapsed(apex)+elapsed(landed))/2,elapsed(landed)-2]) {
    while (index < rows.length && rows[index].time <= ignition+seconds) {
      const r = rows[index++];
      if (r.gps?.precise) run = observeLive(run,{...r.gps,kind:"gps",sender:1},r.time);
      run = observeLive(run,{...r,kind:"baro",sender:1},r.time);
    }
    const state = solverState(run);
    if (!state || seconds-state[0]>2) { console.log(seconds,"No recent state"); continue; }
    child.stdin.write(JSON.stringify(state)+"\n");
    const reply = await read();
    if (!reply) { console.log(seconds,"No solution"); continue; }
    run = {...run,...applySolution(run,reply,state[0])};
    const prediction = forecast(run.solution,run,seconds);
    console.log({seconds, errorMetres:Math.round(distanceMetres(prediction.landing,target)),
      timingErrorSeconds:+(seconds+prediction.remaining-elapsed(landed)).toFixed(1),inputs:run.inputs});
  }
} finally { child.stdin.end(); }
