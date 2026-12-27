import { useEffect, useRef } from "react";
import { X } from "lucide-react";
export function Panel({ title, close, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog className="sheet" aria-label={title} ref={ref} onCancel={close}
    onClick={event => { if (event.target === ref.current) close(); }}>
    <div className="sheet-body">
      <header><h2>{title}</h2><button aria-label="Close" onClick={close}><X /></button></header>
      {children}
    </div>
  </dialog>;
}
