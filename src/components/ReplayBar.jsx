import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, X } from "lucide-react";

export function ReplayBar({ playhead, seek, cursor, exit, duration = 60, label = "Astra" }) {
  const [playing, play] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const origin = performance.now() - playhead * 1000;
    const timer = setInterval(() => {
      const elapsed = (performance.now() - origin) / 1000;
      seek(Math.min(duration, elapsed));
      if (elapsed >= duration) play(false);
    }, 50);
    return () => clearInterval(timer);
  }, [playing]);
  return <footer className="transport">
    <span className="badge">Replay</span><span className="flight-name">{label}</span>
    <button aria-label={playing ? "Pause replay" : "Play replay"} onClick={() => {
      if (playhead >= duration) seek(0);
      play(!playing);
    }}>{playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}</button>
    <button title="Restart" aria-label="Restart" onClick={() => { seek(0); play(false); }}><RotateCcw /></button>
    <output>T+{cursor.toFixed(1)}s</output>
    <input type="range" aria-label="Replay time" min="0" max={duration} step="0.1" value={playhead}
      onChange={e => { play(false); seek(+e.target.value); }} />
    <span>{Math.round(duration)}s</span>
    <button title="Exit replay" aria-label="Exit replay" onClick={exit}><X /></button>
  </footer>;
}
