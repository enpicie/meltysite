/**
 * The four views, rendered to markup: what each one shows, in what order, and the link
 * helpers and art slots. Nothing here depends on today's config values; what the views
 * do with a null or a set URL is in configStates.test.tsx.
 */
import { HOME_LOGO } from "meltysite-site-shared/config";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExternalLink, Page, Row } from "../src/Page.tsx";
import { Events } from "../src/pages/Events.tsx";
import { Home, StageArt } from "../src/pages/Home.tsx";
import { Learn } from "../src/pages/Learn.tsx";
import { escapeHtml } from "./withConfig.ts";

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
  it("shows the logo from config as the page's one h1, named by its alt text, with its size set", () => {
    const { src, alt, width, height } = HOME_LOGO;
    expect(html).toContain(`<h1 class="home-logo"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="${width}" height="${height}"/></h1>`);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    // The text title it replaced is gone (2026-11-25).
    expect(html).not.toContain('class="title"');
    expect(html).not.toContain('class="play"');
  });

  it("has two buttons, Download (filled) first, then Discord, each opening its own modal", () => {
    const buttons = html.slice(html.indexOf('class="buttons"'));
    expect(buttons).toMatch(/^class="buttons"><button type="button" class="big fill"[^>]*>Download<\/button><dialog [^>]*><\/dialog><button type="button" class="big"[^>]*>Discord<\/button><dialog [^>]*><\/dialog><\/div>/);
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

describe("Learn Melty", () => {
  it("has the wireframe's four rows, in order", () => {
    const titles = [...render(<Learn />).matchAll(/<strong class="ext">([^<]*)<\/strong>/g)].map((m) => m[1]);
    expect(titles).toEqual(["Beginner’s guide", "Beginner characters", "Mizuumi wiki", "Match videos"]);
  });
});

describe("Events", () => {
  // The page's states, tabs, cards and modal are in events.test.tsx.
  const html = render(<Events />);

  // The panel runs wider than a panel of prose, for the bands (docs/events-resources-design.md, section 6).
  it("is the inner page's one wide panel, titled Events, the submit link beside the title, with no example placeholder left", () => {
    expect(html).toMatch(
      /^<main id="content" class="stage gutter" tabindex="-1"><section class="panel wide" aria-labelledby="panel-title"><div class="panel-head"><h1 id="panel-title">Events<\/h1><span class="big"><span class="ext">Submit or edit an event<\/span><\/span><\/div>/,
    );
    expect(html).not.toContain('class="example"');
  });

  it("has no form or input: it only reads (the submit form is build step 3)", () => {
    expect(html).not.toMatch(/<(form|input|select|textarea)/);
  });
});
