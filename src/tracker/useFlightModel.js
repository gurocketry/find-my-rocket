import { useCallback, useEffect, useMemo, useState } from "react";
import bundled from "../example-flight.json" with { type: "json" };
import { checkProfile, forecast, observeFlight, startFlight } from "../flightModel.js";

const key = "rocketpy-profile";
function loadProfile() {
  try {
    const saved = localStorage.getItem(key);
    return saved ? checkProfile(JSON.parse(saved)) : bundled;
  } catch { return bundled; }
}

export function useFlightModel() {
  const [profile, setProfile] = useState(loadProfile);
  const [run, setRun] = useState(null);
  const [now, tick] = useState(0);
  const observe = useCallback((packet, time) => {
    setRun(previous => previous && observeFlight(previous.profile, previous, packet, time));
  }, []);
  const duration = profile.samples.at(-1)[0];
  const elapsed = run?.start != null ? Math.max(0, now - run.start) : 0;
  const estimate = useMemo(() => run?.start != null ? forecast(profile, run, elapsed) : null,
    [profile, run, elapsed]);
  const running = estimate?.remaining > 0;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => tick(Date.now()/1000), 100);
    return () => clearInterval(timer);
  }, [running]);
  function start(sender, armed) {
    const time = Date.now()/1000;
    tick(time);
    setRun(armed ? { armed:true, sender, profile } : startFlight(profile, sender, time));
  }
  function replace(next) {
    if (next) localStorage.setItem(key, JSON.stringify(checkProfile(next)));
    else localStorage.removeItem(key);
    setProfile(next ?? bundled);
    setRun(null);
  }
  const stop = useCallback(() => setRun(null), []);
  return { profile, duration, run, estimate, start, stop, replace, observe, bundled:profile === bundled };
}
