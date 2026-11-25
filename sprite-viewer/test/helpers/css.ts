// A small reader for the viewer's own stylesheet, so tests can ask what a rule declares without
// depending on how it is written (sixth review F2): rules are found by selector wherever they sit
// (merged selectors, inside @media or @container), declarations by property (shorthand or
// longhand), and lengths are compared in px whatever their unit, with var() resolved through
// :root custom properties and calc() of plain lengths evaluated. Enough for this stylesheet;
// not a CSS engine.

export interface Rule {
  selectors: string[];
  decls: Map<string, string>;
  /** The at-rule preludes around it, outermost first ("@media (max-width: 900px)"). */
  at: string[];
}

/** Every style rule in `css`, in source order. */
export function parseCss(css: string): Rule[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  const walk = (text: string, at: string[]) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const prelude = text.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      for (; j < text.length && depth > 0; j++) {
        if (text[j] === '{') depth++;
        else if (text[j] === '}') depth--;
      }
      const body = text.slice(open + 1, j - 1);
      if (prelude.startsWith('@')) walk(body, [...at, prelude]);
      else {
        const decls = new Map<string, string>();
        for (const d of body.split(';')) {
          const k = d.indexOf(':');
          if (k > 0) decls.set(d.slice(0, k).trim(), d.slice(k + 1).trim());
        }
        rules.push({ selectors: prelude.split(',').map((s) => s.trim().replace(/\s+/g, ' ')), decls, at });
      }
      i = j;
    }
  };
  walk(src, []);
  return rules;
}

export class Sheet {
  readonly rules: Rule[];
  constructor(css: string) {
    this.rules = parseCss(css);
  }

  /** Rules with exactly this selector among their selectors (outside any at-rule unless `at` is given). */
  rulesFor(selector: string, at: (prelude: string[]) => boolean = (p) => p.length === 0): Rule[] {
    return this.rules.filter((r) => r.selectors.includes(selector) && at(r.at));
  }

  /** The last value declared for `prop` on `selector` (later rules win, as in the cascade). */
  get(selector: string, prop: string, at?: (prelude: string[]) => boolean): string | undefined {
    let value: string | undefined;
    for (const r of this.rulesFor(selector, at)) if (r.decls.has(prop)) value = r.decls.get(prop);
    return value;
  }

  /** A :root custom property, from the stylesheets given to `withRoot`. */
  private roots = new Map<string, string>();
  withRoot(...sheets: Sheet[]): this {
    for (const s of [this, ...sheets]) for (const r of s.rulesFor(':root')) for (const [k, v] of r.decls) if (k.startsWith('--')) this.roots.set(k, v);
    return this;
  }

  /** `value` with var() replaced by the custom property's value, or the fallback. */
  resolve(value: string): string {
    let v = value;
    for (let n = 0; n < 10 && v.includes('var('); n++) {
      v = v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\))?[^()]*))?\)/, (_, name: string, fallback?: string) => this.roots.get(name) ?? fallback ?? '');
    }
    return v.trim();
  }

  /** A length in px: px, rem (root 14px), em and ch (of `fontPx`; ch is 0.6em in the mono face), calc() of those. */
  px(value: string, fontPx = 14): number {
    const v = this.resolve(value);
    const expr = v
      .replace(/^calc\((.*)\)$/, '$1')
      .replace(/(-?\d*\.?\d+)(px|rem|em|ch)/g, (_, n: string, unit: string) => String(Number(n) * ({ px: 1, rem: 14, em: fontPx, ch: fontPx * 0.6 } as Record<string, number>)[unit]));
    if (!/^[\d.\s+\-*/()]+$/.test(expr)) throw new Error(`not a plain length: ${value}`);
    return Function(`return (${expr});`)() as number;
  }

  /** flex-grow / flex-shrink / flex-basis of `selector`, from the shorthand or the longhands. */
  flex(selector: string): { grow: number; shrink: number; basis: string } {
    const out = { grow: 0, shrink: 1, basis: 'auto' };
    for (const r of this.rulesFor(selector)) {
      const f = r.decls.get('flex');
      if (f !== undefined) {
        const parts = this.resolve(f).split(/\s+/);
        if (parts.length === 1 && /^\d/.test(parts[0]) && !/[a-z%]/.test(parts[0])) Object.assign(out, { grow: Number(parts[0]), shrink: 1, basis: '0%' });
        else if (parts[0] === 'none') Object.assign(out, { grow: 0, shrink: 0, basis: 'auto' });
        else Object.assign(out, { grow: Number(parts[0]), shrink: Number(parts[1] ?? 1), basis: parts[2] ?? '0%' });
      }
      if (r.decls.has('flex-grow')) out.grow = Number(r.decls.get('flex-grow'));
      if (r.decls.has('flex-shrink')) out.shrink = Number(r.decls.get('flex-shrink'));
      if (r.decls.has('flex-basis')) out.basis = r.decls.get('flex-basis')!;
    }
    return out;
  }
}

/** The number of tracks in a grid-template value, counting repeat(n, …) as n. */
export function trackCount(value: string): number {
  let n = 0;
  let depth = 0;
  let token = '';
  const flush = () => {
    const t = token.trim();
    if (t) {
      const rep = /^repeat\(\s*(\d+)\s*,/.exec(t);
      n += rep ? Number(rep[1]) : 1;
    }
    token = '';
  };
  for (const c of value) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ' ' && depth === 0) flush();
    else token += c;
  }
  flush();
  return n;
}
