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
parser.add_argument("--latest", action="store_true", help="Use Mission Control's last prepared inputs")
parser.add_argument("--output", type=Path, default=root / "rocketpy-flight.json")
args = parser.parse_args()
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
samples = profile["samples"]
for row in flight.solution:
    t, east, north, z, _, _, vz, *attitude = row
    if samples and t < samples[-1][0] + 0.099 and t != flight.t_final:
        continue
    sample = [round(float(x), 5) for x in (t, east, north, z - environment.elevation, vz, *attitude[:4])]
    if samples and samples[-1][0] == sample[0]:
        samples.pop()
    samples.append(sample)

args.output.write_text(json.dumps(profile, allow_nan=False, separators=(",", ":")) + "\n")
print(f"{args.output}: {profile['name']}, {len(samples)} samples, impact {samples[-1][:4]}")
