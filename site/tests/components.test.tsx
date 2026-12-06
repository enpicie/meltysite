/**
 * The shared components the resources page is built from (site/src/SectionBand.tsx,
 * SubGroup.tsx, ItemCard.tsx): what each one renders, and the rules that belong to the
 * component rather than to a page, such as SubGroup rendering nothing at all when it has no
 * items. How the resources page uses them is resources.test.tsx.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ItemCard } from "../src/ItemCard.tsx";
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

  // The label does not appear when there is nothing to show under it.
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
    expect(render(<ItemCard media={null} heading="H" byline="by Alps" blurb="B" titleId="t" content={noContent} />)).toContain(
      '<strong class="item-heading">H</strong><span class="item-blurb">B</span><span class="item-sub item-byline">by Alps</span>',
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
