import { useState } from "react";
import { API, API_BASE, EVENTS, openApi, samplePayload } from "../../settings/api";
import { INTEGRATIONS } from "../../settings/defaults";
import { copyText, saveFile } from "../../ui/files";
import { Badge, DataTable, Drawer, Field, Notice, plural, useToast } from "../../ui/kit";
import { Later, Tick, useSave } from "./parts";

export function Apps() {
  const { settings, save } = useSave();
  const [kind, setKind] = useState("All");
  const kinds = ["All", ...new Set(INTEGRATIONS.map((i) => i.kind))];
  return (
    <>
      <p>Systems a factory is likely to use beside this one. None is connected yet. Mark the ones you need, and they get built first.</p>
      <div className="tabs" role="group" aria-label="Kind of app">{kinds.map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}</div>
      <ul className="apps">{INTEGRATIONS.filter((i) => kind === "All" || i.kind === kind).map((i) => { const on = settings.wanted.includes(i.id); return <li key={i.id}>
        <div><h3>{i.name}</h3><small>{i.kind}</small></div><p>{i.does}</p><small>Connects by {i.how}. Planned: {i.phase.toLowerCase()}.</small>
        <button className={on ? "" : "quiet"} aria-pressed={on} onClick={() => save({ wanted: on ? settings.wanted.filter((x) => x !== i.id) : [...settings.wanted, i.id] }, `${on ? "No longer needs" : "Needs"} ${i.name}`)}>{on ? "We need this" : "Mark as needed"}</button></li>; })}</ul>
    </>
  );
}

/** Only public https addresses. The server must check again after looking up the address. */
export function webhookProblem(url: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return "Enter a full address, such as https://example.com/hook."; }
  if (u.protocol !== "https:") return "The address must start with https://.";
  if (u.username || u.password) return "Don't put a name or password in the address.";
  if (!u.hostname.includes(".") || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/.test(u.hostname) || /\.(local|internal|localhost)$/.test(u.hostname)) return "Use a public address, not one inside a private network.";
  return null;
}

export function Webhooks() {
  const { settings, save } = useSave();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [sample, setSample] = useState("leave.approved");
  const problem = url ? webhookProblem(url) : null;
  return (
    <>
      <p>A webhook tells another system the moment something happens here. It sends IDs only, never names or salaries.</p>
      <div className="actions"><button onClick={() => { setUrl(""); setEvents([]); setOpen(true); }}>Add a webhook</button></div>
      <DataTable rows={settings.webhooks} keyOf={(w) => w.id} empty="No webhooks yet." columns={[
        { head: "Address", cell: (w) => <b className="wrap">{w.url}</b> }, { head: "Events", cell: (w) => w.events.join(", ") }, { head: "Status", cell: (w) => <Badge tone={w.on ? "good" : "plain"}>{w.on ? "On" : "Off"}</Badge> },
        { head: "", cell: (w) => <span className="actions"><button className="quiet" onClick={() => save({ webhooks: settings.webhooks.map((x) => (x === w ? { ...w, on: !w.on } : x)) }, `Turned a webhook ${w.on ? "off" : "on"}`)}>{w.on ? "Turn off" : "Turn on"}</button><button className="quiet" onClick={() => save({ webhooks: settings.webhooks.filter((x) => x !== w) }, "Removed a webhook", "Webhook removed")}>Remove</button></span> },
      ]} />
      <Later>Nothing is sent yet. The server will sign every message, retry for 24 hours if the other system is down, and keep a list of what was sent.</Later>
      <div className="split"><section><h2>What gets sent</h2><Field label="Event"><select id="sample-event" value={sample} onChange={(e) => setSample(e.target.value)}>{Object.entries(EVENTS).map(([e, does]) => <option key={e} value={e}>{does} ({e})</option>)}</select></Field><pre>{samplePayload(sample)}</pre><button className="quiet" onClick={async () => toast(await copyText(samplePayload(sample), "Sample copied"))}>Copy sample</button></section>
        <section><h2>Rules for the receiving system</h2><ol className="numbered"><li>Check the signature before trusting a message.</li><li>Answer within 10 seconds, then do the work.</li><li>Use the message ID to ignore repeats.</li><li>Fetch details from the REST API with your own service account.</li></ol></section></div>
      {open && <Drawer title="Add a webhook" onClose={() => setOpen(false)}><form onSubmit={(e) => { e.preventDefault(); if (webhookProblem(url)) return; save({ webhooks: [...settings.webhooks, { id: `w${Date.now()}`, url, events, on: true }] }, `Added a webhook for ${plural(events.length, "event")}`, "Webhook added"); setOpen(false); }}>
        <Field label="Address"><input id="hook-url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value.trim())} placeholder="https://" required /></Field>{problem && <Notice tone="alert">{problem}</Notice>}
        <fieldset><legend>Send when</legend>{Object.entries(EVENTS).map(([ev, does]) => <Tick key={ev} id={`event-${ev}`} label={does} note={ev} on={events.includes(ev)} set={(on) => setEvents(on ? [...events, ev] : events.filter((x) => x !== ev))} />)}</fieldset>
        <button disabled={!url || !!problem || !events.length}>Add webhook</button></form></Drawer>}
    </>
  );
}

export function RestApi() {
  const toast = useToast();
  const [group, setGroup] = useState("Employees");
  const total = Object.values(API).flat().length;
  const first = API[group][0];
  const curl = `curl -X ${first.method} "${API_BASE}${first.path.replace(/\{\w+\}/g, "KM-00002")}" \\\n  -H "Authorization: Bearer $ACCESS_TOKEN"${first.method === "POST" ? ' \\\n  -H "Idempotency-Key: a-new-id-for-each-request" \\\n  -H "Content-Type: application/json" \\\n  -d @request.json' : ""}`;
  return (
    <>
      <p>{total} endpoints cover every module. This list is the draft contract for the backend, so nothing answers at this address yet.</p>
      <div className="two role-pick"><Field label="Module"><select id="api-group" value={group} onChange={(e) => setGroup(e.target.value)}>{Object.entries(API).map(([g, rows]) => <option key={g} value={g}>{g} ({rows.length})</option>)}</select></Field>
        <div className="actions"><button onClick={async () => toast(await saveFile("factory-hris-openapi.json", JSON.stringify(openApi(), null, 2)))}>Download the OpenAPI file</button></div></div>
      <DataTable key={group} rows={API[group]} keyOf={(e) => e.method + e.path} empty="" columns={[{ head: "Endpoint", cell: (e) => <code><b>{e.method}</b> {e.path}</code> }, { head: "What it does", cell: (e) => e.does }, { head: "Access needed", cell: (e) => <code>{e.scope}</code> }]} />
      <div className="split"><section><h2>Example request</h2><pre>{curl}</pre><button className="quiet" onClick={async () => toast(await copyText(curl, "Example copied"))}>Copy example</button></section>
        <section><h2>How it will work</h2><dl className="rows">{[["Base address", API_BASE], ["Sign-in", "Service account, access token for 1 hour"], ["Limit", "120 requests a minute per account"], ["Long lists", "100 rows a page, with a cursor"], ["Repeated requests", "Same key, done once"], ["Changes", "New version number for breaking changes"]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section></div>
    </>
  );
}
