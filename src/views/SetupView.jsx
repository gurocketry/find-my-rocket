import { useTracker } from "../tracker/TrackerContext.jsx";

export function SetupView() {
  const { status, transportAvailable, baudRate, setBaudRate, toggleConnection } = useTracker();
  const issue = !transportAvailable || /failed|lost|unavailable|error|HTTPS|Chrome|Edge/i.test(status.detail);
  return <div className="data-card">
    {issue && <p role="status">{status.detail}</p>}
    {transportAvailable && <>
      <button className="primary" onClick={toggleConnection}>{status.connected ? "Disconnect" : "Connect board"}</button>
      <details><summary>Serial settings</summary>
        <label>Baud rate <select value={baudRate} disabled={status.connected} onChange={e => setBaudRate(Number(e.target.value))}>
          <option>115200</option><option>9600</option>
        </select></label>
      </details>
    </>}
  </div>;
}
