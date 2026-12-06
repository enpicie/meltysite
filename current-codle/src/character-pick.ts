// The character grid: a modal laid out like the game's character select, each character a
// portrait over its name. Picking one sets the guess's character, as choosing it from the
// character field's list would. The portraits are the Mizuumi wiki's, loaded from the wiki.
import { characterName } from './bot.ts';
import { modal } from './modal.ts';

const WIKI_IMAGES = 'https://mizuumi.wiki/images/';

/**
 * Each character's portrait on the wiki, by frame data name, in the character select's order:
 * left to right, top row first.
 */
export const PORTRAITS: readonly { path: string; image: string }[] = [
  { path: 'Aoko_Aozaki', image: 'b/b5/MBAACC_Aoko_Icon.png' },
  { path: 'Shiki_Tohno', image: 'c/c8/MBAACC_Tohno_Icon.png' },
  { path: 'Archetype:_Earth', image: '5/5f/MBAACC_Hime_Icon.png' },
  { path: 'Shiki_Nanaya', image: '1/18/MBAACC_Nanaya_Icon.png' },
  { path: 'Kouma_Kishima', image: '8/83/MBAACC_Kouma_Icon.png' },
  { path: 'Miyako_Arima', image: '7/77/MBAACC_Miyako_Icon.png' },
  { path: 'Ciel', image: '1/1e/MBAACC_Ciel_Icon.png' },
  { path: 'Sion_Eltnam_Atlasia', image: '1/1c/MBAACC_Sion_Icon.png' },
  { path: 'Riesbyfe_Stridberg', image: 'd/d7/MBAACC_Riesbyfe_Icon.png' },
  { path: 'Sion_TATARI', image: 'b/b5/MBAACC_VSion_Icon.png' },
  { path: 'Warachia', image: 'd/d6/MBAACC_Warachia_Icon.png' },
  { path: 'Roa', image: '2/21/MBAACC_Roa_Icon.png' },
  { path: 'Hisui_%26_Kohaku', image: '4/4d/MBAACC_Maids_Icon.png' },
  { path: 'Akiha_Tohno', image: 'f/ff/MBAACC_Akiha_Icon.png' },
  { path: 'Arcueid_Brunestud', image: 'd/d3/MBAACC_Arcueid_Icon.png' },
  { path: 'Powered_Ciel', image: '6/69/MBAACC_PCiel_Icon.png' },
  { path: 'Red_Arcueid', image: 'b/b6/MBAACC_WArc_Icon.png' },
  { path: 'Akiha_Vermilion', image: 'd/d1/MBAACC_VAkiha_Icon.png' },
  { path: 'Mech-Hisui', image: '9/91/MBAACC_Mech_Icon.png' },
  { path: 'Akiha_Tohno_(Seifuku)', image: '1/16/MBAACC_Seifuku_Icon.png' },
  { path: 'Satsuki_Yumizuka', image: '6/62/MBAACC_Satsuki_Icon.png' },
  { path: 'Len', image: '5/56/MBAACC_Len_Icon.png' },
  { path: 'Shiki_Ryougi', image: '1/1c/MBAACC_Ryougi_Icon.png' },
  { path: 'White_Len', image: '3/36/MBAACC_WLen_Icon.png' },
  { path: 'Nero_Chaos', image: 'a/a3/MBAACC_Nero_Icon.png' },
  { path: 'Neco-Arc_Chaos', image: 'f/fa/MBAACC_NAC_Icon.png' },
  { path: 'Koha_%26_Mech', image: 'c/c2/MBAACC_Kohamech_Icon.png' },
  { path: 'Hisui', image: '8/81/MBAACC_Hisui_Icon.png' },
  { path: 'Neco-Arc', image: 'd/d9/MBAACC_Neco_Icon.png' },
  { path: 'Kohaku', image: 'e/ed/MBAACC_Kohaku_Icon.png' },
  { path: 'Neco_%26_Mech', image: '7/7e/MBAACC_Necomech_Icon.png' },
];

/** How many characters each row of the character select holds, top row first. */
export const ROWS: readonly number[] = [5, 7, 7, 7, 5];

/** PORTRAITS cut into the character select's rows. */
export function rows(): (typeof PORTRAITS)[] {
  let at = 0;
  return ROWS.map((n) => PORTRAITS.slice(at, (at += n)));
}

function cell(path: string, image: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'character';
  button.dataset.path = path;
  const img = document.createElement('img');
  img.src = WIKI_IMAGES + image;
  img.alt = '';
  img.width = 58;
  img.height = 72;
  img.loading = 'lazy';
  const name = document.createElement('span');
  name.textContent = characterName(path);
  button.append(img, name);
  return button;
}

/**
 * Wires the grid: `opener` shows `dialog`, whose `.character-grid` is filled here, with the
 * `current` character marked; a character picked there goes to `pick`, and the dialog shuts.
 */
export function characterPick(opener: HTMLButtonElement, dialog: HTMLDialogElement, current: () => string, pick: (path: string) => void): void {
  const grid = dialog.querySelector<HTMLElement>('.character-grid')!;
  grid.replaceChildren(
    ...rows().map((row) => {
      const div = document.createElement('div');
      div.className = 'character-row';
      div.append(...row.map((c) => cell(c.path, c.image)));
      return div;
    }),
  );
  modal(opener, dialog, () => {
    for (const b of grid.querySelectorAll<HTMLButtonElement>('.character')) b.setAttribute('aria-pressed', String(b.dataset.path === current()));
  });
  grid.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('.character');
    if (!button) return;
    pick(button.dataset.path!);
    dialog.close();
  });
}
