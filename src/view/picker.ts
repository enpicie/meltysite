// Character select and moon segmented control (phase-2-poc.md §UI; R3, R4, D6, D20).
import { moonLabel, type Roster, type RosterEntry } from '../data/roster';
import { el, keepFocus } from './dom';

/** Value of the extra option for a `?char` base that isn't in the roster (D18). */
export const FILE_PREFIX = 'file:';

export class Picker {
  private readonly select = el<HTMLSelectElement>('char');
  private readonly moons = el<HTMLElement>('moons');

  constructor(onCharacter: (value: string) => void, onMoon: (index: number) => void) {
    this.select.addEventListener('change', () => {
      onCharacter(this.select.value);
      this.select.blur(); // hand the keyboard back to the shortcuts
    });
    this.moons.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.index !== undefined) onMoon(Number(b.dataset.index));
    });
  }

  /**
   * Two optgroups (D20), plus an optional single-file entry for a non-roster `?char` (D18).
   * `display` gives each entry's shown name (edited, else the roster's).
   */
  setRoster(roster: Roster, fileChar: string | null, display: (e: RosterEntry) => string = (e) => e.display): void {
    const group = (label: string, entries: { value: string; text: string }[]) => {
      const g = document.createElement('optgroup');
      g.label = label;
      for (const e of entries) {
        const o = document.createElement('option');
        o.value = e.value;
        o.textContent = e.text;
        g.append(o);
      }
      return g;
    };
    const groups: HTMLOptGroupElement[] = [];
    if (fileChar) groups.push(group('From ?char', [{ value: FILE_PREFIX + fileChar, text: `${fileChar} (single file)` }]));
    if (roster.main.length) groups.push(group('Characters', roster.main.map((e) => ({ value: e.key, text: display(e) }))));
    if (roster.special.length) groups.push(group('Specials & bosses', roster.special.map((e) => ({ value: e.key, text: display(e) }))));
    this.select.replaceChildren(...groups);
    this.select.disabled = groups.length === 0;
  }

  /** Shows `value` as selected without firing a change. */
  showCharacter(value: string): void {
    this.select.value = value;
  }

  /** One segment per index (Crescent / Full / Half, extras by number); empty hides the control. */
  setMoons(indices: number[], selected: number | null): void {
    this.moons.replaceChildren(
      ...indices.map((i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.dataset.index = String(i);
        b.textContent = moonLabel(i);
        if (i <= 2) {
          const k = document.createElement('span');
          k.className = 'key';
          k.textContent = String(i + 1);
          k.setAttribute('aria-hidden', 'true');
          b.append(k);
          b.title = `${moonLabel(i)} moon (${i + 1})`;
        }
        keepFocus(b);
        return b;
      }),
    );
    this.showMoon(selected);
  }

  showMoon(selected: number | null): void {
    for (const b of this.moons.querySelectorAll('button')) {
      b.setAttribute('aria-checked', String(Number(b.dataset.index) === selected));
    }
  }
}
