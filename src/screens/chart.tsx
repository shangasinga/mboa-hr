import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { SeeAs } from "../auth/session";
import { levelOf } from "../core/people";
import { CARD, depthBelow, layoutTree, openToLevel } from "../core/tree";
import type { Employee } from "../data/types";
import { useStore } from "../state/store";
import { Badge, Field, Page, count, plural } from "../ui/kit";
import { useVisibleEmployees } from "./employees";

const EDGE = 48;
const ZOOMS = [0.1, 0.18, 0.3, 0.45, 0.6, 0.8, 1, 1.25, 1.5, 2];
const initials = (name: string) => name.split(" ").map((x) => x[0]).slice(0, 2).join("");

/** The whole company as one tree. Only the cards inside the window are drawn, so 5,000 people stay fast. */
export function OrgChart({ id }: { id?: string }) {
  const { state, org, company } = useStore();
  const visible = useVisibleEmployees();
  const top = useMemo(() => state.employees.filter((e) => !e.managerId && e.status === "Active").sort((a, b) => org.below(b.id).size - org.below(a.id).size)[0], [state.employees, org]);
  const start = org.get(id)?.status === "Active" ? org.get(id) : undefined;
  const active = useMemo(() => state.employees.filter(e => e.status === "Active"), [state.employees]);
  const roles = useMemo(() => [...new Set(active.map(e => e.role))].sort(), [active]);
  const [role, setRole] = useState("");
  const pathTo = useCallback((e: Employee) => [e, ...org.chain(e.id)].filter((x) => org.reports(x.id).length).map((x) => x.id), [org]);

  const [rootId, setRootId] = useState(top.id);
  const root = org.get(rootId) ?? top;
  const [open, setOpen] = useState<Set<string>>(() => new Set(start ? pathTo(start) : openToLevel(top, 2, org)));
  const [chosen, setChosen] = useState(start?.id ?? top.id);
  const [zoom, setZoom] = useState(() => (innerWidth < 700 ? 0.8 : 1));
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, w: 900, h: 600 });
  const layout = useMemo(() => layoutTree(root, open, org), [root, open, org]);
  const levels = useMemo(() => depthBelow(root, org), [root, org]);

  // Leave room to centre even the first and last cards in a wide team.
  const left = Math.max(EDGE, (view.w - CARD.width * zoom) / 2);
  const read = () => { const b = box.current; if (b) setView({ x: b.scrollLeft, y: b.scrollTop, w: b.clientWidth, h: b.clientHeight }); };
  useLayoutEffect(() => { read(); const watch = new ResizeObserver(read); watch.observe(box.current!); return () => watch.disconnect(); }, []);

  /** After the tree changes, keep one card in view: in the middle, or exactly where it was on screen. */
  const keep = useRef<{ id: string; at?: [number, number] } | null>({ id: start?.id ?? top.id });
  useLayoutEffect(() => {
    const b = box.current, want = keep.current;
    if (!b || !want || view.w !== b.clientWidth) return;
    const card = layout.people.find((p) => p.employee.id === want.id);
    if (!card) return;
    const offset = Math.max(EDGE, (b.clientWidth - CARD.width * zoom) / 2);
    const x = offset + card.x * zoom, y = EDGE + card.y * zoom;
    const at = want.at ?? [(b.clientWidth - CARD.width * zoom) / 2, card.y ? b.clientHeight * 0.3 : EDGE];
    b.scrollTo(x - at[0], y - at[1]);
    keep.current = null;
    read();
  }, [layout, zoom, view.w]);
  const whereIs = (personId: string): [number, number] | undefined => { const c = layout.people.find((p) => p.employee.id === personId), b = box.current; return c && b ? [left + c.x * zoom - b.scrollLeft, EDGE + c.y * zoom - b.scrollTop] : undefined; };

  const find = useCallback((e: Employee) => {
    if (e.id !== rootId && !org.chain(e.id).some((x) => x.id === rootId)) setRootId(top.id);
    keep.current = { id: e.id };
    setOpen((old) => new Set([...old, ...pathTo(e)]));
    setChosen(e.id);
    setZoom(old => Math.max(old, 1));
    setRole("");
    setQ("");
  }, [org, pathTo, rootId, top.id]);
  useEffect(() => { if (start) find(start); /* The address changed to another person. */ }, [id]);

  const toggle = (e: Employee) => {
    keep.current = { id: e.id, at: whereIs(e.id) };
    setChosen(e.id);
    setOpen((old) => { const next = new Set(old); if (!next.delete(e.id)) next.add(e.id); return next; });
  };
  const showLevels = (n: number) => { keep.current = { id: root.id }; setOpen(openToLevel(root, n, org)); setChosen(root.id); };
  const changeZoom = (z: number) => { keep.current = { id: layout.people.some((p) => p.employee.id === chosen) ? chosen : root.id }; if (z === zoom) setOpen(new Set(open)); setZoom(z); };
  const step = (by: number) => changeZoom(ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.reduce((best, z, i) => (Math.abs(z - zoom) < Math.abs(ZOOMS[best] - zoom) ? i : best), 0) + by))]);
  const fit = () => changeZoom(Math.min(1, Math.max(ZOOMS[0], Math.min((view.w - EDGE * 2) / layout.width, (view.h - EDGE * 2) / layout.height))));
  const rootAt = (e: Employee) => { keep.current = { id: e.id }; setRootId(e.id); setOpen(new Set([e.id])); setChosen(e.id); };

  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const down = (e: PointerEvent<HTMLDivElement>) => { if (e.pointerType !== "mouse" || (e.target as Element).closest("button")) return; const b = box.current!; drag.current = { x: e.clientX, y: e.clientY, left: b.scrollLeft, top: b.scrollTop }; b.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent<HTMLDivElement>) => { const d = drag.current; if (d) box.current!.scrollTo(d.left - (e.clientX - d.x), d.top - (e.clientY - d.y)); };

  const seen = useMemo(() => {
    const spare = 300, x0 = (view.x - left - spare) / zoom, x1 = (view.x - left + view.w + spare) / zoom, y0 = (view.y - EDGE - spare) / zoom, y1 = (view.y - EDGE + view.h + spare) / zoom;
    const inside = (x: number, y: number, w: number, h: number) => x < x1 && x + w > x0 && y < y1 && y + h > y0;
    return {
      people: layout.people.filter((p) => inside(p.x, p.y, CARD.width, CARD.height)),
      blocks: layout.blocks.filter((b) => inside(b.x, b.y, b.width, b.height)),
      links: layout.links.filter((l) => inside(Math.min(l.from[0], l.to[0]), l.from[1], Math.abs(l.to[0] - l.from[0]) + 1, l.to[1] - l.from[1])),
    };
  }, [layout, view, zoom, left]);

  const words = q.toLowerCase().trim();
  const searching = Boolean(role) || words.length > 1;
  const found = searching ? active.filter(x => (!role || x.role === role) && `${x.name} ${x.id} ${x.role}`.toLowerCase().includes(words)) : [];
  const me = org.get(state.user.employeeId);
  const who = org.get(chosen) ?? root;
  const manager = org.get(who.managerId);
  const shown = openToLevel(root, levels, org).size === [...open].filter((x) => x === root.id || org.chain(x).some((m) => m.id === root.id)).length;

  return (
    <Page title="Org chart" intro={`${count(org.below(top.id).size + 1)} people, from ${top.name} to the newest casual. Everyone appears under the person they report to.`}>
      <div className="chart-tools">
        <Field label="Job role"><select value={role} onChange={ev => setRole(ev.target.value)}><option value="">All roles</option>{roles.map(name => <option key={name}>{name}</option>)}</select></Field>
        <div className="chart-find"><Field label="Find a person"><input id="chart-search" type="search" value={q} onChange={(ev) => setQ(ev.target.value)} onKeyDown={(ev) => { if (ev.key === "Enter" && found[0]) find(found[0]); }} placeholder="Name, ID or designation" /></Field></div>
        <Field label="Show"><select id="chart-levels" value="" onChange={(ev) => showLevels(Number(ev.target.value))}><option value="" disabled>{shown ? "Everyone" : "Choose levels"}</option>{Array.from({ length: Math.max(0, levels - 2) }, (_, i) => <option key={i} value={i + 2}>{i + 2} levels</option>)}<option value={levels}>Everyone</option></select></Field>
        {me && <button className="quiet" onClick={() => find(me)}>Find me</button>}
        <div className="zoom" role="group" aria-label="Zoom"><button className="quiet" aria-label="Zoom out" disabled={zoom <= ZOOMS[0]} onClick={() => step(-1)}>−</button><button className="quiet" aria-label="Reset zoom to 100%" onClick={() => changeZoom(1)}>{Math.round(zoom * 100)}%</button><button className="quiet" aria-label="Zoom in" disabled={zoom >= ZOOMS.at(-1)!} onClick={() => step(1)}>+</button><button className="quiet" onClick={fit}>Fit</button></div>
      </div>
      {searching && <div><p role="status">{count(found.length)} matches{found.length > 8 && " · First 8 shown. Narrow by name or ID."}</p>
        <ul className="chips pick">{found.slice(0, 8).map(x => <li key={x.id}><button className="quiet" onClick={() => find(x)}>{x.name}<small>{x.id} · {x.role}, {x.site}</small></button></li>)}</ul></div>}
      <nav className="actions" aria-label="Reporting line">{org.chain(who.id).reverse().map(manager => <Fragment key={manager.id}><button className="link" onClick={() => find(manager)}>{manager.name} · {manager.role}</button><span aria-hidden="true">›</span></Fragment>)}<b>{who.name}</b></nav>
      <section className="chosen" aria-live="polite">
        <div><h2>{who.name}</h2><p>{who.role}, {who.department}, {who.site}{company.isAway(who.id) && <> <Badge tone="wait">Away today</Badge></>}</p></div>
        <dl><div><dt>Level</dt><dd>{levelOf(who, org).number}</dd></div><div><dt>Reports to</dt><dd>{manager ? <button className="link" onClick={() => find(manager)}>{manager.name}</button> : "Nobody"}</dd></div><div><dt>Direct reportees</dt><dd>{count(org.reports(who.id).length)}</dd></div><div><dt>Everyone below</dt><dd>{count(org.below(who.id).size)}</dd></div></dl>
        <div className="actions">{root.id !== top.id && <button onClick={() => rootAt(top)}>Back to whole company</button>}{org.reports(who.id).length > 0 && who.id !== root.id && <button className="quiet" onClick={() => rootAt(who)}>Show only this team</button>}{(who.id === state.user.employeeId || visible.some((employee) => employee.id === who.id)) && <a className="button quiet profile-full-record-link" href={`#employee-${who.id}`}>Open full record</a>}<SeeAs id={who.id} /></div>
      </section>
      <div className="tree" ref={box} onScroll={read} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} role="region" aria-label="Org chart. Scroll or drag to move." tabIndex={0}>
        <div className="tree-size" style={{ width: layout.width * zoom + left * 2, height: layout.height * zoom + EDGE * 2 }}>
          <div className="tree-in" style={{ transform: `translate(${left}px, ${EDGE}px) scale(${zoom})` }}>
            <svg width="1" height="1" aria-hidden="true">{seen.links.map((l) => { const y = l.from[1] + 32; return <path key={`${l.from}-${l.to}`} d={`M${l.from[0]} ${l.from[1]}V${y}H${l.to[0]}V${l.to[1]}`} />; })}</svg>
            {seen.blocks.map((b) => <div key={b.managerId} className="block" style={{ left: b.x, top: b.y, width: b.width, height: b.height }} />)}
            {seen.people.map(({ employee: e, x, y, reports, open: isOpen }) => (
              <div key={e.id} className="card" style={{ left: x, top: y, width: CARD.width, height: CARD.height }}>
                <button className="who" data-id={e.id} aria-pressed={chosen === e.id} onClick={() => find(e)}><i aria-hidden="true">{initials(e.name)}</i><span><b>{e.name}</b><small>{e.role}</small><small>{e.id === state.user.employeeId ? "You" : e.site}</small></span></button>
                {reports > 0 && <button className="more" aria-expanded={isOpen} aria-label={`${isOpen ? "Hide" : "Show"} ${plural(reports, "reportee")} of ${e.name}`} onClick={() => toggle(e)}>{count(reports)} {isOpen ? "−" : "+"}</button>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </Page>
  );
}
