/**
 * The site navbar from design/wireframe.html. The other pages don't exist yet:
 * set their URLs here when they do. A link with no URL shows as plain text,
 * as the wireframe shows Discord.
 */
const SITE_LINKS: { label: string; href: string | null; current?: boolean; external?: boolean }[] = [
  { label: "Frame data", href: "./", current: true },
  { label: "Sprite viewer", href: null },
  { label: "Discord", href: null, external: true },
];
const HOME_URL = "/";

export function SiteNav() {
  return (
    <header className="navbar gutter">
      <a className="logo" href={HOME_URL}>MELTY BLOOD</a>
      <nav className="navlinks" aria-label="Site">
        {SITE_LINKS.map((link) =>
          link.href ? (
            <a
              key={link.label}
              className={`navlink${link.external ? " ext" : ""}`}
              href={link.href}
              aria-current={link.current ? "page" : undefined}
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
      </nav>
    </header>
  );
}
