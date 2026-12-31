import type { Employee } from "../data/types";
import type { Org } from "./people";

/** Card and gap sizes, in pixels. The screen and the layout must use the same numbers. */
export const CARD = { width: 196, height: 84, gapX: 18, gapY: 52, pad: 14 };

export interface Placed { employee: Employee; x: number; y: number; reports: number; open: boolean }
/** Reportees without a team of their own are set in a block, so a team of 30 stays readable. */
export interface Block { managerId: string; x: number; y: number; width: number; height: number; size: number }
export interface Link { from: [number, number]; to: [number, number] }
export interface Layout { people: Placed[]; blocks: Block[]; links: Link[]; width: number; height: number }

const columnsFor = (n: number) => (n <= 18 ? 3 : 4);
/** Two or three people read better as ordinary cards than inside a frame. */
const SMALL = 3;

export function layoutTree(root: Employee, open: Set<string>, org: Org): Layout {
  const out: Layout = { people: [], blocks: [], links: [], width: 0, height: 0 };
  const { width: W, height: H, gapX, gapY, pad } = CARD;
  const byName = (a: Employee, b: Employee) => org.reports(b.id).length - org.reports(a.id).length || a.name.localeCompare(b.name);

  /** Places one person and everything open below them, and returns the width used and the card's centre. */
  function place(e: Employee, x: number, y: number): { width: number; centre: number } {
    const team = org.reports(e.id);
    const isOpen = open.has(e.id) && team.length > 0;
    const put = (at: number) => { out.people.push({ employee: e, x: at, y, reports: team.length, open: isOpen }); out.height = Math.max(out.height, y + H); };
    if (!isOpen) { put(x); return { width: W, centre: x + W / 2 }; }

    const single = team.filter((r) => !org.reports(r.id).length).sort(byName);
    const framed = single.length > SMALL;
    const leaders = [...team.filter((r) => org.reports(r.id).length).sort(byName), ...(framed ? [] : single)];
    const others = framed ? single : [];
    const top = y + H + gapY;
    const tops: number[] = [];
    let next = x;
    for (const r of leaders) {
      const child = place(r, next, top);
      tops.push(child.centre);
      next += child.width + gapX;
    }
    if (others.length) {
      const columns = columnsFor(others.length);
      const width = columns * W + (columns - 1) * pad + pad * 2;
      const height = Math.ceil(others.length / columns) * (H + pad) + pad;
      out.blocks.push({ managerId: e.id, x: next, y: top, width, height, size: others.length });
      others.forEach((r, i) => out.people.push({ employee: r, x: next + pad + (i % columns) * (W + pad), y: top + pad + Math.floor(i / columns) * (H + pad), reports: 0, open: false }));
      out.height = Math.max(out.height, top + height);
      tops.push(next + width / 2);
      next += width + gapX;
    }
    const width = Math.max(W, next - gapX - x);
    const centre = (tops[0] + tops[tops.length - 1]) / 2;
    put(centre - W / 2);
    for (const t of tops) out.links.push({ from: [centre, y + H], to: [t, top] });
    return { width, centre };
  }

  out.width = place(root, 0, 0).width;
  return out;
}

/** Everyone who must be open for the chart to show this many levels. */
export function openToLevel(root: Employee, levels: number, org: Org): Set<string> {
  const open = new Set<string>();
  let row = [root];
  for (let level = 1; level < levels && row.length; level++) {
    for (const e of row) if (org.reports(e.id).length) open.add(e.id);
    row = row.flatMap((e) => org.reports(e.id));
  }
  return open;
}

export function depthBelow(root: Employee, org: Org): number {
  let depth = 0;
  for (let row = [root]; row.length; row = row.flatMap((e) => org.reports(e.id))) depth++;
  return depth;
}
