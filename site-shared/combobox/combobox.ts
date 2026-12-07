// The character field: an editable combobox with list autocomplete (WAI-ARIA Authoring Practices
// pattern), in plain TypeScript with no framework.
// It builds its own markup inside a host element, takes its options as groups, and tells the host
// which value was picked. The React frame data page can mount it from a ref in an effect, the
// same way, so the folder has no import from the rest of the viewer.
//
// Behaviour in one place:
//  - Focus, a click or the arrow opens the whole list, alphabetical (or in the order given, with
//    `inOrder`), with the current option marked and scrolled into view.
//  - Typing narrows it (filter.ts) and highlights the first match. Down / Up move the highlight,
//    Enter picks it, Escape closes the list and puts the current name back.
//  - The field only ever holds a real option: leaving it (blur, so Tab too) puts the current name
//    back. Tab picks nothing.
import './combobox.css';
import { filterGroups, type ComboGroup, type ComboOption } from './filter';

export interface ComboboxConfig {
  /** The field's accessible name, for example "Character". */
  label: string;
  /** A new option was picked (not called when the current one is picked again). */
  onPick: (value: string) => void;
  /** Take focus out of the field after a pick, so page-wide shortcuts work again. */
  blurAfterPick?: boolean;
  /** The line shown when nothing matches. */
  noMatchText?: string;
  /** List the options in the order given, not alphabetically. */
  inOrder?: boolean;
}

let nextId = 0;

export class Combobox {
  private readonly uid = `combo${nextId++}`;
  private readonly root = document.createElement('div');
  private readonly input = document.createElement('input');
  private readonly toggle = document.createElement('button');
  private readonly list = document.createElement('div');
  private readonly live = document.createElement('div');
  private readonly onPick: (value: string) => void;
  private readonly blurAfterPick: boolean;
  private readonly noMatchText: string;
  private readonly inOrder: boolean;

  private groups: ComboGroup[] = [];
  private current: string | null = null;
  private isOpen = false;
  /** The text the user has typed, or null while the field just shows the current name. */
  private typed: string | null = null;
  /** The options on show, in list order, and the highlighted one (-1 for none). */
  private shown: ComboOption[] = [];
  private active = -1;
  private pointerDown = false;
  private justFocused = false;

  constructor(host: HTMLElement, config: ComboboxConfig) {
    this.onPick = config.onPick;
    this.blurAfterPick = config.blurAfterPick ?? false;
    this.noMatchText = config.noMatchText ?? 'No match';
    this.inOrder = config.inOrder ?? false;

    const label = document.createElement('label');
    label.className = 'combo-sr';
    label.htmlFor = `${this.uid}-input`;
    label.textContent = config.label;

    const field = document.createElement('div');
    field.className = 'combo-field';

    const input = this.input;
    input.id = `${this.uid}-input`;
    input.className = 'combo-input';
    input.type = 'text';
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-haspopup', 'listbox');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', `${this.uid}-list`);
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocorrect', 'off');

    const toggle = this.toggle;
    toggle.type = 'button';
    toggle.className = 'combo-toggle';
    toggle.tabIndex = -1; // the field is the tab stop; the arrow is for the mouse and for touch
    toggle.setAttribute('aria-label', `Show ${config.label.toLowerCase()} list`);
    toggle.setAttribute('aria-controls', `${this.uid}-list`);
    toggle.setAttribute('aria-expanded', 'false');

    const list = this.list;
    list.id = `${this.uid}-list`;
    list.className = 'combo-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', config.label);
    list.hidden = true;
    // A list taller than its box scrolls, and Chromium then makes a scrolling box a Tab stop of
    // its own. Without this, Tab from the field lands on the list, the field's blur closes it,
    // and focus falls to the page. tabindex -1 keeps the list out of the Tab order.
    list.tabIndex = -1;

    this.live.className = 'combo-sr';
    this.live.setAttribute('role', 'status');

    field.append(input, toggle);
    this.root.className = 'combo';
    this.root.append(label, field, list, this.live);
    host.append(this.root);

    input.addEventListener('mousedown', () => {
      this.pointerDown = true;
    });
    input.addEventListener('focus', () => {
      this.justFocused = this.pointerDown;
      input.select();
      this.open();
    });
    // A mouse click that focused the field would otherwise drop the selection again on mouse-up.
    input.addEventListener('mouseup', (e) => {
      if (this.justFocused) e.preventDefault();
      this.justFocused = false;
      this.pointerDown = false;
    });
    input.addEventListener('click', () => this.open());
    input.addEventListener('input', () => this.onInput());
    input.addEventListener('keydown', (e) => this.onKeydown(e));
    input.addEventListener('blur', () => {
      this.pointerDown = false;
      this.justFocused = false;
      this.close();
    });

    // Pressing the arrow or an option must not take focus off the field (that would close the
    // list before the click lands), so both swallow the mouse-down. Touch taps follow the same path.
    toggle.addEventListener('mousedown', (e) => e.preventDefault());
    toggle.addEventListener('click', () => {
      if (this.isOpen) this.close();
      else {
        input.focus();
        this.open();
      }
    });
    list.addEventListener('mousedown', (e) => e.preventDefault());
    list.addEventListener('click', (e) => {
      const option = (e.target as HTMLElement).closest<HTMLElement>('[role="option"]');
      if (option?.dataset.value !== undefined) this.pick(option.dataset.value);
    });
    list.addEventListener('mouseover', (e) => {
      const option = (e.target as HTMLElement).closest<HTMLElement>('[role="option"]');
      if (!option) return;
      const index = this.shown.findIndex((o) => o.value === option.dataset.value);
      if (index >= 0 && index !== this.active) this.setActive(index, 'none');
    });
  }

  /** Replaces the options. Group order is kept; each group is shown alphabetical, or in the order given with `inOrder`. */
  setGroups(groups: ComboGroup[]): void {
    this.groups = groups;
    this.input.value = this.labelOf(this.current);
    if (this.isOpen) this.render();
  }

  /** Shows `value` as the current option (null for none) without calling `onPick`. */
  setValue(value: string | null): void {
    this.current = value;
    if (this.typed === null) this.input.value = this.labelOf(value);
    if (this.isOpen) this.render();
  }

  setDisabled(disabled: boolean): void {
    this.input.disabled = disabled;
    this.toggle.disabled = disabled;
    if (disabled) this.close();
  }

  /** The field itself, for hosts that need to focus it or measure it. */
  get field(): HTMLInputElement {
    return this.input;
  }

  destroy(): void {
    this.root.remove();
  }

  // -------------------------------------------------------------------------

  private labelOf(value: string | null): string {
    if (value === null) return '';
    for (const g of this.groups) {
      const o = g.options.find((x) => x.value === value);
      if (o) return o.label;
    }
    return '';
  }

  private open(): void {
    if (this.isOpen || this.input.disabled) return;
    this.isOpen = true;
    this.list.hidden = false;
    this.input.setAttribute('aria-expanded', 'true');
    this.toggle.setAttribute('aria-expanded', 'true');
    this.render();
    this.setActive(Math.max(0, this.shown.findIndex((o) => o.value === this.current)), 'centre');
  }

  /** Closes the list and puts the current name back in the field. */
  private close(): void {
    this.typed = null;
    this.input.value = this.labelOf(this.current);
    if (!this.isOpen) return;
    this.isOpen = false;
    this.list.hidden = true;
    this.active = -1;
    this.input.setAttribute('aria-expanded', 'false');
    this.input.removeAttribute('aria-activedescendant');
    this.toggle.setAttribute('aria-expanded', 'false');
  }

  private onInput(): void {
    this.typed = this.input.value;
    if (this.isOpen) this.render();
    else this.open();
    this.setActive(this.shown.length ? 0 : -1, 'centre');
    this.live.textContent = this.shown.length
      ? `${this.shown.length} ${this.shown.length === 1 ? 'match' : 'matches'}`
      : this.noMatchText;
  }

  private onKeydown(e: KeyboardEvent): void {
    if (e.isComposing || e.ctrlKey || e.metaKey) return;
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        e.preventDefault();
        if (!this.isOpen) this.open();
        else if (this.shown.length) {
          const step = e.key === 'ArrowDown' ? 1 : -1;
          this.setActive((this.active + step + this.shown.length) % this.shown.length, 'nearest');
        }
        break;
      case 'Enter':
        if (this.isOpen) {
          e.preventDefault();
          const picked = this.shown[this.active];
          if (picked) this.pick(picked.value);
        }
        break;
      case 'Escape':
        // Only a list that is open is closed here; with it shut, Esc goes on to the page.
        if (this.isOpen) {
          e.preventDefault();
          e.stopPropagation();
          this.close();
          this.input.select();
        }
        break;
    }
  }

  private pick(value: string): void {
    const changed = value !== this.current;
    this.current = value;
    this.close();
    if (this.blurAfterPick) this.input.blur();
    else this.input.select(); // focus stays: select the name so typing replaces it
    if (changed) this.onPick(value);
  }

  private render(): void {
    const groups = filterGroups(this.groups, this.typed ?? '', this.inOrder);
    this.shown = groups.flatMap((g) => g.options);
    const parts: HTMLElement[] = [];
    let n = 0;
    groups.forEach((g, gi) => {
      const options = g.options.map((o) => {
        const div = document.createElement('div');
        div.id = `${this.uid}-o${n++}`;
        div.className = 'combo-option';
        div.setAttribute('role', 'option');
        div.setAttribute('aria-selected', String(o.value === this.current));
        div.dataset.value = o.value;
        div.textContent = o.label;
        return div;
      });
      if (g.label === null) {
        parts.push(...options);
        return;
      }
      const heading = document.createElement('div');
      heading.id = `${this.uid}-g${gi}`;
      heading.className = 'combo-heading';
      heading.setAttribute('role', 'presentation');
      heading.textContent = g.label;
      const group = document.createElement('div');
      group.setAttribute('role', 'group');
      group.setAttribute('aria-labelledby', heading.id);
      group.append(heading, ...options);
      parts.push(group);
    });
    if (!this.shown.length) {
      const empty = document.createElement('div');
      empty.className = 'combo-empty';
      empty.setAttribute('role', 'presentation');
      empty.textContent = this.noMatchText;
      parts.push(empty);
    }
    this.list.replaceChildren(...parts);
    this.active = -1;
  }

  private optionEl(index: number): HTMLElement | null {
    return this.list.querySelector<HTMLElement>(`#${this.uid}-o${index}`);
  }

  /** Highlights option `index` (-1 for none) and, unless `scroll` is 'none', brings it into view. */
  private setActive(index: number, scroll: 'centre' | 'nearest' | 'none'): void {
    this.optionEl(this.active)?.classList.remove('active');
    this.active = index;
    const option = index >= 0 ? this.optionEl(index) : null;
    if (!option) {
      this.input.removeAttribute('aria-activedescendant');
      return;
    }
    option.classList.add('active');
    this.input.setAttribute('aria-activedescendant', option.id);
    if (scroll === 'centre') this.list.scrollTop = option.offsetTop - (this.list.clientHeight - option.offsetHeight) / 2;
    else if (scroll === 'nearest') option.scrollIntoView({ block: 'nearest' });
  }
}
