import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { observeLive, solverState, applySolution } from "../liveFlight.js";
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
  const [worker, setWorker] = useState(null);
  const latest = useRef(null);
  const [now, tick] = useState(0);
  const observe = useCallback((packet, time) => {
    setRun(previous => {
      if (!previous) return null;
      const next = observeFlight(previous.profile, previous, packet, time);
      return previous.worker ? observeLive(next, packet, time) : next;
    });
  }, []);
  useEffect(() => { latest.current = run; }, [run]);
  const live = run?.worker && run.start && !run.landed;
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    let busy = false, sent;
    const timer = setInterval(async () => {
      const snapshot = latest.current;
      if (busy || !snapshot || sent === snapshot.observed) return;
      const state = solverState(snapshot);
      if (!state) return;
      busy = true;
      sent = state[0];
      let update;
      try {
        const response = await fetch("/api/rocketpy", { method:"POST", signal:controller.signal,
          headers:{ "x-flight-model":snapshot.worker }, body:JSON.stringify(state) });
        if (!response.ok) throw Error();
        update = applySolution(snapshot, await response.json(), sent);
      } catch { update = { failed:true }; }
      busy = false;
      if (controller.signal.aborted) return;
      setRun(current => current?.start !== snapshot.start || current.landed ? current :
        { ...current, ...update });
    }, 1000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [live, run?.start]);
  const duration = profile.samples.at(-1)[0];
  const elapsed = run?.start != null ? Math.max(0, now - run.start) : 0;
  const estimate = useMemo(() => {
    if (run?.start == null) return null;
    if (!run.solution) return forecast(profile, run, elapsed);
    // Restarted samples are already in launch coordinates and ignition time.
    return forecast(run.solution, { ...run, anchor:null, shift:0 }, elapsed);
  }, [profile, run, elapsed]);
  const running = estimate?.remaining > 0 || live;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => tick(Date.now()/1000), 100);
    return () => clearInterval(timer);
  }, [running]);
  function start(sender, armed) {
    const time = Date.now()/1000;
    tick(time);
    setRun({ ...(armed ? { armed:true, sender, profile } : startFlight(profile, sender, time)), worker });
  }
  function replace(next, id = null) {
    if (next) localStorage.setItem(key, JSON.stringify(checkProfile(next)));
    else localStorage.removeItem(key);
    setWorker(id);
    setProfile(next ?? bundled);
    setRun(null);
  }
  const stop = useCallback(() => setRun(null), []);
  const age = Math.floor(elapsed - (run?.solved ?? 0));
  const source = run?.landed ? "Landed" : run?.failed ? "Solver unavailable" : !run?.solution ? "Nominal" :
    age > 3 ? "Forecast " + age + " s old" : "Live RocketPy";
  return { profile, worker, source, elapsed, duration, run, estimate, start, stop, replace, observe, bundled:profile === bundled };
}
