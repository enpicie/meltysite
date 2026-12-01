/**
 * One tab per region, the first open: the home page's Discord modal, which is the only
 * thing that uses this. (The events page used to; since 2026-11-30 it filters one scroll
 * with FilterPills.tsx instead of swapping panels, so it is a radiogroup, not tabs.)
 * WAI-ARIA tabs with automatic activation: arrow keys (and Home/End) move between tabs and
 * show that region; only the selected tab is in the Tab order. `idPrefix` keeps the ids
 * unique on the page.
 */
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface RegionTab {
  name: string;
  content: ReactNode;
}

export function RegionTabs({ idPrefix, tabs }: { idPrefix: string; tabs: readonly RegionTab[] }) {
  const [selected, setSelected] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (index: number) => {
    setSelected(index);
    buttons.current[index]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = tabs.length - 1;
    const next = { ArrowRight: selected === last ? 0 : selected + 1, ArrowLeft: selected === 0 ? last : selected - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  };

  return (
    <div className="regions">
      <div className="tabs" role="tablist" aria-label="Regions" onKeyDown={onKeyDown}>
        {tabs.map((tab, index) => (
          <button
            key={tab.name}
            type="button"
            role="tab"
            className="tab"
            id={`${idPrefix}-tab-${index}`}
            aria-controls={`${idPrefix}-panel-${index}`}
            aria-selected={index === selected}
            tabIndex={index === selected ? 0 : -1}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            onClick={() => select(index)}
          >
            {tab.name}
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.name}
          role="tabpanel"
          className="stack"
          id={`${idPrefix}-panel-${index}`}
          aria-labelledby={`${idPrefix}-tab-${index}`}
          hidden={index !== selected}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
