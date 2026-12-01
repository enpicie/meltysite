/**
 * What every page of the site has: a skip link, the shared sidebar, and the page's one
 * <main> (id="content") to the right of it. Also the small link helpers the pages share.
 */
import { SiteNav } from "meltysite-site-shared/SiteNav";
import type { PageId } from "meltysite-site-shared/config";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "meltysite-site-shared/site.css";
import "./views.css";

export function Page({ current, children }: { current: PageId; children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#content">Skip to content</a>
      <div className="shell">
        <SiteNav current={current} />
        <div className="view">{children}</div>
      </div>
    </>
  );
}

/** Each page's entry calls this once. */
export function mountPage(current: PageId, content: ReactNode) {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Page current={current}>{content}</Page>
    </StrictMode>,
  );
}

/**
 * A link that leaves the site: opens in a new tab and carries the arrow mark. With no
 * URL (not decided yet) it renders the same text in the same place, as plain text.
 */
export function ExternalLink({ href, className, children }: { href: string | null; className?: string; children: ReactNode }) {
  const label = <span className="ext">{children}</span>;
  return href ? (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
  ) : (
    <span className={className}>{label}</span>
  );
}

/**
 * One of the wireframe's row links: a title over a short line (if any), leaving the site.
 * With an `icon` (a Discord server's), a 40px round image sits beside the text; it is
 * decorative, since the title names the server. Without one the row is unchanged.
 */
export function Row({ title, sub, href, icon }: { title: string; sub?: string; href: string | null; icon?: string }) {
  const text = (
    <>
      <strong className="ext">{title}</strong>
      {sub && <span className="sub">{sub}</span>}
    </>
  );
  const inner = icon ? (
    <>
      <img className="row-icon" src={icon} alt="" width={40} height={40} />
      <span className="row-text">{text}</span>
    </>
  ) : (
    text
  );
  const className = icon ? "rowlink with-icon" : "rowlink";
  return href ? (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">{inner}</a>
  ) : (
    <div className={className}>{inner}</div>
  );
}

/**
 * The inner pages: one centred panel, titled. `action` is the one control that belongs
 * beside the title rather than in the page (the events page's submit link); `wide` lets a
 * panel of bands run wider than a panel of prose, which stays bounded either way
 * (docs/events-resources-design.md, section 6).
 */
export function Panel({ title, action, wide, children }: { title: string; action?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <main id="content" className="stage gutter" tabIndex={-1}>
      <section className={wide ? "panel wide" : "panel"} aria-labelledby="panel-title">
        {action ? (
          <div className="panel-head">
            <h1 id="panel-title">{title}</h1>
            {action}
          </div>
        ) : (
          <h1 id="panel-title">{title}</h1>
        )}
        {children}
      </section>
    </main>
  );
}
