/**
 * search overlay: opens from any [data-search-open] link, focuses the
 * input, and shows predictive results (rendered by sections/
 * predictive-search.liquid) as the shopper types. Stale requests are
 * cancelled; the result count is announced.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
const SEARCH_SECTION = 'predictive-search';

/**
 * Add a stylesheet once and resolve when it has loaded (or failed), so the
 * overlay never opens unstyled. Reuses a <link> already on the page.
 * @param {string} href
 * @returns {Promise<void>}
 */
function loadStyle(href) {
  let link = /** @type {HTMLLinkElement | null} */ (document.querySelector(`link[href="${href}"]`));
  if (link && (link.sheet || link.dataset.loaded)) return Promise.resolve();
  if (!link) {
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.append(link);
  }
  const target = link;
  return new Promise((resolve) => {
    const done = () => {
      target.dataset.loaded = 'true';
      resolve();
    };
    target.addEventListener('load', done, { once: true });
    target.addEventListener('error', done, { once: true });
  });
}

class SearchOverlay extends HTMLElement {
  connectedCallback() {
    this.dialog = this.querySelector('dialog');
    this.input = this.querySelector('[data-search-input]');
    this.target = this.querySelector('[data-search-target]');
    this.idle = this.querySelector('[data-search-idle]');
    this.status = this.querySelector('[data-search-status]');
    this.controller = null;
    this.timer = 0;
    this.cache = new Map();

    document.addEventListener('click', (event) => {
      const opener = event.target instanceof Element && event.target.closest('[data-search-open]');
      if (!opener) return;
      event.preventDefault();
      this.open();
    });

    // The overlay's styles (and the product card script for its popular
    // products) load on intent, not with the page.
    const warm = (event) => {
      if (event.target instanceof Element && event.target.closest('[data-search-open]')) this.prepare();
    };
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('focusin', warm);

    this.addEventListener('click', (event) => {
      const target = event.target;
      if (target === this.dialog || (target instanceof Element && target.closest('[data-search-close]'))) this.close();
    });

    // In a search field, browsers spend the first Escape on clearing the text,
    // so the dialog wouldn't close. Close it on the first press instead.
    this.input.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      this.close();
    });

    this.input.addEventListener('input', () => {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.search(this.input.value.trim()), 220);
    });
  }

  /** Load the overlay's styles (waited for) and the card script, once. */
  prepare() {
    if (!this.ready) {
      if (this.dataset.cardScript) import(this.dataset.cardScript).catch(() => {});
      const styles = (this.dataset.styles || '').split(' ').filter(Boolean);
      this.ready = Promise.all(styles.map(loadStyle)).then(() => {
        this.loaded = true;
      });
    }
    return this.ready;
  }

  open() {
    const ready = this.prepare();
    // Open and focus inside the click itself (iOS only shows the keyboard
    // then), but keep the overlay invisible until its styles have loaded:
    // only the very first open, and usually warmed on hover already.
    if (!this.loaded) {
      this.dialog.style.opacity = '0';
      ready.then(() => this.dialog.style.removeProperty('opacity'));
    }
    if (!this.dialog.open) this.dialog.showModal();
    this.input.focus();
    this.input.select();
  }

  close() {
    this.dialog.close();
  }

  /** @param {string} terms */
  async search(terms) {
    if (this.controller) this.controller.abort();

    if (!terms) {
      this.showIdle(true);
      this.target.querySelector('[data-search-results]')?.remove();
      return;
    }

    if (this.cache.has(terms)) return this.render(this.cache.get(terms));

    this.controller = new AbortController();
    const url = new URL(`${window.Shopify?.routes?.root || '/'}search/suggest`, window.location.origin);
    url.searchParams.set('q', terms);
    url.searchParams.set('section_id', SEARCH_SECTION);
    // Header > Search settings (snippets/search-overlay.liquid).
    url.searchParams.set('resources[type]', this.dataset.types || 'product,collection,page,article,query');
    url.searchParams.set('resources[limit]', this.dataset.limit || '8');
    url.searchParams.set('resources[limit_scope]', 'each');

    try {
      const response = await fetch(url.toString(), { signal: this.controller.signal });
      const html = await response.text();
      this.cache.set(terms, html);
      this.render(html);
    } catch (error) {
      if (error.name !== 'AbortError') this.showIdle(true);
    }
  }

  /** @param {string} html */
  render(html) {
    const next = new DOMParser().parseFromString(html, 'text/html').querySelector('[data-search-results]');
    if (!next) return;
    this.showIdle(false);
    const current = this.target.querySelector('[data-search-results]');
    if (current) current.replaceWith(next);
    else this.target.append(next);
    this.announce(next.getAttribute('data-count'));
  }

  /** @param {boolean} show */
  showIdle(show) {
    if (this.idle) this.idle.hidden = !show;
  }

  /** @param {string | null} count */
  announce(count) {
    if (!this.status) return;
    const n = Number(count) || 0;
    const template = n === 1 ? this.dataset.resultOne : this.dataset.resultOther;
    this.status.textContent = template ? template.replace('[count]', String(n)) : String(n);
  }
}

if (!customElements.get('search-overlay')) customElements.define('search-overlay', SearchOverlay);
})();
