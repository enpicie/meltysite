// The page: the site's sidebar and CSS, then the game: it counts the day's puzzle number, fetches
// that answer's file and the valid guesses, shows the still, and takes guesses.
import './site.ts';
import './style.css';
import { Combobox } from 'meltysite-site-shared/combobox';
import { CHARACTERS, characterName } from './bot.ts';
import { characterPick } from './character-pick.ts';
import { LAUNCH, dayOf, localDay, localPuzzle, nowOf, puzzleNumber } from './daily.ts';
import { MOONS, dataUrl, loadAnswer, loadGuesses, type Answer, type AnswerMove, type Moon, type MoveNames } from './data.ts';
import { GIVE_UP_AFTER, MAX_GUESSES, canGiveUp, ending, giveUp, openDay, over, play, sameBoxes, shareText, solved, squares, type Day, type Store } from './game.ts';
import { FIELDS, guessOf, matched, type Guess, type Mark, type MoveMark } from './guess.ts';
import { modal } from './modal.ts';
import { moonPick } from './moon-pick.ts';
import { ZOOMS, drawStill, openingZoom, viewSize } from './stage.ts';
import { readResults, recordResult, statsOf } from './stats.ts';
import type { Tally } from './tally.ts';
import { sendPending, tallyFor, tallyUrl, type TallyDeps } from './tally-client.ts';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} is missing from index.html`);
  return el as T;
};

const MOON_LETTER: Record<Moon, string> = { crescent: 'C', full: 'F', half: 'H' };
const MARK_WORD: Record<Mark, string> = { green: 'right', yellow: 'partly right', red: 'wrong' };

/** A yellow move's title, for a reader who can't see the colour or the part shown: what matched, in words. */
function matchedWords(m: MoveMark): string {
  const parts = [m.firstStep && `the first step ${m.firstStep}`, m.lastButton && `the last button ${m.lastButton}`].filter((part) => part !== '');
  return `${MARK_WORD.yellow}: ${parts.join(' and ')}`;
}

function notice(text: string): void {
  const p = $('notice');
  p.textContent = text;
  p.hidden = false;
}

/** localStorage, or null where the browser refuses it (private windows, blocked site data). */
function storage(): Store {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A guess's cells as a row shows them, in FIELDS order. */
const cells = (g: Guess): string[] => [MOON_LETTER[g.moon], characterName(g.character), g.move];

/** A move as notation, read the way a guess is: `F-Akiha j.236C`. */
const notation = (m: Pick<AnswerMove, 'character' | 'moon' | 'input'>): string => `${MOON_LETTER[m.moon]}-${characterName(m.character)} ${m.input}`;

/** The page's address for `day` (null: today's game), keeping whatever else the address carries. */
function addressFor(day: string | null): string {
  const query = new URLSearchParams(window.location.search);
  if (day === null) query.delete('day');
  else query.set('day', day);
  const text = query.toString();
  return text ? `?${text}` : window.location.pathname;
}

/**
 * The archive: a button that opens the browser's own calendar on the days from launch to today,
 * the day on show marked, and goes to the day picked (daily.ts dayOf); picking today is the way
 * back from a past day. On the launch day the calendar holds that day alone.
 */
function archive(now: Date, day: string): void {
  const today = localDay(now);
  const button = $<HTMLButtonElement>('archive');
  const field = $<HTMLInputElement>('archive-day');
  field.min = LAUNCH;
  field.max = today;
  field.value = day;
  button.addEventListener('click', () => {
    try {
      field.showPicker();
    } catch {
      // No calendar to open from a button here (an older browser): show the date field itself.
      field.classList.add('shown');
      field.removeAttribute('aria-hidden');
      field.tabIndex = 0;
      field.focus();
    }
  });
  field.addEventListener('change', () => {
    if (field.value && field.checkValidity()) window.location.assign(addressFor(field.value === today ? null : field.value));
  });
}

async function main(): Promise<void> {
  // The dev server can be given another date to try (daily.ts nowOf); the built page has no such code.
  const clock = () => (import.meta.env.DEV ? nowOf(window.location.search, new Date(), true) : new Date());
  const now = clock();
  modal($<HTMLButtonElement>('help-open'), $<HTMLDialogElement>('help'));
  const { day, picked, ignored } = dayOf(window.location.search, now, import.meta.env.DEV);
  const number = puzzleNumber(day);
  $('puzzle').textContent = number >= 1 ? `#${number}` : '';
  // Before the launch day (a device whose clock is behind it) there is no game to show.
  if (number < 1) return;
  if (ignored !== undefined) notice(`${ignored} isn't a past day, so this is today's game.`);
  archive(now, day);

  // The only two files the game reads: this puzzle's answer, and the valid guesses.
  let answer: Answer;
  let names: MoveNames;
  try {
    const base = dataUrl(import.meta.env);
    [answer, names] = await Promise.all([loadAnswer(base, number), loadGuesses(base)]);
  } catch (e) {
    // What went wrong goes to the console. In dev, say what to do about it; on the site there is
    // nothing a player can do.
    console.error(e);
    const fix = import.meta.env.DEV ? ' Run npm run answers in current-codle (see current-codle/README.md) and restart the dev server.' : '';
    notice(`Couldn't load this game.${fix}`);
    return;
  }

  const store = storage();
  let state: Day = openDay(names, day, answer, store);
  $('game').hidden = false;

  // The move: one still, boxes only, a static image. The zoom buttons step through ZOOMS.
  const stage = $<HTMLCanvasElement>('stage');
  const zoomOut = $<HTMLButtonElement>('zoom-out');
  const zoomIn = $<HTMLButtonElement>('zoom-in');
  // The page sizes the still by its height (style.css .stage-wrap), so it needs the view's shape.
  const view = viewSize(answer.view);
  $('stage-wrap').style.setProperty('--ratio', String(view.w / view.h));
  let zoom = openingZoom(answer.boxes, answer.view);
  const draw = () => {
    drawStill(stage, answer.boxes, answer.view, ZOOMS[zoom]);
    zoomOut.disabled = zoom === 0;
    zoomIn.disabled = zoom === ZOOMS.length - 1;
  };
  const step = (by: number) => {
    zoom = Math.min(Math.max(zoom + by, 0), ZOOMS.length - 1);
    draw();
  };
  zoomOut.addEventListener('click', () => step(-1));
  zoomIn.addEventListener('click', () => step(1));
  draw();
  window.addEventListener('resize', draw);

  // The guess form.
  const form = $<HTMLFormElement>('guess');
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
  moonPick(form.querySelector<HTMLElement>('.moon-pick')!);
  // The character: the site's type-to-filter field, which also finds a character by its frame
  // data name (Akiha Vermilion for VAkiha). The form reads the choice from the hidden field.
  const characterField = field('character') as HTMLInputElement;
  const setCharacter = (path: string) => {
    characterField.value = path;
    characterField.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const character = new Combobox($('character-host'), { label: 'Character', onPick: setCharacter });
  character.field.placeholder = 'Character';
  character.setGroups([{ label: null, options: CHARACTERS.map((c) => ({ value: c.path, label: c.name, terms: [decodeURIComponent(c.path).replaceAll('_', ' ')] })) }]);
  characterPick($<HTMLButtonElement>('characters-open'), $<HTMLDialogElement>('characters'), () => characterField.value, (path) => {
    character.setValue(path);
    setCharacter(path);
  });
  const moveField = field('move') as HTMLInputElement;
  const moveStatus = $('move-status');
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;

  /** The form as a guess, or null while a part is unset or the move isn't one the frame data has. */
  function formGuess(): Guess | null {
    const moon = field('moon').value;
    const character = field('character').value;
    if (!MOONS.includes(moon as Moon) || !character) return null;
    return guessOf(moon as Moon, character, moveField.value, names);
  }
  function refreshForm(): void {
    const g = formGuess();
    const moon = field('moon').value as Moon;
    const character = field('character').value;
    const typed = moveField.value.trim();
    // Refused like the frame data bot refuses it: no such move for that moon and character.
    const refused = !g && typed !== '' && MOONS.includes(moon) && character !== '';
    moveField.setAttribute('aria-invalid', String(refused));
    moveStatus.textContent = refused ? `The frame data has no move "${typed}" for ${MOON_LETTER[moon]}-${characterName(character)}.` : '';
    submit.disabled = over(state) || g === null;
  }
  form.addEventListener('input', refreshForm);
  form.addEventListener('change', refreshForm);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const g = formGuess();
    if (!g) return;
    const was = over(state);
    state = play(state, g, names, store);
    render();
    if (!was && over(state)) void showTally();
  });

  $('give-up').addEventListener('click', () => {
    const was = over(state);
    state = giveUp(state, store);
    render();
    if (!was && over(state)) void showTally();
  });

  $('copy').addEventListener('click', async () => {
    const text = shareText(state);
    const share = $<HTMLTextAreaElement>('share');
    try {
      await navigator.clipboard.writeText(text);
      $('copied').textContent = 'Copied.';
      share.hidden = true;
    } catch {
      // No clipboard access (an insecure page, or the browser said no): show it to copy by hand.
      $('copied').textContent = "Couldn't copy here; select the text below and copy it.";
      share.value = text;
      share.hidden = false;
      share.select();
    }
  });

  function render(): void {
    const tbody = $('rows').querySelector('tbody')!;
    tbody.replaceChildren(
      ...state.guesses.map((g, i) => {
        const tr = document.createElement('tr');
        cells(g).forEach((text, k) => {
          const td = document.createElement('td');
          const row = state.rows[i];
          const mark = row.marks[k];
          td.textContent = text;
          td.className = mark;
          td.title = `${FIELDS[k]}: ${MARK_WORD[mark]}`;
          // Only the move is ever yellow: its cell shows the part that matched where the check or cross would be.
          if (mark === 'yellow') {
            td.dataset.matched = matched(row.move);
            td.title = `${FIELDS[k]}: ${matchedWords(row.move)}`;
          }
          tr.append(td);
        });
        return tr;
      }),
    );
    const n = state.guesses.length;
    $('count').textContent = n ? `Guesses: ${n} / ${MAX_GUESSES}` : '';
    for (const el of form.elements) (el as HTMLInputElement).disabled = over(state);
    const quit = $<HTMLButtonElement>('give-up');
    quit.disabled = !canGiveUp(state);
    quit.title = over(state) || canGiveUp(state) ? '' : `You can give up after ${GIVE_UP_AFTER} guesses`;
    refreshForm();

    $('end').hidden = !over(state);
    if (over(state)) {
      const [shown] = answer.moves;
      const how = ending(state);
      $('result').textContent = `${how[0].toUpperCase()}${how.slice(1)}.`;
      $('answer').textContent = notation(shown);
      const image = $<HTMLImageElement>('answer-image');
      if (shown.image && image.getAttribute('src') !== shown.image) {
        // From the wiki at run time, as the frame data tool shows it; left out if it doesn't load.
        image.onload = () => (image.hidden = false);
        image.onerror = () => (image.hidden = true);
        image.alt = `${notation(shown)}, from the frame data`;
        image.src = shown.image;
      }
      $('same').textContent = sameBoxes(answer.moves.map(notation));
      $('squares').textContent = squares(state);
      renderStats();
    }
  }

  /** The player's own stats. A day played by ?day= is for testing: it shows them but adds nothing to them. */
  function renderStats(): void {
    const stats = statsOf(picked ? readResults(store) : recordResult(store, state), localPuzzle(clock()));
    $('s-played').textContent = String(stats.played);
    $('s-solved').textContent = `${stats.solvedPercent}%`;
    $('s-streak').textContent = String(stats.streak);
    $('s-max').textContent = String(stats.maxStreak);
    const most = Math.max(1, ...stats.distribution);
    const mine = !picked && solved(state) ? state.guesses.length : 0;
    $('s-bars').replaceChildren(
      ...stats.distribution.map((count, i) => {
        const li = document.createElement('li');
        const bar = document.createElement('span');
        bar.className = 'bar';
        bar.style.width = `${(count / most) * 100}%`;
        bar.textContent = String(count);
        li.append(bar);
        if (i + 1 === mine) li.className = 'mine';
        li.setAttribute('aria-label', `${i + 1} ${i === 0 ? 'guess' : 'guesses'}: ${count}`);
        return li;
      }),
    );
  }
  // Stats across players: asked for only once the player has finished, after render() has saved the
  // result and the player's own stats; never for a day played by ?day=. Nothing here can stop the game.
  const tally: TallyDeps = { url: tallyUrl(import.meta.env), store, fetch: (...args) => window.fetch(...args), now: () => new Date() };
  async function showTally(): Promise<void> {
    renderTally(await tallyFor(state, picked, tally));
  }

  /** The row for this puzzle, or nothing at all when there is none to show. */
  function renderTally(t: Tally | null): void {
    const section = $('tally');
    section.hidden = t === null || t.finished === 0;
    if (!t || t.finished === 0) return;
    $('t-title').textContent = 'Stats for all players';
    $('t-players').textContent = String(t.finished);
    $('t-solved').textContent = `${Math.round((t.solved / t.finished) * 100)}%`;
    const total = t.solvedIn.reduce((sum, count, i) => sum + count * (i + 1), 0);
    $('t-average').textContent = t.solved ? (total / t.solved).toFixed(1) : '–';
    const most = Math.max(1, ...t.solvedIn);
    const mine = solved(state) ? state.guesses.length : 0;
    $('t-bars').replaceChildren(
      ...t.solvedIn.map((count, i) => {
        const li = document.createElement('li');
        const bar = document.createElement('span');
        bar.className = 'bar';
        bar.style.width = `${(count / most) * 100}%`;
        bar.textContent = String(count);
        li.append(bar);
        if (i + 1 === mine) li.className = 'mine';
        li.setAttribute('aria-label', `${i + 1} ${i === 0 ? 'guess' : 'guesses'}: ${count} ${count === 1 ? 'player' : 'players'}`);
        return li;
      }),
    );
  }

  render();
  if (!picked) {
    void sendPending(number, tally);
    if (over(state)) void showTally();
  }
}

void main();
