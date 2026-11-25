// 2026-11-24 (dispatch, tool bar): the character field's matching and ordering (filter.ts), and
// that no page-wide shortcut fires while the field has focus (the field is an INPUT of type text).
import { describe, expect, it } from 'vitest';
import { filterGroups, filterOptions, normalize, type ComboGroup, type ComboOption } from 'meltysite-site-shared/combobox/filter';
import { actionFor, KEYMAP } from '../../src/view/transport';

const opt = (label: string, value = label.toLowerCase()): ComboOption => ({ value, label });
const labels = (list: ComboOption[]) => list.map((o) => o.label);

describe('normalize: case and spaces are ignored', () => {
  it('lower-cases and removes every run of whitespace', () => {
    expect(normalize('Mech Hisui')).toBe('mechhisui');
    expect(normalize('  A \t b\n')).toBe('ab');
    expect(normalize('')).toBe('');
  });
});

describe('filterOptions', () => {
  const all = [opt('Warachia'), opt('akiha'), opt('Arcueid'), opt('Mech Hisui'), opt('Hisui'), opt('aoko'), opt('Nrvnqsr Chaos')];

  it('with nothing typed, lists everything alphabetical by the name shown, ignoring case', () => {
    expect(labels(filterOptions(all, ''))).toEqual(['akiha', 'aoko', 'Arcueid', 'Hisui', 'Mech Hisui', 'Nrvnqsr Chaos', 'Warachia']);
    expect(labels(filterOptions(all, '   '))).toEqual(labels(filterOptions(all, '')));
  });

  it('keeps names that contain the text, ignoring case', () => {
    expect(labels(filterOptions(all, 'AR'))).toEqual(['Arcueid', 'Warachia']);
    expect(labels(filterOptions(all, 'zzz'))).toEqual([]);
  });

  it('puts the names that start with the text first, then the rest, each part alphabetical', () => {
    // "hisui" starts "Hisui" and sits inside "Mech Hisui".
    expect(labels(filterOptions(all, 'hisui'))).toEqual(['Hisui', 'Mech Hisui']);
    // "a": starts akiha, aoko, Arcueid; inside Mech Hisui? no. Warachia has an "a" inside.
    expect(labels(filterOptions(all, 'a'))).toEqual(['akiha', 'aoko', 'Arcueid', 'Nrvnqsr Chaos', 'Warachia']);
  });

  it('a prefix match comes before a name that sorts earlier but only contains the text', () => {
    const names = [opt('Aion Sion'), opt('Bsion'), opt('Sion'), opt('Sionel')];
    expect(labels(filterOptions(names, 'sion'))).toEqual(['Sion', 'Sionel', 'Aion Sion', 'Bsion']);
  });

  it('ignores spaces in the text and in the names', () => {
    expect(labels(filterOptions(all, 'mech hisui'))).toEqual(['Mech Hisui']);
    expect(labels(filterOptions(all, 'mechh'))).toEqual(['Mech Hisui']);
    expect(labels(filterOptions(all, 'h h'))).toEqual(['Mech Hisui']); // "hh" is only inside "mechhisui"
    expect(labels(filterOptions(all, 'chaos'))).toEqual(['Nrvnqsr Chaos']);
  });

  it('orders by the name shown, not by the value', () => {
    const edited = [opt('Zeta', 'aaa'), opt('Alpha', 'zzz')];
    expect(labels(filterOptions(edited, ''))).toEqual(['Alpha', 'Zeta']);
  });

  it('orders equal names by value, and numbers by their value', () => {
    expect(filterOptions([opt('Same', 'b'), opt('same', 'a')], '').map((o) => o.value)).toEqual(['a', 'b']);
    expect(labels(filterOptions([opt('Ver 10'), opt('Ver 2')], ''))).toEqual(['Ver 2', 'Ver 10']);
  });

  it('does not change its input', () => {
    const input = [opt('b'), opt('a')];
    filterOptions(input, '');
    expect(labels(input)).toEqual(['b', 'a']);
  });
});

describe('filterGroups', () => {
  const groups: ComboGroup[] = [
    { label: 'Characters', options: [opt('Sion'), opt('Arc'), opt('Aoko')] },
    { label: 'Specials & bosses', options: [opt('Roa'), opt('Argent'), opt('Mech Arc')] },
  ];

  it('keeps the groups in the order given, each alphabetical', () => {
    const out = filterGroups(groups, '');
    expect(out.map((g) => g.label)).toEqual(['Characters', 'Specials & bosses']);
    expect(out.map((g) => labels(g.options))).toEqual([['Aoko', 'Arc', 'Sion'], ['Argent', 'Mech Arc', 'Roa']]);
  });

  it('applies the prefix-first rule inside each group and drops a group left empty', () => {
    const out = filterGroups(groups, 'arc');
    expect(out.map((g) => g.label)).toEqual(['Characters', 'Specials & bosses']);
    expect(out.map((g) => labels(g.options))).toEqual([['Arc'], ['Mech Arc']]);
    expect(filterGroups(groups, 'sion').map((g) => g.label)).toEqual(['Characters']);
    expect(filterGroups(groups, 'nothing')).toEqual([]);
  });

  it('passes a group with no heading through', () => {
    expect(filterGroups([{ label: null, options: [opt('b'), opt('a')] }], '')[0].label).toBeNull();
  });
});

describe('the page-wide shortcuts and the character field', () => {
  // The field is <input type="text">. Every key the viewer maps is ignored there except Esc, which
  // the field handles itself while its list is open and otherwise leaves to the page (blur).
  const field = { tagName: 'INPUT', type: 'text' };
  it('no mapped key fires from the field, Shift+arrows and Space included', () => {
    for (const key of Object.keys(KEYMAP)) {
      if (key === 'Escape') continue;
      expect(actionFor({ key }, field), key).toBeNull();
      expect(actionFor({ key, shiftKey: true }, field), `Shift+${key}`).toBeNull();
    }
  });

  it('Esc still reaches the page, which blurs the field', () => {
    expect(actionFor({ key: 'Escape' }, field)).toBe('escape');
  });
});
