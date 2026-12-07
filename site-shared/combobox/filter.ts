// The character field's matching and ordering, as pure functions. No DOM and no imports, so the
// sprite viewer and the React frame data page can use this file as it is.

export interface ComboOption {
  /** What the host receives when the option is picked. */
  value: string;
  /** The name shown, and the name the list is ordered and matched by. */
  label: string;
  /** Other names the option is also found by when typed, never shown (frame data's
   *  wiki names and short names). */
  terms?: readonly string[];
}

export interface ComboGroup {
  /** The group heading, or null for a list with no headings. */
  label: string | null;
  options: ComboOption[];
}

/** Lower case with every run of whitespace removed: "Mech Hisui" and "mechhisui" are the same. */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '');
}

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** Alphabetical by the name shown (case-insensitive); equal names keep their value order. */
function byLabel(a: ComboOption, b: ComboOption): number {
  return collator.compare(a.label, b.label) || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0);
}

/**
 * One group's options for the typed text. With nothing typed, all of them in alphabetical order.
 * Otherwise only options with a name (the label or one of its terms) that contains the text
 * (ignoring case and spaces): those with a name that starts with it first, then the rest, each
 * part alphabetical by label, or with `inOrder` in the order given.
 */
export function filterOptions(options: readonly ComboOption[], typed: string, inOrder = false): ComboOption[] {
  const needle = normalize(typed);
  const order = (list: ComboOption[]) => (inOrder ? list : list.sort(byLabel));
  if (!needle) return order([...options]);
  const starts: ComboOption[] = [];
  const inside: ComboOption[] = [];
  for (const o of options) {
    const names = [o.label, ...(o.terms ?? [])].map(normalize);
    if (names.some((name) => name.startsWith(needle))) starts.push(o);
    else if (names.some((name) => name.includes(needle))) inside.push(o);
  }
  return [...order(starts), ...order(inside)];
}

/**
 * Applies `filterOptions` to every group, keeping the groups in the order given and dropping
 * those left empty. The prefix-first rule works inside each group, so the group headings stay
 * where they are as the text changes.
 */
export function filterGroups(groups: readonly ComboGroup[], typed: string, inOrder = false): ComboGroup[] {
  return groups
    .map((g) => ({ label: g.label, options: filterOptions(g.options, typed, inOrder) }))
    .filter((g) => g.options.length > 0);
}
