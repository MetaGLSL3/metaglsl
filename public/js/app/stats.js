// Likes / views (L.7): available when the Node server is online
// (same origin), or on the static site if settings.statsApi points to it.
import { SITE } from './util.js';
import { state } from './core.js';

export const statsApi = () => SITE.static ? String(state.settings.statsApi || '').replace(/\/+$/, '') : '/api';

// Cookie-less page counting (4.8) — GoatCounter, injected by build.js when configured
export function countPage() {
  try { window.goatcounter?.count?.({ path: location.pathname + location.search, title: document.title }); } catch { }
}
