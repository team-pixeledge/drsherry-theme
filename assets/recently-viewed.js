/**
 * Recently viewed products. The product page saves its handle in
 * localStorage (newest first, at most 12). This section reads them, skips
 * the product on screen, and once it's near the viewport fetches each card
 * through the Section Rendering API (recently-viewed-card), in parallel.
 * With "Hide sold-out products" it fetches up to 4 more and drops the
 * sold-out cards (data-available="false").
 * Stays hidden when there's nothing to show or storage is unavailable.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
const RECENT_KEY = 'drs:recently-viewed';

class RecentlyViewed extends HTMLElement {
  connectedCallback() {
    let handles = [];
    try {
      handles = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    } catch {
      return;
    }
    this.limit = Number(this.dataset.limit) || 4;
    this.hideSoldOut = this.dataset.hideSoldOut === 'true';
    // Hiding sold-out products: fetch a few more so the row can still fill.
    const fetchCount = this.hideSoldOut ? this.limit + 4 : this.limit;
    this.handles = handles.filter((h) => typeof h === 'string' && h !== this.dataset.current).slice(0, fetchCount);
    if (!this.handles.length) return;

    this.observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        this.observer.disconnect();
        this.load();
      },
      // Near the viewport, or anywhere above it: a jump to the page bottom
      // (End key, a fast flick, a footer link) carries the section from below
      // the viewport to above it in one frame, and a plain margin never sees it
      // intersect. The huge top margin counts "already scrolled past" as seen.
      { rootMargin: '100000px 0px 400px 0px' }
    );
    // A hidden element never intersects: observe the parent section instead.
    this.observer.observe(this.parentElement || this);
  }

  disconnectedCallback() {
    this.observer?.disconnect();
  }

  async load() {
    const root = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/';
    const cards = await Promise.all(
      this.handles.map((handle) =>
        fetch(`${root}products/${encodeURIComponent(handle)}?section_id=recently-viewed-card`)
          .then((response) => (response.ok ? response.text() : ''))
          .then((html) => new DOMParser().parseFromString(html, 'text/html').querySelector('[data-recent-card]'))
          .catch(() => null)
      )
    );
    const found = cards
      .filter(Boolean)
      .filter((card) => !this.hideSoldOut || !card.querySelector('[data-available="false"]'))
      .slice(0, this.limit);
    if (!found.length) return;
    this.querySelector('[data-recent-list]').replaceChildren(...found);
    this.hidden = false;
  }
}

if (!customElements.get('recently-viewed')) customElements.define('recently-viewed', RecentlyViewed);
})();
