// A small reader for frame data's own stylesheet, so a test can ask what applies to a selector
// at a given window width without depending on how the CSS is written: rules are found by
// selector wherever they sit (merged selectors, inside @media), declarations by property
// (flex shorthand or longhands), width conditions are evaluated in either syntax
// ("max-width: 720px" or "width > 720px"), and lengths are compared in px whatever their unit.
// Shaped after the sprite viewer's test/helpers/css.ts. Enough for this stylesheet; not a CSS
// engine: no nesting, no specificity (rules are taken in source order), and any @media
// condition other than a width (prefers-reduced-motion, say) counts as not matching.

interface Rule {
  selectors: string[];
  decls: Map<string, string>;
  /** The at-rule preludes around it, outermost first. */
  at: string[];
}

function parse(css: string): Rule[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  const walk = (text: string, at: string[]) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf("{", i);
      if (open < 0) break;
      const prelude = text.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      for (; j < text.length && depth > 0; j++) {
        if (text[j] === "{") depth++;
        else if (text[j] === "}") depth--;
      }
      const body = text.slice(open + 1, j - 1);
      if (prelude.startsWith("@")) walk(body, [...at, prelude]);
      else {
        const decls = new Map<string, string>();
        for (const d of body.split(";")) {
          const k = d.indexOf(":");
          if (k > 0) decls.set(d.slice(0, k).trim(), d.slice(k + 1).trim());
        }
        rules.push({ selectors: prelude.split(",").map((s) => s.trim().replace(/\s+/g, " ")), decls, at });
      }
      i = j;
    }
  };
  walk(src, []);
  return rules;
}

const PX: Record<string, number> = { px: 1 };

/** Does one at-rule prelude hold at this window width? Only width conditions can. */
function holds(prelude: string, width: number): boolean {
  const m = /^@media\s+(.*)$/.exec(prelude);
  if (!m) return false;
  const conditions = m[1]!.split(/\s+and\s+/);
  return conditions.every((c) => {
    const inner = c.trim().replace(/^\(|\)$/g, "").trim();
    let r = /^(min|max)-width\s*:\s*([\d.]+)(px)$/.exec(inner);
    if (r) return r[1] === "min" ? width >= Number(r[2]) * PX[r[3]!]! : width <= Number(r[2]) * PX[r[3]!]!;
    r = /^width\s*(>=|<=|>|<)\s*([\d.]+)(px)$/.exec(inner);
    if (r) {
      const n = Number(r[2]) * PX[r[3]!]!;
      return { ">": width > n, ">=": width >= n, "<": width < n, "<=": width <= n }[r[1]!]!;
    }
    return false;
  });
}

export class Sheet {
  private readonly rules: Rule[];
  constructor(css: string) {
    this.rules = parse(css);
  }

  /** Every max-width / "width <" breakpoint the sheet uses, in px. */
  maxWidths(): number[] {
    const out = new Set<number>();
    for (const r of this.rules) for (const p of r.at) for (const m of p.matchAll(/max-width\s*:\s*([\d.]+)px|width\s*<=?\s*([\d.]+)px/g)) out.add(Number(m[1] ?? m[2]));
    return [...out];
  }

  /** The declarations that apply to `selector` at a window `width`, later rules winning. */
  at(selector: string, width: number): Map<string, string> {
    const out = new Map<string, string>();
    for (const r of this.rules) {
      if (!r.selectors.includes(selector) || !r.at.every((p) => holds(p, width))) continue;
      for (const [k, v] of r.decls) {
        if (k === "flex") {
          const [grow, shrink, basis] = flexShorthand(v);
          out.set("flex-grow", grow).set("flex-shrink", shrink).set("flex-basis", basis);
        } else out.set(k, v);
      }
    }
    return out;
  }

  /** Every selector that has a rule anywhere in the sheet. */
  selectors(): string[] {
    return [...new Set(this.rules.flatMap((r) => r.selectors))];
  }

  /** Every declaration on `selector`, at any width, as [property, value]. */
  everywhere(selector: string): [string, string][] {
    return this.rules.filter((r) => r.selectors.includes(selector)).flatMap((r) => [...r.decls]);
  }
}

function flexShorthand(value: string): [string, string, string] {
  const parts = value.trim().split(/\s+/);
  if (parts[0] === "none") return ["0", "0", "auto"];
  if (parts[0] === "auto") return ["1", "1", "auto"];
  if (parts.length === 1 && /^[\d.]+$/.test(parts[0]!)) return [parts[0]!, "1", "0%"];
  return [parts[0]!, parts[1] ?? "1", parts[2] ?? "0%"];
}

/**
 * A length in px: px, em, rem and ch, and calc() of those. em and rem are the page's 15px;
 * ch is taken as 0.6em, near the page font's digit width. Only good for comparisons with a
 * wide margin, which is all the tests ask of it.
 */
export function px(value: string, fontPx = 15): number {
  const expr = value
    .trim()
    .replace(/^calc\((.*)\)$/, "$1")
    .replace(/(-?\d*\.?\d+)(px|rem|em|ch)/g, (_, n: string, unit: string) => String(Number(n) * ({ px: 1, rem: fontPx, em: fontPx, ch: fontPx * 0.6 } as Record<string, number>)[unit]!));
  if (!/^[\d.\s+\-*/()]+$/.test(expr)) throw new Error(`not a plain length: ${value}`);
  return Function(`return (${expr});`)() as number;
}
