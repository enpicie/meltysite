// On the site (dispatch 2026-11-24, sprite viewer into the shell): the site's tokens and shell
// CSS (the fonts' <link>s come from the HTML plugin), and the shared sidebar: the same SiteNav every other page renders,
// reading the one config (site-shared/config.ts). SiteNav is a React component; the viewer is
// plain TypeScript, so React is used for this one mount and nothing else on the page.
// Imported first by page.ts (the entry), so site.css comes before the viewer's own style.css.
import 'meltysite-site-shared/site.css';
import { SiteNav } from 'meltysite-site-shared/SiteNav';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';

const host = document.getElementById('site-nav');
if (host) createRoot(host).render(createElement(SiteNav, { current: 'sprite-viewer' }));
