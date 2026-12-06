// The archive's calendar: a small panel under its button, a month at a time. The days that have
// a puzzle (the launch day to today) can be picked; every other day is greyed out. A line at the
// foot says when puzzle #1 was. Days are `YYYY-MM-DD` and months `YYYY-MM`, read as calendar dates
// with no time zone.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'Jun.', 'Jul.', 'Aug.', 'Sep.', 'Oct.', 'Nov.', 'Dec.'];
/** The week's days as the grid heads its columns, Sunday first. */
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const parts = (text: string): number[] => text.split('-').map(Number);
const pad = (n: number): string => String(n).padStart(2, '0');

/** The month a day is in. */
export const monthOf = (day: string): string => day.slice(0, 7);

/** The month `by` months after `month` (before it, when negative). */
export function stepMonth(month: string, by: number): string {
  const [year = 0, m = 1] = parts(month);
  const at = new Date(Date.UTC(year, m - 1 + by, 1));
  return `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}`;
}

/** A month's grid, a row per week from Sunday: null for each cell before the 1st, then every day of the month. */
export function monthCells(month: string): (string | null)[] {
  const [year = 0, m = 1] = parts(month);
  const blanks = new Date(Date.UTC(year, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return [...Array<null>(blanks).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`)];
}

/** A month as the panel heads it: `December 2026`. */
export function monthName(month: string): string {
  const [year = 0, m = 1] = parts(month);
  return `${MONTHS[m - 1]} ${year}`;
}

/** A day in words: `Dec. 5, 2026`. */
export function dayInWords(day: string): string {
  const [year = 0, m = 1, d = 1] = parts(day);
  return `${SHORT_MONTHS[m - 1]} ${d}, ${year}`;
}

/** The line at the panel's foot. */
export const firstPuzzleLine = (launch: string): string => `Puzzle #1 was ${dayInWords(launch)}`;

export interface CalendarDays {
  /** The first day with a puzzle: the launch day. */
  first: string;
  /** The last day that can be picked: today. */
  last: string;
  /** The day the page is showing. */
  shown: string;
  /** Called with a day picked other than the one showing. */
  go: (day: string) => void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

/**
 * Wires the calendar: `button` opens and shuts `panel`, which opens on the month of the day
 * showing. It also shuts on Escape, on a press outside it, and when a day is picked.
 */
export function calendar(button: HTMLButtonElement, panel: HTMLElement, days: CalendarDays): void {
  let month = monthOf(days.shown);

  const draw = () => {
    const earlier = make('button', 'calendar-step', '‹');
    earlier.type = 'button';
    earlier.setAttribute('aria-label', 'Previous month');
    earlier.disabled = month <= monthOf(days.first);
    earlier.addEventListener('click', () => show(stepMonth(month, -1)));
    const later = make('button', 'calendar-step', '›');
    later.type = 'button';
    later.setAttribute('aria-label', 'Next month');
    later.disabled = month >= monthOf(days.last);
    later.addEventListener('click', () => show(stepMonth(month, 1)));
    const head = make('div', 'calendar-head');
    head.append(earlier, make('span', 'calendar-month', monthName(month)), later);

    const grid = make('div', 'calendar-days');
    grid.append(...WEEKDAYS.map((letter) => make('span', 'calendar-weekday', letter)));
    for (const day of monthCells(month)) {
      if (day === null) {
        grid.append(make('span', 'calendar-blank'));
        continue;
      }
      const cell = make('button', 'calendar-day', String(Number(day.slice(8))));
      cell.type = 'button';
      cell.setAttribute('aria-label', dayInWords(day));
      cell.disabled = day < days.first || day > days.last;
      if (day === days.shown) cell.setAttribute('aria-pressed', 'true');
      if (day === days.last) cell.setAttribute('aria-current', 'date');
      cell.addEventListener('click', () => {
        open(false);
        if (day !== days.shown) days.go(day);
      });
      grid.append(cell);
    }
    panel.replaceChildren(head, grid, make('p', 'calendar-note', firstPuzzleLine(days.first)));
  };
  // Another month: drawn again, with the focus kept in the panel.
  const show = (to: string) => {
    month = to;
    draw();
    (panel.querySelector<HTMLButtonElement>('.calendar-day:not(:disabled)') ?? panel.querySelector<HTMLButtonElement>('.calendar-step:not(:disabled)'))?.focus();
  };
  const open = (yes: boolean) => {
    panel.hidden = !yes;
    button.setAttribute('aria-expanded', String(yes));
    if (!yes) return;
    month = monthOf(days.shown);
    draw();
    panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
  };

  button.addEventListener('click', () => open(panel.hidden !== false));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || panel.hidden) return;
    e.preventDefault();
    open(false);
    button.focus();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!panel.hidden && !panel.contains(e.target as Node) && !button.contains(e.target as Node)) open(false);
  });
}
