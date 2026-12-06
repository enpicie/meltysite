/**
 * A small uppercase label over a set of items (`NEXT MAJOR`, `MECHANICAL`).
 * It renders nothing at all — the label
 * included — when there are no items: the label never appears with nothing under it, so both
 * pages get the rule from here and neither page implements it.
 *
 * It takes the items themselves and a function that renders one, rather than rendered
 * children, because that is the only way it can tell a group holding nothing from a group
 * holding something: a child that rendered to nothing is still a child. `items` missing or
 * empty is the same thing — nothing to show.
 */
import type { ReactNode } from "react";

export function SubGroup<T>({ label, items, children }: { label: string; items: readonly T[] | undefined; children: (item: T, index: number) => ReactNode }) {
  if (!items?.length) return null;
  return (
    <div className="subgroup">
      <h3 className="subgroup-label">{label}</h3>
      <div className="subgroup-items">{items.map((item, index) => children(item, index))}</div>
    </div>
  );
}
