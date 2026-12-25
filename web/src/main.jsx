import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

async function api(path, body) {
  const res = await fetch(path, body && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong."), { status: res.status });
  return data;
}

function useForm(initial, submit) {
  const [values, setValues] = useState(initial);
  const [state, setState] = useState({});
  const bind = (name) => ({ name, value: values[name], required: true, onChange: (e) => setValues({ ...values, [name]: e.target.value }) });
  const onSubmit = async (e) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      setState({ result: await submit(values) });
    } catch (err) {
      setState({ error: err.message });
    }
  };
  return { bind, onSubmit, ...state };
}

function Creator() {
  const form = useForm({ handle: "", minBudget: "", focusTopic: "", privateContact: "" }, (v) =>
    api("/api/creators", { ...v, minBudget: Number(v.minBudget) }),
  );
  const link = form.result && `${location.origin}${form.result.path}`;
  if (link) {
    return (
      <section>
        <h1>Your gatekeeper is live</h1>
        <p>Share this link:</p>
        <p className="card"><a href={form.result.path}>{link}</a></p>
        <p className="muted">Your identity: <code>{form.result.did}</code></p>
      </section>
    );
  }
  return (
    <section>
      <h1>Let only the right pitches through</h1>
      <p>Your rules are sealed in a secure enclave. Visitors learn whether they matched, never what your rules are.</p>
      <form onSubmit={form.onSubmit}>
        <label>Handle<input {...form.bind("handle")} pattern="[a-z0-9\-]{3,30}" placeholder="jane" /></label>
        <label>Minimum budget (USD)<input {...form.bind("minBudget")} type="number" min="0" step="1" placeholder="5000" /></label>
        <label>Focus topics, comma separated<input {...form.bind("focusTopic")} maxLength="200" placeholder="AI agents, fintech" /></label>
        <label>Private contact<input {...form.bind("privateContact")} maxLength="200" placeholder="you@example.com" /></label>
        <button disabled={form.busy}>{form.busy ? "Sealing your rules…" : "Create my gatekeeper"}</button>
        {form.error && <p className="error" role="alert">{form.error}</p>}
      </form>
    </section>
  );
}

function Pitch({ handle }) {
  const [missing, setMissing] = useState(false);
  useEffect(() => { api(`/api/creators/${handle}`).catch((e) => setMissing(e.status === 404)); }, [handle]);
  const form = useForm({ topic: "", budget: "", pitch: "" }, (v) =>
    api(`/api/creators/${handle}/pitches`, { ...v, budget: Number(v.budget) }),
  );
  if (missing) return <section><h1>No gatekeeper here</h1><p>Nobody has claimed /u/{handle}. <a href="/">Create one</a>.</p></section>;
  return (
    <section>
      <h1>Pitch {handle}</h1>
      <p>A secure enclave checks your pitch against private criteria.</p>
      <form onSubmit={form.onSubmit}>
        <label>Topic<input {...form.bind("topic")} maxLength="200" /></label>
        <label>Proposed budget (USD)<input {...form.bind("budget")} type="number" min="0" step="1" /></label>
        <label>Your pitch<textarea {...form.bind("pitch")} rows="5" maxLength="2000" /></label>
        <button disabled={form.busy}>{form.busy ? "Checking in the enclave…" : "Send pitch"}</button>
        {form.error && <p className="error" role="alert">{form.error}</p>}
      </form>
      {form.result && (
        <div className={`card ${form.result.matched ? "yes" : "no"}`} role="status">
          <strong>{form.result.matched ? "Matched" : "Not matched"}</strong>
          <p>{form.result.reason}</p>
          {form.result.attestationVerified && <p className="muted">Enclave attestation verified</p>}
        </div>
      )}
    </section>
  );
}

function Analytics() {
  const [s, setStats] = useState();
  useEffect(() => {
    const load = () => api("/api/stats").then(setStats).catch(() => {});
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);
  if (!s) return <p>Loading…</p>;
  const rate = s.evaluations ? Math.round((s.matched / s.evaluations) * 100) : 0;
  const tiles = [
    ["Identities onboarded", s.identities],
    ["Enclave evaluations", s.evaluations],
    ["Matched", s.evaluations ? `${rate}%` : "–"],
    ["Blocked", s.evaluations ? `${100 - rate}%` : "–"],
  ];
  return (
    <section>
      <h1>Live traction</h1>
      <div className="tiles">{tiles.map(([k, v]) => <div className="card" key={k}><span className="muted">{k}</span><b>{v}</b></div>)}</div>
      <h2>Recent evaluations</h2>
      {s.recent.length === 0 ? <p className="muted">No evaluations yet.</p> : (
        <table>
          <thead><tr><th>Time</th><th>Result</th><th>Attested</th><th>Record hash</th></tr></thead>
          <tbody>{s.recent.map((e) => (
            <tr key={e.id}>
              <td>{new Date(e.at).toLocaleString()}</td>
              <td>{e.matched ? "Matched" : "Blocked"}</td>
              <td>{e.attestationVerified ? "Yes" : "No"}</td>
              <td><code title={e.hash}>{e.hash.slice(0, 12)}</code></td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}

function App() {
  const [status, setStatus] = useState();
  useEffect(() => { api("/api/status").then(setStatus).catch(() => {}); }, []);
  const handle = location.pathname.match(/^\/u\/([a-z0-9-]{3,30})\/?$/)?.[1];
  return (
    <>
      <nav><a href="/" className="brand">Gatekeeper AI</a><a href="/analytics">Analytics</a></nav>
      <main>
        {status && !status.ready && (
          <p className="banner">Not connected to Terminal 3 yet, so creating and pitching are off. Missing: {status.missing.join(", ")}</p>
        )}
        {handle ? <Pitch handle={handle} /> : location.pathname === "/analytics" ? <Analytics /> : <Creator />}
      </main>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
