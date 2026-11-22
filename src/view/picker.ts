// Character select and moon segmented control (phase-2-poc.md §UI; R3, R4, D6, D20). 2026-11-22
// (dispatch, requirement 5): the moon buttons show Noah's moon icons and C / F / H; the full name
// stays the accessible name and tooltip.
import { moonLabel, type Roster, type RosterEntry } from '../data/roster';
import { el, keepFocus } from './dom';

/** Value of the extra option for a `?char` base that isn't in the roster (D18). */
export const FILE_PREFIX = 'file:';

/** Icon file under public/moons/ and the one-letter label, for moons 0–2. */
const MOON_FACES: Record<number, { file: string; letter: string }> = {
  0: { file: 'crescent.png', letter: 'C' },
  1: { file: 'full.png', letter: 'F' },
  2: { file: 'half.png', letter: 'H' },
};

/**
 * What a moon button shows: an icon URL (null for an extra moon), its visible text, the key hint
 * (moons 0–2 only), and its accessible name and tooltip (the full moon name). Extra moons keep
 * their number as before (D6).
 */
export function moonButton(index: number, base = import.meta.env.BASE_URL): { icon: string | null; text: string; key: string | null; label: string; title: string | null } {
  const face = MOON_FACES[index];
  const name = moonLabel(index);
  return {
    icon: face ? `${base}moons/${face.file}` : null,
    text: face ? face.letter : name,
    key: face ? String(index + 1) : null,
    label: name,
    title: face ? `${name} moon (${index + 1})` : null,
  };
}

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

  /** One segment per index (C / F / H with icons, extras by number); empty hides the control. */
  setMoons(indices: number[], selected: number | null): void {
    this.moons.replaceChildren(
      ...indices.map((i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.dataset.index = String(i);
        const m = moonButton(i);
        if (m.icon) {
          const img = document.createElement('img');
          img.className = 'icon';
          img.src = m.icon;
          img.alt = '';
          b.append(img);
        }
        b.append(m.text);
        b.setAttribute('aria-label', m.label);
        if (m.key) {
          const k = document.createElement('span');
          k.className = 'key';
          k.textContent = m.key;
          k.setAttribute('aria-hidden', 'true');
          b.append(k);
        }
        if (m.title) b.title = m.title;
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
