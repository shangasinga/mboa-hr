import { useState, type FormEvent, type ReactNode } from "react";
import type { Employee } from "../../data/types";
import { useStore } from "../../state/store";
import { Field, useToast } from "../../ui/kit";

export const formOf = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };

/** Says plainly what a setting can't do until the server exists. */
export const Later = ({ children }: { children: ReactNode }) => <p className="later"><b>Needs the backend.</b> {children}</p>;

export function Tick({ id, label, note, on, off, set }: { id: string; label: string; note?: string; on: boolean; off?: boolean; set: (on: boolean) => void }) {
  return <label className="tick"><input id={id} type="checkbox" checked={on} disabled={off} onChange={(e) => set(e.target.checked)} /><span>{label}{note && <small>{note}</small>}</span></label>;
}

/** Finds one active employee by name or ID. */
export function PickEmployee({ id, label, value, onPick, skip }: { id: string; label: string; value?: Employee; onPick: (e?: Employee) => void; skip?: (e: Employee) => boolean }) {
  const { state } = useStore();
  const [q, setQ] = useState(value?.name ?? "");
  const words = q.toLowerCase().trim();
  const found = !value && words.length > 1 ? state.employees.filter((e) => e.status === "Active" && !skip?.(e) && `${e.name} ${e.id}`.toLowerCase().includes(words)).slice(0, 6) : [];
  return <div className="picker-box"><Field label={label}><input id={id} type="search" value={q} onChange={(e) => { setQ(e.target.value); onPick(undefined); }} placeholder="Name or ID" /></Field>
    {found.length > 0 && <ul className="pick">{found.map((e) => <li key={e.id}><button type="button" className="quiet" onClick={() => { onPick(e); setQ(e.name); }}>{e.name}<small>{e.id}, {e.role}, {e.site}</small></button></li>)}</ul>}</div>;
}

export function useSave() {
  const { state, dispatch } = useStore();
  const toast = useToast();
  return { settings: state.settings, save: (change: Partial<typeof state.settings>, what: string, say = "Saved") => { dispatch({ type: "saveSettings", change, what }); toast(say); } };
}
