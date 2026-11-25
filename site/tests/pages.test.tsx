/**
 * The four views, rendered to markup: what each one shows, in what order, and the link
 * helpers and art slots. Nothing here depends on today's config values; what the views
 * do with a null or a set URL is in configStates.test.tsx.
 */
import { HOME_TITLE } from "meltysite-site-shared/config";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExternalLink, Page, Row } from "../src/Page.tsx";
import { Events } from "../src/pages/Events.tsx";
import { GetTheGame } from "../src/pages/GetTheGame.tsx";
import { Home, StageArt } from "../src/pages/Home.tsx";
import { Learn } from "../src/pages/Learn.tsx";

const render = (node: ReactNode) => renderToStaticMarkup(node);

describe("link helpers", () => {
  it("renders an outside link in a new tab with the arrow, or plain text in its place when the URL is null", () => {
    expect(render(<ExternalLink href="https://example.org/" className="big">Discord</ExternalLink>)).toBe(
      '<a class="big" href="https://example.org/" target="_blank" rel="noopener noreferrer"><span class="ext">Discord</span></a>',
    );
    expect(render(<ExternalLink href={null} className="big">Discord</ExternalLink>)).toBe(
      '<span class="big"><span class="ext">Discord</span></span>',
    );
  });

  it("renders a row as a link, or as the same row with no link", () => {
    expect(render(<Row title="T" sub="S" href="https://example.org/" />)).toBe(
      '<a class="rowlink" href="https://example.org/" target="_blank" rel="noopener noreferrer"><strong class="ext">T</strong><span class="sub">S</span></a>',
    );
    expect(render(<Row title="T" sub="S" href={null} />)).toBe('<div class="rowlink"><strong class="ext">T</strong><span class="sub">S</span></div>');
  });
});

describe("Page", () => {
  it("puts a skip link first, then the sidebar, then the view holding the page", () => {
    const html = render(<Page current="learn"><Learn /></Page>);
    const order = ['class="skip-link" href="#content"', 'class="side"', 'class="view"', 'id="content"'].map((s) => html.indexOf(s));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html.match(/<main/g)).toHaveLength(1);
  });
});

describe("Home", () => {
  const html = render(<Home />);

  // The art, null and set, is in configStates.test.tsx; the Discord modal in discord.test.tsx.
  it("shows the title from config as the wireframe draws it, the small line over the big one", () => {
    const { above, before, accent, after } = HOME_TITLE;
    expect(html).toContain(`<span class="play">${above}</span><h1>${before}<span>${accent}</span>${after}</h1>`);
  });

  it("has two buttons, Get the Game (filled, to /get/) first, then Discord (opens its modal)", () => {
    const buttons = html.slice(html.indexOf('class="buttons"'));
    expect(buttons).toMatch(/^class="buttons"><a class="big fill" href="\/get\/">Get the Game<\/a><button type="button" class="big"[^>]*>Discord<\/button><dialog [^>]*><\/dialog><\/div>/);
  });

  it("ends with About the game, and nothing after it", () => {
    expect(html).toMatch(/<section class="about gutter"[^>]*>.*About the game.*<\/section><\/main>$/);
  });
});

describe("StageArt", () => {
  it("is nothing with no art", () => {
    expect(render(<StageArt art={{ landscape: null, portrait: null }} />)).toBe("");
  });

  it("uses the 4:5 crop on phones and the 16:9 image elsewhere, as decoration", () => {
    expect(render(<StageArt art={{ landscape: "/art/wide.jpg", portrait: "/art/tall.jpg" }} />)).toBe(
      '<picture class="stage-art"><source media="(max-width: 560px)" srcSet="/art/tall.jpg"/><img src="/art/wide.jpg" alt=""/></picture>',
    );
  });

  it("uses whichever one exists when only one is set", () => {
    expect(render(<StageArt art={{ landscape: "/art/wide.jpg", portrait: null }} />)).toBe('<picture class="stage-art"><img src="/art/wide.jpg" alt=""/></picture>');
    expect(render(<StageArt art={{ landscape: null, portrait: "/art/tall.jpg" }} />)).toBe('<picture class="stage-art"><img src="/art/tall.jpg" alt=""/></picture>');
  });
});

describe("Get the Game", () => {
  const html = render(<GetTheGame />);

  it("follows the wireframe's panel, in order", () => {
    const parts = ["<h1", "Download the installer", "Includes the game", '<hr class="rule"/>', "Steam version", "<details>", ...["Game files", "CCCaster", "Concerto"].map((part) => `<span class="ext">${part}</span>`), "Extract them into the same folder."];
    const at = parts.map((p) => html.indexOf(p));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  // Each link here, null and set, is in configStates.test.tsx.
  it("has exactly one download button", () => {
    expect(html.match(/Download the installer/g)).toHaveLength(1);
  });
});

describe("Learn Melty", () => {
  it("has the wireframe's four rows, in order", () => {
    const titles = [...render(<Learn />).matchAll(/<strong class="ext">([^<]*)<\/strong>/g)].map((m) => m[1]);
    expect(titles).toEqual(["Beginner’s guide", "Beginner characters", "Mizuumi wiki", "Match videos"]);
  });
});

describe("Events", () => {
  const html = render(<Events />);

  it("is a static placeholder: the example tag, three example rows and the closing line", () => {
    expect(html).toContain('<span class="example">example events</span>');
    expect(html.match(/class="rowlink"/g)).toHaveLength(3);
    expect(html).toContain("Recurring events only.");
  });

  it("has no form, input or button", () => {
    expect(html).not.toMatch(/<(form|input|button|select|textarea)/);
  });
});
