import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toMajor } from "../payroll/money";

const naira = new Intl.NumberFormat("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 });
export const money = (n: number) => `₦${naira.format(toMajor(n))}`;
export const moneyShort = (n: number) => (Math.abs(n) >= 100_000_000 ? `₦${(toMajor(n) / 1e6).toFixed(1)}m` : `₦${whole.format(toMajor(n))}`);
export const count = (n: number) => whole.format(n);
export const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

export function go(route: string) { location.hash = route; }

export function Page({ title, intro, actions, children }: { title: string; intro?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="page-head">
        <div><h1>{title}</h1>{intro && <p>{intro}</p>}</div>
        {actions && <div className="actions">{actions}</div>}
      </header>
      {children}
    </>
  );
}

export function Badge({ tone = "plain", children }: { tone?: "plain" | "alert" | "good" | "wait"; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Notice({ tone = "plain", children }: { tone?: "plain" | "alert"; children: ReactNode }) {
  return <div className={`notice ${tone}`}>{children}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="drawer" aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="drawer-in">
        <header><h2>{title}</h2><button className="quiet" onClick={onClose}>Close</button></header>
        {children}
      </div>
    </dialog>
  );
}

/** For actions that are hard to undo: the first click asks, the second one acts. */
export function ConfirmButton({ children, question, yes, onConfirm, className, disabled }: { children: ReactNode; question: string; yes: string; onConfirm: () => void; className?: string; disabled?: boolean }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className={className} disabled={disabled} onClick={() => setAsking(true)}>{children}</button>;
  return <span className="confirm-inline" role="group" aria-label={question}><small>{question}</small><span className="actions"><button type="button" className="quiet" autoFocus onClick={() => setAsking(false)}>Cancel</button><button type="button" disabled={disabled} onClick={() => { setAsking(false); onConfirm(); }}>{yes}</button></span></span>;
}

/** Give a column `sort` to let people order the table by it. */
export interface Column<T> { head: string; cell: (row: T) => ReactNode; num?: boolean; sort?: (row: T) => string | number }

/** A table on wide screens. On phones each row becomes a labelled card, so nothing scrolls sideways. */
export function DataTable<T>({ rows, columns, keyOf, empty, pageSize = 25 }: { rows: T[]; columns: Column<T>[]; keyOf: (row: T) => string; empty: string; pageSize?: number }) {
  const [page, setPage] = useState(0);
  const [order, setOrder] = useState<{ head: string; down: boolean } | null>(null);
  const by = order && columns.find((c) => c.head === order.head)?.sort;
  const sorted = by ? [...rows].sort((a, b) => {
    const x = by(a), y = by(b);
    const way = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return order.down ? -way : way;
  }) : rows;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const at = Math.min(page, pages - 1);
  const sortBy = (head: string) => { setOrder(order?.head === head ? (order.down ? null : { head, down: true }) : { head, down: false }); setPage(0); };
  if (!rows.length) return <p className="empty">{empty}</p>;
  return (
    <>
      <div className="scroll">
        <table className="data-table">
          <thead><tr>{columns.map((c) => <th key={c.head} className={c.num ? "num" : ""} aria-sort={order?.head === c.head ? (order.down ? "descending" : "ascending") : undefined}>{c.sort ? <button type="button" className="sort" onClick={() => sortBy(c.head)}>{c.head}<span aria-hidden="true">{order?.head === c.head ? (order.down ? "↓" : "↑") : "↕"}</span></button> : c.head}</th>)}</tr></thead>
          <tbody>
            {sorted.slice(at * pageSize, (at + 1) * pageSize).map((row) => (
              <tr key={keyOf(row)}>{columns.map((c) => <td key={c.head} data-label={c.head || undefined} className={c.num ? "num" : ""}><div className="cell">{c.cell(row)}</div></td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="pager" aria-label="Table pages">
          <button className="quiet" disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</button>
          <span>{count(at * pageSize + 1)} to {count(Math.min(rows.length, (at + 1) * pageSize))} of {count(rows.length)}</span>
          <button className="quiet" disabled={at === pages - 1} onClick={() => setPage(at + 1)}>Next</button>
        </nav>
      )}
    </>
  );
}

const ToastContext = createContext<(text: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState("");
  const timer = useRef(0);
  const show = useCallback((t: string) => {
    setText(t);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setText(""), 5000);
  }, []);
  return <ToastContext.Provider value={show}>{children}<div className="toast" role="status" hidden={!text}>{text}</div></ToastContext.Provider>;
}
