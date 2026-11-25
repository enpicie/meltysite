// Character field and moon segmented control (phase-2-poc.md §UI; R3, R4, D6, D20). 2026-11-22
// (dispatch, requirement 5): the moon buttons show Noah's moon icons and C / F / H; the full name
// stays the accessible name and tooltip. 2026-11-24 (dispatch, tool bar): the character <select> is
// a typeable combobox (the site's shared one, site-shared/combobox/), and the moon buttons drop the 1 / 2 / 3 key hint.
import { moonLabel, type Roster, type RosterEntry } from '../data/roster';
import { Combobox } from 'meltysite-site-shared/combobox';
import type { ComboGroup } from 'meltysite-site-shared/combobox/filter';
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
 * What a moon button shows: an icon URL (null for an extra moon), its visible text (the letter,
 * or the number for an extra moon, D6), and its accessible name and tooltip (the full moon name;
 * the tooltip also names the 1 / 2 / 3 key).
 */
export function moonButton(index: number, base = import.meta.env.BASE_URL): { icon: string | null; text: string; label: string; title: string | null } {
  const face = MOON_FACES[index];
  const name = moonLabel(index);
  return {
    icon: face ? `${base}moons/${face.file}` : null,
    text: face ? face.letter : name,
    label: name,
    title: face ? `${name} moon (${index + 1})` : null,
  };
}

export class Picker {
  private readonly character: Combobox;
  private readonly moons = el<HTMLElement>('moons');

  constructor(onCharacter: (value: string) => void, onMoon: (index: number) => void) {
    // After a pick the field lets go of the keyboard, so the page-wide shortcuts work again.
    this.character = new Combobox(el<HTMLElement>('char-host'), { label: 'Character', onPick: onCharacter, blurAfterPick: true });
    this.character.setDisabled(true);
    this.moons.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b?.dataset.index !== undefined) onMoon(Number(b.dataset.index));
    });
  }

  /**
   * Up to three groups (D20): an optional single-file entry for a non-roster `?char` (D18), then
   * "Characters" and "Specials & bosses". `display` gives each entry's shown name (edited, else
   * the roster's); the field lists each group alphabetical by that name.
   */
  setRoster(roster: Roster, fileChar: string | null, display: (e: RosterEntry) => string = (e) => e.display): void {
    const entries = (list: RosterEntry[]) => list.map((e) => ({ value: e.key, label: display(e) }));
    const groups: ComboGroup[] = [];
    if (fileChar) groups.push({ label: 'From ?char', options: [{ value: FILE_PREFIX + fileChar, label: `${fileChar} (single file)` }] });
    if (roster.main.length) groups.push({ label: 'Characters', options: entries(roster.main) });
    if (roster.special.length) groups.push({ label: 'Specials & bosses', options: entries(roster.special) });
    this.character.setGroups(groups);
    this.character.setDisabled(groups.length === 0);
  }

  /** Shows `value` as selected without calling back. */
  showCharacter(value: string): void {
    this.character.setValue(value);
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
