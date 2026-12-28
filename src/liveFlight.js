import { stateAt } from "./flightModel.js";

// Times are seconds since ignition. GPS altitude is ASL, barometer altitude is AGL.
export function observeLive(run, packet, time) {
  if (run?.start == null || run.landed || packet.sender !== run.sender) return run;
  const t = time - run.start;
  if (t <= 0 || t < run.observed) return run;
  if (packet.kind === "baro") {
    const { baroAltitude:h, verticalVelocity:v } = packet;
    if (!(h > 1 && h < 50000 && Math.abs(v) < 1500)) return run;
    return { ...run, observed:t, pressure:{ t, h, v } };
  }
  const { lat, lon, alt } = packet;
  if (!["gps","flight"].includes(packet.kind) || !(lat || lon) || !Number.isFinite(alt)) return run;
  const m = 6371000 * Math.PI / 180;
  const x = (lon-run.profile.lon)*m*Math.cos(run.profile.lat*Math.PI/180);
  const y = (lat-run.profile.lat)*m;
  const h = alt-run.profile.elevation;
  if (!(Math.hypot(x,y) < 100000)) return run;
  const base = run.base ?? run.fix;
  const dt = t - base?.t;
  const fix = { t,x,y,h };
  if (dt >= .5 && dt <= 5) {
    const vx = (x-base.x)/dt, vy = (y-base.y)/dt, v = (h-base.h)/dt;
    if (Math.hypot(vx,vy) > 1500) return run;
    return { ...run, observed:t, fix, velocity:{ t,vx,vy,v }, base:fix };
  }
  return { ...run, observed:t, fix, base:dt < .5 ? base : fix };
}

export function solverState(run) {
  const { observed:t, pressure, fix, velocity } = run;
  if (!t) return null;
  const profile = run.solution ?? run.profile;
  const row = stateAt(profile,t);
  const before = stateAt(profile,t-.5);
  const dt = row[0]-before[0];
  const fresh = t-velocity?.t < 3;
  const vx = fresh ? velocity.vx : dt ? (row[1]-before[1])/dt : 0;
  const vy = fresh ? velocity.vy : dt ? (row[2]-before[2])/dt : 0;
  const age = t-fix?.t;
  const x = age < 3 ? fix.x + vx*age : row[1];
  const y = age < 3 ? fix.y + vy*age : row[2];
  const baro = t-pressure?.t < 1;
  const h = baro ? pressure.h + pressure.v*(t-pressure.t) : fix?.h;
  const vz = baro ? pressure.v : fresh ? velocity.v : row[4];
  if (!(h > 1 && h < 50000 && Math.abs(vz) < 1500)) return null;
  return [t,h,vz,x,y,vx,vy];
}

export function applySolution(run, result, t) {
  const rows = result.samples;
  if (!rows?.length || Math.abs(rows[0][0]-t) > .001 || Math.abs(rows.at(-1)[3] - (result.ground ?? 0)) > 1) throw Error("Incomplete forecast");
  const history = [...(run.history ?? []), rows[0]];
  const apex = rows.find(row => row[4] <= 0)?.[0] ?? t;
  const solution = { ...run.profile, ...result, apogee:Math.min(apex,run.apex ?? Infinity) };
  const impacts = [...(run.impacts ?? []), rows.at(-1)].slice(-10);
  const [,x,y] = impacts.at(-1);
  const spread = impacts.length < 3 ? null : Math.max(...impacts.map(r => Math.hypot(r[1]-x,r[2]-y)));
  return { impacts, spread, inputs:observationSource(run), history, solution, solved:t, failed:false, apex:rows[0][4] <= 0 ? solution.apogee : undefined };
}

export function observationSource(run) {
  const t = run.observed;
  const gps = t-run.fix?.t < 3;
  const baro = t-run.pressure?.t < 1;
  return {
    horizontal:gps ? t === run.fix.t ? "GPS" : "Extrapolated GPS" : "Model",
    altitude:baro ? t === run.pressure.t ? "Barometer" : "Extrapolated barometer" : "GPS",
    velocity:baro ? "Barometer estimate" : t-run.velocity?.t < 3 ? "GPS differences" : "Model",
  };
}
