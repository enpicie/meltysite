// The moon part of a guess: a button showing the chosen moon's icon, and under it a list of the
// three icons to pick from. The form reads the choice from the hidden `moon` field, which sends
// a change event when it is set, as a select would.
import crescent from 'meltysite-site-shared/moons/crescent.svg';
import full from 'meltysite-site-shared/moons/full.svg';
import half from 'meltysite-site-shared/moons/half.svg';
import { MOONS, type Moon } from './data.ts';

const ICON: Record<Moon, string> = { crescent, full, half };
const NAME: Record<Moon, string> = { crescent: 'Crescent', full: 'Full', half: 'Half' };

/** The option the list's keys move to from `at` (-1: none yet): arrows step and stop at the ends, Home and End go to them. */
export function optionAfterKey(key: string, at: number, count: number): number | undefined {
  if (key === 'ArrowDown') return Math.min(at + 1, count - 1);
  if (key === 'ArrowUp') return Math.max(at - 1, 0);
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return undefined;
}

function icon(moon: Moon): HTMLImageElement {
  const img = document.createElement('img');
  img.src = ICON[moon];
  img.alt = NAME[moon];
  img.width = 28;
  img.height = 28;
  return img;
}

/**
 * Wires the picker in `root`: its button (`.moon-button`), its list (`.moon-list`) and the hidden
 * field (`input[name="moon"]`). Unset, the button shows `?`.
 */
export function moonPick(root: HTMLElement): void {
  const button = root.querySelector<HTMLButtonElement>('.moon-button')!;
  const list = root.querySelector<HTMLElement>('.moon-list')!;
  const field = root.querySelector<HTMLInputElement>('input[name="moon"]')!;
  const options = MOONS.map((moon) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.id = `moon-${moon}`;
    li.title = NAME[moon];
    li.dataset.moon = moon;
    li.append(icon(moon));
    return li;
  });
  list.replaceChildren(...options);
  let active = -1;

  const mark = (at: number) => {
    active = at;
    options.forEach((li, i) => li.classList.toggle('active', i === at));
    if (at >= 0) button.setAttribute('aria-activedescendant', options[at].id);
    else button.removeAttribute('aria-activedescendant');
  };
  const open = (yes: boolean) => {
    list.hidden = !yes;
    button.setAttribute('aria-expanded', String(yes));
    mark(yes ? MOONS.indexOf(field.value as Moon) : -1);
  };
  const choose = (moon: Moon) => {
    field.value = moon;
    button.replaceChildren(icon(moon));
    button.setAttribute('aria-label', `Moon: ${NAME[moon]}`);
    options.forEach((li) => li.setAttribute('aria-selected', String(li.dataset.moon === moon)));
    open(false);
    field.dispatchEvent(new Event('change', { bubbles: true }));
  };

  button.addEventListener('click', () => open(list.hidden !== false));
  button.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !list.hidden) {
      e.preventDefault();
      open(false);
      return;
    }
    const to = optionAfterKey(e.key, active, options.length);
    if (to !== undefined) {
      e.preventDefault();
      if (list.hidden) open(true);
      mark(to);
    } else if ((e.key === 'Enter' || e.key === ' ') && !list.hidden && active >= 0) {
      e.preventDefault();
      choose(MOONS[active]);
    }
  });
  // Pressing in the list must not take the focus from the button, or the list would shut first.
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('[data-moon]');
    if (li) choose(li.dataset.moon as Moon);
  });
  // A click anywhere else, or the focus leaving, shuts the list.
  document.addEventListener('click', (e) => {
    if (!root.contains(e.target as Node)) open(false);
  });
  button.addEventListener('blur', (e) => {
    if (!root.contains(e.relatedTarget as Node | null)) open(false);
  });
}
