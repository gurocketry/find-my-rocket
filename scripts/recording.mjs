// Extract the first minute from ignition. Keep the last reading at each 100 ms tick.
import { readFileSync, writeFileSync } from "node:fs";
const rows = readFileSync("data/astra_real_log.csv", "utf8").trim().split("\n").map(line => line.split(","));
const columns = {
  "StateChanged.state": "state",
  "BarometerEstimate.altitude_m": "kalman_alt",
  "BarometerEstimate.vertical_velocity_mps": "kalman_vel",
  "BarometerReading.altitude_m": "baro_alt",
  "BarometerReading.temperature_c": "baro_temp",
  "AccelerometerReading.temperature_c": "accTemp",
};
for (const axis of "xyz") {
  columns[`AccelerometerReading.${axis}_mss`] = "acc" + axis.toUpperCase();
  columns[`GyroscopeReading.${axis}_rads`] = "gyro" + axis.toUpperCase();
  columns[`MagnetometerReading.${axis}`] = "mag" + axis.toUpperCase();
}
const header = rows.shift();
const start = rows.findIndex(row => row[1] === "1");
const indices = Object.values(columns).map(key => header.indexOf(key));
if (indices.includes(-1) || start < 0) throw Error("Unexpected Astra file");
const latest = [];
const recording = Object.fromEntries(Object.keys(columns).map(key => [key, []]));
let i = start;
for (let tick = 0; tick <= 600; tick++) {
  while (i < rows.length && rows[i][0] - rows[start][0] <= tick * 100000) {
    for (const col of indices) if (rows[i][col]) latest[col] = Number(rows[i][col]);
    i++;
  }
  Object.values(recording).forEach((values, n) => values.push(latest[indices[n]] ?? null));
}
writeFileSync("src/astra.json", JSON.stringify(recording) + "\n");
