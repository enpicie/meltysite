// Character field and moon segmented control (phase-2-poc.md §UI; R4, D20; 2026-11-26: one list, C / F / H only). 2026-11-22
// (dispatch, requirement 5): the moon buttons show Noah's moon icons and C / F / H; the full name
// stays the accessible name and tooltip. 2026-11-24 (dispatch, tool bar): the character <select> is
// a typeable combobox (the site's shared one, site-shared/combobox/), and the moon buttons drop the 1 / 2 / 3 key hint.
import { MOONS, type Character, type MoonIndex } from '../data/roster';
import { Combobox } from 'meltysite-site-shared/combobox';
import type { ComboGroup } from 'meltysite-site-shared/combobox/filter';
import { el, keepFocus } from './dom';

/**
 * What a moon button shows, from MOONS (src/data/roster.ts): an icon URL, its visible text (the
 * letter), and its accessible name and tooltip (the full moon name; the tooltip also names the
 * key, 1 / 2 / 3 for index 0 / 1 / 2).
 */
export function moonButton(index: MoonIndex, base = import.meta.env.BASE_URL): { icon: string; text: string; label: string; title: string } {
  const moon = MOONS[index];
  return { icon: `${base}moons/${moon.icon}`, text: moon.letter, label: moon.label, title: `${moon.label} moon (${index + 1})` };
}

/**
 * The field's groups: one group, "Characters": the listed characters (site-shared/characters.ts),
 * valued by key and shown under their display names; the field lists it alphabetical by that
 * name (2026-11-26; it was "Characters" and "Specials & bosses", D20). None when there are no
 * characters. (Until 2026-11-27 a "From ?char" single-file entry could come first, D18.)
 */
export function characterGroups(characters: Character[]): ComboGroup[] {
  if (!characters.length) return [];
  return [{ label: 'Characters', options: characters.map((e) => ({ value: e.key, label: e.name })) }];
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
  setRoster(characters: Character[]): void {
    const groups = characterGroups(characters);
    this.character.setGroups(groups);
    this.character.setDisabled(groups.length === 0);
  }

  /** Shows `value` as selected without calling back. */
  showCharacter(value: string): void {
    this.character.setValue(value);
  }

  /** One segment per index (C / F / H with icons); empty hides the control. */
  setMoons(indices: MoonIndex[], selected: MoonIndex | null): void {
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

  showMoon(selected: MoonIndex | null): void {
    for (const b of this.moons.querySelectorAll('button')) {
      b.setAttribute('aria-checked', String(Number(b.dataset.index) === selected));
    }
  }
}
