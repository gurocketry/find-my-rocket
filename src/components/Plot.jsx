import { useId, useMemo } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { sampleAt } from "../dashboard.js";
import { STAGES } from "../telemetry.js";

const format = (v, digits = 1) => v.toLocaleString("en-GB", { maximumFractionDigits: digits });
const colors = ["#ffcb44", "#53d7c6", "#ff876b", "#a797ff", "#67bfff", "#ec95c7"];

export function Plot({ channel, samples, start, end, cursor, inspect, index, expanded, toggle, source, readout }) {
  const gradient = useId();
  const color = colors[index % colors.length];
  const { title, unit, display, values, path } = channel;
  const digits = unit === "°" ? 6 : channel.type.startsWith("float") ? 2 : 0;
  const label = v => values?.[v] ?? (path === "state" ? STAGES.get(v) : null) ?? format(v, digits);
  const { low, high, peak, line, firstX, lastX } = useMemo(() => {
    const points = samples.map(s => s.v);
    const peak = Math.max(...points);
    const min = Math.min(...points);
    const pad = (peak - min || 1) * .08;
    const low = min - pad, high = peak + pad;
    const x = t => (1000 * (t - start) / (end - start)).toFixed(2);
    const line = samples.map(({ t, v }, i) => {
      const y = (300 * (high - v) / (high - low)).toFixed(2);
      if (!i) return "M" + x(t) + " " + y;
      return display === "step" ? "H" + x(t) + "V" + y : "L" + x(t) + " " + y;
    }).join("");
    return { low, high, peak, line, firstX: x(samples[0]?.t), lastX: x(samples.at(-1)?.t) };
  }, [samples, start, end, display]);
  const current = sampleAt(samples, cursor ?? end);
  const pos = t => 100 * (t - start) / (end - start) + "%";
  const move = event => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    inspect(start + ratio * (end - start));
  };
  return <article className="plot" style={{ "--trace": color }}>
    <header>
      <h2><i />{title}</h2>
      {(source || ["Temperature", "Altitude", "Pressure"].includes(title)) && <small>{source || channel.group}</small>}
      <button aria-label={(expanded ? "Restore " : "Expand ") + title} onClick={toggle}>{expanded ? <Minimize2 /> : <Maximize2 />}</button>
    </header>
    <div className="reading">
      <strong data-long={current && label(current.v).length > 9 ? "" : undefined}>{current ? label(current.v) : "—"}</strong> {unit}
      {!readout && line && display !== "step" && <span>Peak <b>{label(peak)}</b></span>}
    </div>
    {!readout && <div className="graph" onPointerMove={move} onPointerDown={move} onPointerLeave={() => inspect(null)}>
      {[0,1,2,3,4].map(i => <div key={i} className="h-rule" style={{ top: i * 25 + "%" }}>
        {line && <span>{format(high - i * (high - low) / 4, unit === "°" ? 6 : high - low < 5 ? 2 : high - low < 30 ? 1 : 0)}</span>}
      </div>)}
      {[0,1,2,3,4,5,6].map(i => <div key={i} className="v-rule" style={{ left: i / 6 * 100 + "%" }}>
        <span>{format((end - start) * (i / 6 - (start === 0 ? 0 : 1)))}s</span>
      </div>)}
      {line ? <>
        <svg viewBox="0 0 1000 300" preserveAspectRatio="none" role="img" aria-label={title + " over time"}>
          <defs><linearGradient id={gradient} x2="0" y2="1"><stop stopColor={color} stopOpacity=".32"/><stop offset="1" stopColor={color} stopOpacity=".015"/></linearGradient></defs>
          <path d={line + "L" + lastX + " 300H" + firstX + "Z"} fill={`url(#${gradient})`} />
          <path d={line} stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" strokeLinejoin="round" />
        </svg>
        {cursor != null && <div className="cross" style={{ left: pos(cursor) }} />}
        {current && <i className="dot" style={{ left: pos(current.t), top: 100 * (high - current.v) / (high - low) + "%" }} />}
      </> : <div className="plot-empty">No samples in this window</div>}
    </div>}
  </article>;
}
