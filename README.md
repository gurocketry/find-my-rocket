# Find My Rocket

Find My Rocket is a Vite + React single-page app that runs entirely in the browser. It reads Astra
telemetry over USB, parses and recovers packets, stores the flight log in
IndexedDB, shows the rocket and phone location on the map, predicts the current
trajectory, and remains installable/offline as a PWA.

Repository: https://github.com/gurocketry/find-my-rocket

## Development

```sh
npm install
npm run dev
```

The React UI is split by responsibility: feature views live in `src/views`,
reusable interface pieces in `src/components`, and the telemetry application
state and actions in `src/tracker`. The protocol, transport, storage, and audio
modules remain framework-independent and retain their Node test coverage.

## Flight displays

Use the bottom navigation on phones or the side rail on laptops.

- **Flight** opens the 3D RocketPy trajectory over OpenStreetMap. Expand the landing time for coordinates.
- **Graphs** starts in Tracking with altitude and vertical velocity. Wide screens also show the map. Pick a graph layout from the top left.
- **Setup** groups receiver settings, RocketPy profiles, the last rocket fix and device reports.
- **Recovery** combines the map and compass. Expand either pane to fill the screen. Tap the position row beside the dial to set coordinates, enable sensors or choose a target. The dial stays north-up unless the phone reports an absolute heading.

### Flight layouts

- **Action** opens with altitude, vertical velocity, X acceleration and X angular velocity. GPS readings provide a fallback when barometer estimates are absent.
- **Readouts** displays large values for viewing from a distance. Expand a reading to see its history.
- **Motion** pairs acceleration and angular velocity for the X, Y and Z axes.
- **Recovery** combines the map with GPS altitude and vertical velocity.
- **Sensors** automatically adds fields from the selected sender as they arrive. Save a layout to pin specific fields or choose **Auto-detect** to resume discovery.

Use the sliders button (**Edit graphs**) to search, add, remove and reorder registry fields. Each
graph preset remembers its layout on this browser. Expand any plot for detail, or use
focus mode to hide navigation. Hover or drag across a plot to read all traces
at the same time. Pausing live graphs holds a snapshot while logging and map
updates continue. Changing sender or preset resumes the graphs.

With the receiver disconnected and no current data, choose **Replay Astra** in Graphs to review the first minute of
the Astra recording. Play or scrub it to try the displays. Connect a receiver
or choose **Exit replay** to stay in live mode. The replay never enters the
recovery map, device statuses or saved log. Regenerate the 10 Hz preview with
`node scripts/recording.mjs` from the repository root.

Use the HTTPS URL when opening the app from another device. `localhost` is also
treated as secure during desktop development, but an Android phone accessing a
LAN IP requires HTTPS.

## RocketPy

The synthetic example is placed near Balmaha for illustration. Use the timeline in **Flight** to play or scrub without feeding the recovery compass. Drag to orbit and tap the cube to inspect the rocket. The ground is a flat map at launch elevation. Map tiles are requested from OpenStreetMap for the displayed area.

### Prepare a flight

Place a trusted GUR RocketPy checkout alongside this repository. The exporter
uses its environment, rocket builder and flight runner. It only reads the
sibling checkout. Install uv with Python 3.12 available and run one of these
commands from this repository.

- `npm run dev:rocketpy` enables a loopback-only development server. Open its
  127.0.0.1 URL and choose **Setup → Run latest Mission Control setup**. This runs
  one new simulation from the inputs prepared by Mission Control under
  `simulations/.runs/latest/config`. The first run needs network access for
  Python dependencies.
- `npm run simulate -- --latest` writes the same result to
  `rocketpy-flight.json`. Omit `--latest` to use `simulations/config`. Use
  `--simulations PATH` for another checkout. Transfer the file to a field device
  and select **Setup → Import RocketPy flight** in the production PWA. The profile
  stays in local storage for this browser and origin. The public app has no
  Python server.

Check the model, launch coordinates, elevation and weather date on Setup. The
exporter supports one flight with a body tube, nose and trapezoidal fins. It
sets launch elevation from the environment configuration. Exported samples
contain seconds, east/north displacement, height above launch elevation,
vertical velocity and the RocketPy attitude quaternion. The scene exaggerates
vehicle size in trajectory view and illustrates a suspended rocket after
deployment. Its orientation is simulated.

### Follow a flight

After importing a profile, choose the sender in **Setup**. **Auto start** waits for its next burning stage
packet. **T+0** starts the clock immediately. These controls only affect the
display. Use **Reset model** before changing profiles or following a new flight.
The clock continues across tabs within the app and stops on page reload.

### Live re-simulation on the receiver laptop

Run **Setup → Run latest Mission Control setup** in `npm run dev:rocketpy`
and check for **Live RocketPy ready** before starting the clock. Connect the
receiver and select its flight computer. Reloading the page restores only the
nominal profile. Prepare the live setup again to reconnect the solver.

The local server keeps one Python process with the prepared vehicle and
weather. Once per second the browser sends the newest usable observation to
that process. It skips intermediate packets while a solve is running. Each
RocketPy Flight starts from the estimated state at that time and integrates
to launch elevation. Flight shows the estimated history in yellow and
the new forecast in turquoise. Recovery uses the same predicted touchdown.
The solver never sends commands to the rocket.

The estimator uses reception time since ignition, pad-relative barometric
height and vertical speed, GPS altitude in metres above sea level and
horizontal velocity from successive fixes. Verify those units on the receiver.
Without GPS, lateral motion comes from the model. Without a fresh barometer
reading, GPS supplies altitude and the estimator uses GPS differences or
modelled vertical speed. Attitude and angular rates come from the nominal
flight. The motor, parachute triggers, drag and wind remain configured values.
A packet reporting descent cannot confirm that the parachute opened.
Unexpected thrust, tumbling or a failed canopy can invalidate the prediction.

The display ages the last forecast after three seconds without a fresh solve.
Loss of telemetry leaves the last trajectory running. A landed packet stops
updates. Treat touchdown as a search estimate, including at apogee. Use the
last measured fix independently. Static builds and imported files use the
nominal mode below.

### Recovery evidence and replay

Expand the landing time in Flight to see the inputs used by the last solve.
The shaded circle in Recovery begins after three solutions. Its radius is
the greatest distance from the newest touchdown to any of the last ten
predictions. A consistent bias can leave every prediction outside the true
landing area. This circle measures recent variation, with no probability
or guarantee of coverage.

For offline terrain correction, put uncompressed 1201 or 3601 pixel SRTM
HGT tiles such as `N55W005.hgt` under `terrain/` before preparing the worker.
The worker intersects descending samples with terrain relative to the pad.
Below pad level it can extend approximately steady terminal drift for up
to 30 seconds. Missing tiles, voids and unresolved intersections fall back
to level ground. This corrects the endpoint only. The map stays flat and
the solver keeps the original deployment assumptions.

Run `node scripts/replay-flight.js` to audit the bundled Astra CSV. For a
single flight with matching Mission Control inputs, run
`node scripts/replay-flight.js flight.csv "Vehicle name" LAT LON` from a
shell with uv. Supply the actual landing coordinates in decimal degrees
or omit both to use the first landed GPS fix with at least five decimal
places. The example Astra log has coarse positions and requires an external
reference. Verify vehicle, site and weather for the recorded flight.

The replay reads microsecond timestamps, ignores coarse GPS fixes and
scores four snapshots using only observations received by each cutoff.
It uses the descent event as an apogee proxy. The report gives horizontal
error in metres and predicted minus recorded landing time in seconds.
A synthetic replay checks integration only. Run the terrain tests with
`python3 -m unittest discover -s test -p '*_test.py'`.


### Nominal playback and corrections


Without a live worker or GPS the app interpolates the nominal trajectory from the configured
launch site. Barometer estimates must be pad-relative in metres. A matching
sample on the same leg within 10 seconds and 30 metres can adjust the model
clock. A fresh GPS packet from the selected vehicle translates the remaining
ground track to that fix. The estimated landing is the translated end of the
single simulation at launch elevation. The browser does not rerun the solver
or account for changing winds, different terrain elevations or deployment
failures. Use the estimate as a search aid. It never replaces a measured fix.
In **Recovery** explicitly select **Model landing** to point the compass at it.

## Board connection

The app does not restrict the picker to a specific USB vendor or product ID.
Choose the ground station from the browser's serial-device prompt. This allows
both the Astra firmware identity and boards using the STM32 CDC identity
`0483:5740` to connect without an app update. The default baud is `115200`,
matching the current ground-station firmware.

The connection dialog also offers `9600` for legacy receivers.

After the user enables phone location, each new fix is sent to the connected
ground station as `latitude longitude\n`. If location was enabled before the
board connected, the latest fix is sent immediately after connection.

## Platform-GUR telemetry

Send one whitespace-separated decimal row per line in the form
`sender structId field1 field2 ...`. For example, these rows report acceleration
and temperature, a GPS fix, and a barometer estimate.

    1 0 0.1 -0.2 9.81 22.5
    1 6 55.87 -4.29 125.2 2026 12 23 14 30 05
    2 14 124.6 -3.2

Use declaration order, expanding nested fields depth-first and arrays in index
order. Live graphs use browser receipt time and keep up to 600 samples per
sender and struct, so high-rate channels can cover less than the selected
window. The raw log retains the original lines. These rows have no sequence or radio metrics.

The public build uses an example version 4 registry. A local `src/telemetry.json` takes precedence at build time and is ignored by Git. Do not publish the local build if the replacement data is private. To refresh it from a sibling checkout
when firmware changes, run these commands from the app root.

    (cd ../platform-gur && pio run -e telemetry -t exec)
    cp ../platform-gur/build/telemetry.json src/telemetry.json
    npm test && npm run build

GPS senders listed in the registry's sources are flight computers. Other GPS
senders are ground stations. The first flight computer with a nonzero fix drives
recovery tracking until reset. Flight stage names follow the Astra state order.

## Legacy receivers

The legacy serial format identifies every mesh source and sequence number. Flight
packets look like `[0-42] [flight] state, flags, latitude, longitude, altitude`;
ground station pings look like `[3-7] latitude, longitude, altitude`. The Device panel combines
these packet records with the periodic positional `[health]rssi, avg_rssi, snr, ...`
CSV line to show radio, relay, queue,
duplicate, sequence-gap, and per-node delivery information. Other ground stations
appear as orange dots at their latest fix on the map; their movement is not drawn
as a path.

Desktop Chromium uses native Web Serial and shows all serial ports. Chrome on
Android uses WebUSB: the app first shows every non-blocklisted USB device, then
validates that the selected device exposes standard CDC-ACM control (class 2)
and data (class 10) interfaces. This avoids the polyfill's class-only chooser
filter, which can hide some STM32 devices before permission is granted. The
phone still needs USB host/OTG support and an OTG cable.

Close any native serial app before connecting because Android allows only one
application to own the USB interface. Open the installed PWA from Chrome rather
than an embedded browser inside another app.

The first connection must be initiated with the **Connect board** button in **Setup** so the
browser can show its device permission picker. iOS/Safari and Firefox do not
provide the required USB APIs.

## Offline field use

Open the production app while online and check for **App cached for offline use** on Setup. The Vite development server skips service worker registration. To test locally, run `npm run build` and `npm run preview` and open the localhost preview. Reloading restores the last logged rocket fix with its age. Re-enable phone GPS or enter your current position. Its service worker preloads the full application shell,
including the generated JavaScript, CSS, manifest, and icon. Compass, raw log,
saved records, phone GPS, and board communication then work without internet.

Map tiles are cached only after they have been viewed. Before leaving coverage,
open and pan/zoom around the expected recovery area at the zoom levels you will
need. Unvisited map areas may be blank offline; use Recovery → Compass when that
happens.
