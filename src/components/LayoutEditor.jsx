import { useState } from "react";
import { ArrowUp, ArrowDown, Plus, X } from "lucide-react";
import { channels } from "../dashboard.js";
import { Panel } from "./Panel.jsx";

export function LayoutEditor({ preset, layout, save, close, available }) {
  const [draft, setDraft] = useState(layout);
  const [query, setQuery] = useState("");
  const swap = (i, j) => {
    const next = draft.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setDraft(next);
  };
  const options = [...channels.values()].filter(c => !draft.includes(c.key) &&
    (c.group + " " + c.title + " " + c.path).toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => Number(available(b)) - Number(available(a)));
  return <Panel title={preset + " graphs"} close={close}>
    <div className="editor">
      {draft.map((key, i) => {
        const { title, group } = channels.get(key);
        return <div key={key}>{title}<small>{group}</small>
          <button disabled={!i} aria-label={"Move up " + title} onClick={() => swap(i, i-1)}><ArrowUp /></button>
          <button disabled={i === draft.length - 1} aria-label={"Move down " + title} onClick={() => swap(i, i+1)}><ArrowDown /></button>
          <button aria-label={"Remove " + title} onClick={() => setDraft(draft.filter(k => k !== key))}><X /></button>
        </div>;
      })}
      <input type="search" placeholder="Search all telemetry fields" aria-label="Search fields" value={query} onChange={e => setQuery(e.target.value)} />
      <section>
        {options.map(c => <button key={c.key} onClick={() => { setDraft([...draft, c.key]); setQuery(""); }}>
          <Plus />{c.title}<small>{c.group} {available(c) && " · available"}</small>
        </button>)}
        {!options.length && <p>No more matching fields</p>}
      </section>
      <footer><button onClick={() => save(null)}>{preset === "Sensors" ? "Auto-detect" : "Reset preset"}</button>
        <button className="primary" disabled={!draft.length} onClick={() => save(draft)}>Save layout</button></footer>
    </div>
  </Panel>;
}
