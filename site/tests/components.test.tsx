/**
 * The five shared components the events page and (next) the resources page are built from
 * (site/src/SectionBand.tsx, SubGroup.tsx, ItemCard.tsx, ItemRow.tsx, FilterPills.tsx):
 * what each one renders, and the rules that belong to the component rather than to a page —
 * SubGroup rendering nothing at all when it has no items, and the pills being a
 * single-select group rather than a tab set. How the resources page uses them is
 * resources.test.tsx.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FilterPills, pillAfterKey, pillOverflow } from "../src/FilterPills.tsx";
import { ItemCard } from "../src/ItemCard.tsx";
import { ItemRow } from "../src/ItemRow.tsx";
import { bandIndex, SectionBand } from "../src/SectionBand.tsx";
import { SubGroup } from "../src/SubGroup.tsx";

const noContent = () => null;
const render = renderToStaticMarkup;

describe("SectionBand", () => {
  it("is the tag (four dots, the two-digit index, the name) over the body, named by its heading", () => {
    expect(render(<SectionBand id="part" index={1} name="North America"><p>body</p></SectionBand>)).toBe(
      '<section class="band" id="part" aria-labelledby="part-title">' +
        '<div class="band-tag">' +
        '<span class="band-dots" aria-hidden="true"><span class="dot"></span><span class="dot"></span><span class="dot"></span><span class="dot"></span></span>' +
        '<span class="band-index">01</span>' +
        '<h2 class="band-name" id="part-title">North America</h2>' +
        "</div>" +
        '<div class="band-body"><p>body</p></div>' +
        "</section>",
    );
  });

  it("shows a count only when it is given one, zero included", () => {
    expect(render(<SectionBand id="p" index={2} name="EMEA" count={0}>x</SectionBand>)).toContain('<span class="band-count">0</span>');
    expect(render(<SectionBand id="p" index={2} name="EMEA" count={4}>x</SectionBand>)).toContain('<span class="band-count">4</span>');
    expect(render(<SectionBand id="p" index={2} name="EMEA">x</SectionBand>)).not.toContain("band-count");
  });

  it("numbers from 01, and reads anything that isn't a whole number of at least 1 as 01", () => {
    expect([1, 2, 10, 100].map(bandIndex)).toEqual(["01", "02", "10", "100"]);
    expect([0, -3, 1.7, Number.NaN, Number.POSITIVE_INFINITY].map(bandIndex)).toEqual(["01", "01", "01", "01", "01"]);
  });
});

describe("SubGroup", () => {
  const items = (list: readonly string[]) => <SubGroup label="Next Major" items={list}>{(item) => <span key={item}>{item}</span>}</SubGroup>;

  it("is its label over its items", () => {
    expect(render(items(["one", "two"]))).toBe(
      '<div class="subgroup"><h3 class="subgroup-label">Next Major</h3><div class="subgroup-items"><span>one</span><span>two</span></div></div>',
    );
  });

  // Noah's rule, 2026-11-30: "label should not appear if there is not an event to show."
  it("renders nothing at all — the label included — when it has no items", () => {
    expect(render(items([]))).toBe("");
    expect(render(<SubGroup label="Next Major" items={undefined}>{() => <span />}</SubGroup>)).toBe("");
  });

  it("never calls the render function when it has no items", () => {
    const one = vi.fn(() => <span />);
    render(<SubGroup label="Next Major" items={[]}>{one}</SubGroup>);
    expect(one).not.toHaveBeenCalled();
  });

  it("hands each item and its index to the render function, in order", () => {
    const html = render(<SubGroup label="L" items={["a", "b"]}>{(item, at) => <span key={at}>{`${at}:${item}`}</span>}</SubGroup>);
    expect(html).toContain("<span>0:a</span><span>1:b</span>");
  });
});

describe("ItemCard", () => {
  it("is its words (the kind, the title, the description) then its media, as one button that opens a modal", () => {
    expect(render(<ItemCard media={<i>slot</i>} kind="Video" heading="Example" blurb="What it is." titleId="t" content={noContent} />)).toBe(
      '<button type="button" class="item-card" aria-haspopup="dialog">' +
        '<span class="item-text"><span class="item-kind">Video</span><strong class="item-heading">Example</strong><span class="item-blurb">What it is.</span></span>' +
        '<span class="item-media"><i>slot</i></span>' +
        "</button>" +
        '<dialog class="modal" aria-labelledby="t"></dialog>',
    );
  });

  it("leaves out the kind and the description where there are none, rather than empty ones", () => {
    for (const missing of [undefined, ""]) {
      const html = render(<ItemCard media={null} kind={missing} heading="Bare" blurb={missing} titleId="t" content={noContent} />);
      expect(html).not.toContain("item-kind");
      expect(html).not.toContain("item-blurb");
      expect(html).toContain('<span class="item-media"></span>');
    }
  });

  it("puts the description right under the title and who made it after, quieter, and nothing where no one is named", () => {
    expect(render(<ItemCard media={null} heading="H" byline="By Alps" blurb="B" titleId="t" content={noContent} />)).toContain(
      '<strong class="item-heading">H</strong><span class="item-blurb">B</span><span class="item-sub item-byline">By Alps</span>',
    );
    for (const byline of [undefined, ""]) expect(render(<ItemCard media={null} heading="H" byline={byline} titleId="t" content={noContent} />)).not.toContain("item-byline");
  });

  it("marks a wide card, which takes its row to itself, and only a wide one", () => {
    expect(render(<ItemCard media={null} heading="H" wide titleId="t" content={noContent} />)).toMatch(/^<button type="button" class="item-card wide"/);
    expect(render(<ItemCard media={null} heading="H" titleId="t" content={noContent} />)).toMatch(/^<button type="button" class="item-card"/);
  });

  it("keeps the modal shut until it is opened", () => {
    const html = render(<ItemCard media={null} heading="H" titleId="t" content={() => <p>inside</p>} />);
    expect(html).toContain('<dialog class="modal" aria-labelledby="t"></dialog>');
    expect(html).not.toContain("inside");
  });
});

describe("ItemRow", () => {
  it("is the heading with its badge and note, and no media slot", () => {
    expect(render(<ItemRow heading="Example Weekly" badge="Online" note="Every Monday" titleId="t" content={noContent} />)).toBe(
      '<button type="button" class="item-row" aria-haspopup="dialog">' +
        '<span class="item-text"><strong class="item-heading">Example Weekly</strong></span>' +
        '<span class="item-meta"><span class="item-badge">Online</span><span class="item-note">Every Monday</span></span>' +
        "</button>" +
        '<dialog class="modal" aria-labelledby="t"></dialog>',
    );
  });

  it("drops the corner when there is neither a badge nor a note", () => {
    expect(render(<ItemRow heading="Bare" titleId="t" content={noContent} />)).not.toContain("item-meta");
  });

  // Noah asked for the description on the cards (design section 9); the rows have
  // descriptions too, and whether they want the line is his to say, not ours.
  it("has no clamped line: that is the card's", () => {
    expect(render(<ItemRow heading="H" badge="Online" note="Every Monday" titleId="t" content={noContent} />)).not.toContain("item-blurb");
  });
});

describe("FilterPills", () => {
  const options = [
    { id: "a", name: "Alpha", count: 2 },
    { id: "b", name: "Beta", count: 0 },
  ];
  const pills = (selected: string | null, onSelect: (id: string | null) => void = () => {}) => (
    <FilterPills label="Regions" allLabel="All regions" options={options} selected={selected} onSelect={onSelect} />
  );

  it("is a single-select group, not a tab set: radiogroup, radios, one tab stop", () => {
    const html = render(pills(null));
    expect(html).toContain('<div class="pills" role="radiogroup" aria-label="Regions">');
    expect(html).not.toContain('role="tab"');
    expect(html.match(/role="radio"/g)).toHaveLength(3);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html).toContain('aria-checked="true" tabindex="0">All regions</button>');
  });

  it("puts All first with no count, then each option with its count", () => {
    const html = render(pills(null));
    expect(html).toContain('>All regions</button>');
    expect(html).toContain('>Alpha<span class="pill-count">2</span>');
    expect(html).toContain('>Beta<span class="pill-count">0</span>');
  });

  it("dims an option with no items but leaves it selectable", () => {
    const html = render(pills(null));
    expect(html).toContain('class="pill empty" aria-checked="false" tabindex="-1">Beta');
    expect(html).not.toContain("disabled");
  });

  it("checks the selected option, and only it", () => {
    const html = render(pills("b"));
    expect(html).toContain('aria-checked="true" tabindex="0">Beta');
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
    expect(html).toContain('aria-checked="false" tabindex="-1">All regions</button>');
  });

  it("reads a selection that isn't one of the options as All, so the page is never left with nothing checked", () => {
    expect(render(pills("gone"))).toContain('aria-checked="true" tabindex="0">All regions</button>');
  });

  describe("with no All label", () => {
    const only = (selected: string | null) => <FilterPills label="Regions" options={options} selected={selected} onSelect={() => {}} />;
    const radios = (html: string) => [...html.matchAll(/role="radio" class="pill[^"]*" aria-checked="(true|false)" tabindex="(0|-1)">([^<]*)</g)].map((m) => [m[3], m[1], m[2]]);

    it("has no All pill: one pill per option, still one radiogroup with one tab stop", () => {
      const html = render(only("b"));
      expect(html).toContain('<div class="pills" role="radiogroup" aria-label="Regions">');
      expect(radios(html)).toEqual([
        ["Alpha", "false", "-1"],
        ["Beta", "true", "0"],
      ]);
      expect(html.match(/tabindex="0"/g)).toHaveLength(1);
      expect(html).not.toContain("All");
    });

    it("reads no selection, or one that isn't an option, as the first option, so something is always checked", () => {
      for (const selected of [null, "gone"]) {
        expect(radios(render(only(selected)))).toEqual([
          ["Alpha", "true", "0"],
          ["Beta", "false", "-1"],
        ]);
      }
    });
  });

  // The group's keys, as the component uses them; moving the focus itself is the browser run.
  it("steps with the arrows, wrapping at both ends, and goes to the ends with Home and End", () => {
    expect(pillAfterKey("ArrowRight", 0, 2)).toBe(1);
    expect(pillAfterKey("ArrowDown", 1, 2)).toBe(2);
    expect(pillAfterKey("ArrowRight", 2, 2)).toBe(0);
    expect(pillAfterKey("ArrowLeft", 1, 2)).toBe(0);
    expect(pillAfterKey("ArrowUp", 1, 2)).toBe(0);
    expect(pillAfterKey("ArrowLeft", 0, 2)).toBe(2);
    expect(pillAfterKey("Home", 2, 2)).toBe(0);
    expect(pillAfterKey("End", 0, 2)).toBe(2);
  });

  it("leaves every other key to the browser", () => {
    for (const key of ["Tab", "Enter", " ", "a", "PageDown", "Escape"]) {
      expect(pillAfterKey(key, 1, 2)).toBeUndefined();
    }
  });

  // No KeyboardEvent.key is ever one of these, so nothing on the page can reach it. It is
  // tested because the function is exported for the resources page to reuse and promises
  // that every key but its six is left to the browser: a lookup that walked Object's
  // prototype would answer a function here, and the component would act on it.
  it("answers for its six keys only, not for anything Object brings with it", () => {
    for (const key of ["constructor", "toString", "valueOf", "hasOwnProperty", "isPrototypeOf", "__proto__"]) {
      expect(pillAfterKey(key, 1, 2)).toBeUndefined();
    }
  });

  // The fade that tells a phone the strip continues (views.css, the max-width: 720px block).
  // The numbers are the strip measured on the built site at 375px: 306px of a 762px strip.
  it("marks every edge the strip continues past, from where it is scrolled to", () => {
    expect(pillOverflow(0, 762, 306)).toBe("end");
    expect(pillOverflow(228, 762, 306)).toBe("start end");
    expect(pillOverflow(456, 762, 306)).toBe("start");
  });

  it("marks no edge at all on a strip that does not scroll", () => {
    expect(pillOverflow(0, 306, 306)).toBeUndefined();
    expect(pillOverflow(0, 200, 306)).toBeUndefined();
  });

  // Widths are fractional, so an unscrolled strip can report half a pixel more than it shows
  // and a fully scrolled one half a pixel less: neither is content anyone can reach.
  it("does not claim there is more over a pixel of fractional width", () => {
    expect(pillOverflow(0, 306.5, 306)).toBeUndefined();
    expect(pillOverflow(0.5, 762, 306)).toBe("end");
    expect(pillOverflow(455.6, 762, 306)).toBe("start");
  });

  it("stays put when it is the only pill, rather than stepping off the end", () => {
    expect([pillAfterKey("ArrowRight", 0, 0), pillAfterKey("ArrowLeft", 0, 0), pillAfterKey("End", 0, 0)]).toEqual([0, 0, 0]);
  });
});
