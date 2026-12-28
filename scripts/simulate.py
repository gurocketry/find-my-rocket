# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["rocketpy==1.12.1", "CoolProp==8.0.0"]
# ///
"""Run one nominal GUR flight without touching Mission Control's output."""
import argparse
import json
import os
from pathlib import Path
import sys

os.environ["MPLBACKEND"] = "Agg"
root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--simulations", type=Path, default=root.parent / "rocketpy/simulations")
parser.add_argument("--worker", action="store_true")
parser.add_argument("--latest", action="store_true", help="Use Mission Control's last prepared inputs")
parser.add_argument("--output", type=Path, default=root / "rocketpy-flight.json")
args = parser.parse_args()
if args.worker:
    output = sys.stdout
    sys.stdout = sys.stderr
sim = args.simulations.resolve()
config = sim / (".runs/latest/config" if args.latest else "config")
sys.path.insert(0, str(sim))
from functions.environment import build_environment
from functions.RocketBuilder2 import BuildRockets
from functions.simulation import run_multi_simulations

site = json.loads((config / "environment_config.json").read_text())
vehicle = json.loads((config / "stages_config.json").read_text())
data = str(sim / "data")
environment = build_environment(site, site["atmospheric_model_type"], data)
environment.set_elevation(site["elevation"])
rockets = BuildRockets(vehicle, False, data)
flights = run_multi_simulations(rockets, environment, site)
if len(flights) != 1:
    raise ValueError("Select a single-stage flight")
flight = next(iter(flights.values()))
if not flight.impact_state.size:
    raise ValueError("Simulation ended before touchdown")
stage = vehicle["stages"][0]
day, month, year, hour = site["LaunchTime"]
profile = {
    "version": 1, "name": vehicle["Name"], "motor": stage["motor"]["motor_name"],
    "site": site["launch_site"], "lat": site["latitude"], "lon": site["longitude"],
    "elevation": site["elevation"], "date": f"{year:04}-{month:02}-{day:02}T{hour:02}:00Z",
    "burn": stage["motor"]["motor_burn_time"], "apogee": round(flight.apogee_time, 3),
    "deploy": min((t + chute.lag for t, chute in flight.parachute_events), default=None),
    "radius": stage["radius"], "nose": stage["nose"]["length"], "body": stage["body_tube"]["length"],
    "fins": stage["fins"][0], "samples": [],
}
# Keep solver states at about 10 Hz plus the exact impact. ENU position in
# metres above the pad, vertical speed, then RocketPy quaternion (w,x,y,z).
def samples_for(result):
    samples = []
    for row in result.solution:
        t, east, north, z, _, _, vz, *attitude = row
        if samples and t < samples[-1][0] + 0.099 and t != result.t_final:
            continue
        sample = [round(float(x), 5) for x in (t, east, north, z - environment.elevation, vz, *attitude[:4])]
        if samples and samples[-1][0] == sample[0]:
            samples.pop()
        samples.append(sample)
    return samples


profile["samples"] = samples_for(flight)
if not args.worker:
    args.output.write_text(json.dumps(profile, allow_nan=False, separators=(",", ":")) + "\n")
    print(f"{args.output}: {profile['name']}, {len(profile['samples'])} samples")
    sys.exit()

from copy import copy
import math
import traceback
from rocketpy import Flight
from rocketpy.rocket.parachute import Parachute
from terrain import adjust


def predict(obs):
    t, height, vz, east, north, vx, vy = obs
    if not all(type(v) in (float, int) and math.isfinite(v) for v in obs):
        raise ValueError("Invalid observation")
    if not (0 < t < 3600 and 1 < height < 50000 and max(abs(vx), abs(vy), abs(vz)) < 1500
            and max(abs(east), abs(north)) < 100000):
        raise ValueError("Observation outside flight bounds")
    # Preserve motor time. Use the nominal attitude and angular rates on the same leg.
    ref = min(flight.solution, key=lambda r: abs(r[0] - t) if (r[6] < 0) == (vz < 0) else math.inf)
    state = [t, east, north, height + environment.elevation, vx, vy, vz, *ref[7:]]
    rocket = copy(flight.rocket)
    # Fresh parachutes isolate pressure histories between solver runs.
    triggered = {p: time for time, p in flight.parachute_events}
    rocket.parachutes = []
    for p in flight.rocket.parachutes:
        lag = p.lag
        if vz < 0 and p in triggered and p.triggerfunc(0, height, state[1:], []):
            lag = max(0, lag - max(0, t - triggered[p]))
        rocket.parachutes.append(Parachute(p.name, p.cd_s, p.trigger, p.sampling_rate, lag))
    result = Flight(rocket=rocket, environment=environment, rail_length=site["rail_length"],
                    initial_solution=state, max_time=t+1200, max_time_step=0.25)
    if not result.impact_state.size:
        raise ValueError("No impact")
    rows = samples_for(result)
    corrected = adjust(rows, profile, root / "terrain") if len(rows) > 1 else None
    return {"samples": corrected or rows, "ground": corrected[-1][3] if corrected else None,
            "deploy": min((time + chute.lag for time, chute in result.parachute_events), default=None)}


print(json.dumps(profile, allow_nan=False), file=output, flush=True)
for line in sys.stdin:
    try:
        reply = json.dumps(predict(json.loads(line)), allow_nan=False)
    except Exception:
        traceback.print_exc()
        reply = "null"
    print(reply, file=output, flush=True)
