// Character field and moon segmented control (phase-2-poc.md §UI; R4, D20; 2026-11-26: one list, C / F / H only). 2026-11-22
// (dispatch, requirement 5): the moon buttons show Noah's moon icons and C / F / H; the full name
// stays the accessible name and tooltip. 2026-11-24 (dispatch, tool bar): the character <select> is
// a typeable combobox (the site's shared one, site-shared/combobox/), and the moon buttons drop the 1 / 2 / 3 key hint.
import { moonLabel, type Character } from '../data/roster';
import { Combobox } from 'meltysite-site-shared/combobox';
import type { ComboGroup } from 'meltysite-site-shared/combobox/filter';
import { el, keepFocus } from './dom';

/** Value of the extra option for a `?char` base that isn't in the roster (D18). */
export const FILE_PREFIX = 'file:';

/** Icon file under public/moons/ and the one-letter label, for moons 0–2 (the only ones offered). */
const MOON_FACES: readonly { file: string; letter: string }[] = [
  { file: 'crescent.png', letter: 'C' },
  { file: 'full.png', letter: 'F' },
  { file: 'half.png', letter: 'H' },
];

/**
 * What a moon button shows: an icon URL, its visible text (the letter), and its accessible name
 * and tooltip (the full moon name; the tooltip also names the 1 / 2 / 3 key).
 */
export function moonButton(index: number, base = import.meta.env.BASE_URL): { icon: string; text: string; label: string; title: string } {
  const face = MOON_FACES[index];
  const name = moonLabel(index);
  return { icon: `${base}moons/${face.file}`, text: face.letter, label: name, title: `${name} moon (${index + 1})` };
}

/**
 * The field's groups: an optional single-file entry for a `?char` that isn't a listed character
 * (D18), then one group, "Characters": the listed characters (src/characters.ts), valued by key and
 * shown under their display names; the field lists it alphabetical by that name (2026-11-26; it
 * was "Characters" and "Specials & bosses", D20).
 */
export function characterGroups(characters: Character[], fileChar: string | null): ComboGroup[] {
  const groups: ComboGroup[] = [];
  if (fileChar) groups.push({ label: 'From ?char', options: [{ value: FILE_PREFIX + fileChar, label: `${fileChar} (single file)` }] });
  if (characters.length) groups.push({ label: 'Characters', options: characters.map((e) => ({ value: e.key, label: e.name })) });
  return groups;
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

  /** Fills the field (characterGroups). */
  setRoster(characters: Character[], fileChar: string | null): void {
    const groups = characterGroups(characters, fileChar);
    this.character.setGroups(groups);
    this.character.setDisabled(groups.length === 0);
  }

  /** Shows `value` as selected without calling back. */
  showCharacter(value: string): void {
    this.character.setValue(value);
  }

  /** One segment per index (C / F / H with icons); empty hides the control. */
  setMoons(indices: number[], selected: number | null): void {
    this.moons.replaceChildren(
      ...indices.map((i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.dataset.index = String(i);
        const m = moonButton(i);
        const img = document.createElement('img');
        img.className = 'icon';
        img.src = m.icon;
        img.alt = '';
        b.append(img, m.text);
        b.setAttribute('aria-label', m.label);
        b.title = m.title;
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
