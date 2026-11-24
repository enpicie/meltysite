// Searchable pattern list (phase-2-poc.md §UI Pattern panel; R6, D9, D10). A plain DOM list:
// the measured lists run to a few hundred rows, so no virtualization. Names are the displayed
// ones (edited, else the game's: src/names/names.ts withNames); search matches what is shown.
import type { ComposedPattern } from '../formats/compose';
import { el } from './dom';

/** A pattern as listed: `gameName` and `note` come from the name files. */
export type ListedPattern = ComposedPattern & { gameName?: string; note?: string };

/** Search: an id prefix, or a case-insensitive substring of the name. Empty matches all. */
export function matches(p: { id: number; name: string }, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  return String(p.id).startsWith(q) || p.name.toLowerCase().includes(q.toLowerCase());
}

/**
 * The search text after the view changes (caller ruling on acceptance review A9): a character
 * change clears it; a moon change keeps it, like the pattern and frame (R4), so the same
 * filtered moves can be compared across moons.
 */
export function queryAfter(change: 'character' | 'moon', query: string): string {
  return change === 'character' ? '' : query;
}

/** The list count: `<N> patterns`, or `<shown> of <N> patterns` while searching (2026-11-21 follow-up). */
export function countText(shown: number, total: number, query: string): string {
  return query.trim() ? `${shown} of ${total} patterns` : `${total} patterns`;
}

export class PatternList {
  private readonly search = el<HTMLInputElement>('search');
  private readonly list = el<HTMLOListElement>('plist');
  private readonly count = el<HTMLElement>('pcount');
  private patterns: ListedPattern[] = [];
  private layers: string[] = [];
  private filtered: ListedPattern[] = [];
  private selectedId: number | null = null;
  private readonly onSelect: (id: number) => void;

  constructor(onSelect: (id: number) => void) {
    this.onSelect = onSelect;
    this.search.addEventListener('input', () => this.refilter());
    // Inside the search box: ↑/↓ move through the filtered list, Enter and Esc leave the box.
    this.search.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        this.step(e.key === 'ArrowDown' ? 1 : -1);
      } else if (e.key === 'Enter') {
        this.search.blur();
      }
    });
    this.list.addEventListener('click', (e) => {
      const li = (e.target as HTMLElement).closest('li');
      if (li?.dataset.id !== undefined) this.onSelect(Number(li.dataset.id));
    });
  }

  get query(): string {
    return this.search.value;
  }

  /** Sets the search text and refilters (no callback). */
  setQuery(q: string): void {
    if (this.search.value === q) return;
    this.search.value = q;
    this.refilter();
  }

  focusSearch(): void {
    this.search.focus();
    this.search.select();
  }

  setPatterns(patterns: ListedPattern[], layers: string[]): void {
    this.patterns = patterns;
    this.layers = layers;
    this.refilter();
  }

  /** Highlights `id` and scrolls it into view (no callback). */
  showSelected(id: number | null): void {
    this.selectedId = id;
    for (const li of this.list.children as HTMLCollectionOf<HTMLLIElement>) {
      const on = Number(li.dataset.id) === id;
      li.setAttribute('aria-selected', String(on));
      if (on) li.scrollIntoView({ block: 'nearest' });
    }
  }

  /** ↑/↓: previous / next pattern in the filtered list, wrapping (phase 1 ruling 49). */
  step(d: number): void {
    const n = this.filtered.length;
    if (n === 0) return;
    const at = this.filtered.findIndex((p) => p.id === this.selectedId);
    const next = at < 0 ? (d > 0 ? 0 : n - 1) : (((at + d) % n) + n) % n;
    this.onSelect(this.filtered[next].id);
  }

  private refilter(): void {
    const q = this.search.value;
    this.filtered = this.patterns.filter((p) => matches(p, q));
    this.list.replaceChildren(...this.filtered.map((p) => this.row(p)));
    this.count.textContent = countText(this.filtered.length, this.patterns.length, q);
    this.showSelected(this.selectedId);
  }

  private row(p: ListedPattern): HTMLLIElement {
    const li = document.createElement('li');
    li.dataset.id = String(p.id);
    li.setAttribute('aria-selected', 'false');
    const id = document.createElement('span');
    id.className = 'pid';
    id.textContent = String(p.id);
    const name = document.createElement('span');
    name.className = 'pname';
    name.textContent = p.name;
    if (p.nameLayer !== undefined) {
      name.classList.add('borrowed');
      name.title = `name from ${this.layers[p.nameLayer]} (this layer's pattern has none)`;
    }
    const frames = document.createElement('span');
    frames.className = 'pframes';
    frames.textContent = `${p.frames.length}f`;
    li.append(id, name, frames);
    const game = p.gameName !== undefined && p.gameName !== p.name ? ` · game: ${p.gameName || '(no name)'}` : '';
    li.title = `${p.id} · ${p.name || '(no name)'}${game} · ${p.frames.length} frames · ${this.layers[p.layer]}${p.note ? `\n${p.note}` : ''}`;
    return li;
  }
}
