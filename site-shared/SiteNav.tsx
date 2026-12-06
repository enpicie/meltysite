/**
 * The site sidebar from design/wireframe.html: the same list on every page, with the
 * current page marked. On a phone it folds into a bar with the wordmark (a link home) and a
 * Menu button; on a wide screen the wordmark sits at the sidebar's foot and there is no Menu
 * button (site.css, .sidetop).
 * The list itself lives in config.ts (NAV_GROUPS). A link with no URL shows as plain text.
 */
import { Fragment, useState } from "react";
import { HOME_URL, NAV_GROUPS, SITE_NAME, WORDMARK, type PageId } from "./config.ts";

/** `current`: the page rendering the sidebar; its sidebar item is marked as the current page. */
export function SiteNav({ current }: { current: PageId }) {
  const [open, setOpen] = useState(false);
  return (
    <aside className={`side${open ? " open" : ""}`}>
      <div className="sidetop">
        <a className="logo" href={HOME_URL}>
          <img src={WORDMARK.src} alt={SITE_NAME} width={WORDMARK.width} height={WORDMARK.height} />
        </a>
        <button
          type="button"
          className="menu"
          aria-expanded={open}
          aria-controls="site-links"
          onClick={() => setOpen((v) => !v)}
        >
          Menu
        </button>
      </div>
      <nav className="sidelinks" id="site-links" aria-label="Site">
        {NAV_GROUPS.map((group, index) => (
          <Fragment key={index}>
            {index > 0 && <hr className="siderule" />}
            {group.map((link) =>
              link.href ? (
                <a
                  key={link.label}
                  className={`navlink${link.external ? " ext" : ""}`}
                  href={link.href}
                  aria-current={link.page && link.page === current ? "page" : undefined}
                  {...(link.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                >
                  {link.label}
                </a>
              ) : (
                <span key={link.label} className={`navlink${link.external ? " ext" : ""}`}>
                  {link.label}
                </span>
              ),
            )}
          </Fragment>
        ))}
      </nav>
    </aside>
  );
}
