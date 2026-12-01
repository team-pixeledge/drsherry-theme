/**
 * filters and sorting (collection and search). Any change refreshes
 * the toolbar, filters and results in place through the Section Rendering
 * API, updates the URL (shareable, back button works) and announces the new
 * product count. Without JavaScript the form submits normally.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class FacetFilters extends HTMLElement {
  connectedCallback() {
    this.sectionId = this.dataset.sectionId;
    this.status = this.querySelector('[data-facets-status]');
    this.controller = null;
    this.timer = 0;

    this.addEventListener('change', this.onChange.bind(this));
    this.addEventListener('input', this.onInput.bind(this));
    this.addEventListener('submit', this.onSubmit.bind(this));
    this.addEventListener('click', this.onClick.bind(this));
    // Whether the last interaction was a pointer: the control refocused after
    // a refresh then shows no focus ring until a key is pressed.
    this.pointer = false;
    this.addEventListener('pointerdown', () => (this.pointer = true));
    this.addEventListener('keydown', (event) => {
      this.pointer = false;
      if (event.target instanceof HTMLElement) event.target.removeAttribute('data-quiet-focus');
    });
    window.addEventListener('popstate', () => this.render(window.location.href, false));

    this.autoLoads = 0;
    this.observeLoadMore();
    this.syncViewButtons();

    // Horizontal filter bar: a click outside, or Escape, closes the open dropdown.
    document.addEventListener('click', (event) => {
      this.querySelectorAll('details[data-facets-dropdown][open]').forEach((details) => {
        if (event.target instanceof Node && !details.contains(event.target)) details.removeAttribute('open');
      });
    });
    this.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      const open = event.target instanceof Element && event.target.closest('details[data-facets-dropdown][open]');
      if (!open) return;
      open.removeAttribute('open');
      open.querySelector('summary')?.focus();
    });
  }

  /**
   * Layout switch (grid / large / list): the choice lives on <html> as
   * data-collection-view (set before the grid paints by the section's
   * inline script) and in localStorage, so it survives filtering and visits.
   */
  setView(view) {
    document.documentElement.setAttribute('data-collection-view', view);
    try {
      localStorage.setItem('drs:collection-view', view);
    } catch {
      // Storage blocked: the choice lasts for this page only.
    }
    this.syncViewButtons();
  }

  syncViewButtons() {
    const current = document.documentElement.getAttribute('data-collection-view');
    if (!current) return;
    this.querySelectorAll('[data-collection-view]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.getAttribute('data-collection-view') === current));
    });
  }

  /** Infinite scroll: load the next page when the shopper nears the end. */
  observeLoadMore() {
    if (this.observer) this.observer.disconnect();
    const block = this.querySelector('[data-load-more][data-mode="infinite"]');
    if (!block || !('IntersectionObserver' in window)) return;
    // After 3 automatic loads, the button takes over so the footer stays reachable.
    if (this.autoLoads >= 3) return;
    this.observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        const link = block.querySelector('[data-load-more-link]');
        if (!link) return;
        this.observer.disconnect();
        this.autoLoads += 1;
        this.loadMore(link, false);
      },
      { rootMargin: '600px 0px' }
    );
    this.observer.observe(block);
  }

  /**
   * Append the next page's products to the grid.
   * @param {HTMLAnchorElement} link
   * @param {boolean} moveFocus focus the first new product (after a click)
   */
  async loadMore(link, moveFocus) {
    if (link.getAttribute('aria-busy') === 'true') return;
    link.setAttribute('aria-busy', 'true');
    const url = new URL(link.href);
    url.searchParams.set('section_id', this.sectionId);
    try {
      const response = await fetch(url.toString());
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      // Products, and on search also pages and articles. A product already
      // in the grid is skipped: with "sold-out products last", a plain first
      // page is followed by the in-stock part from its start, which repeats
      // the in-stock products that page already showed.
      const items = [];
      for (const selector of ['.product-grid', '.search__list']) {
        const list = this.querySelector(selector);
        // Compared without the query: a filtered card links to the variant
        // that matched (?variant=…), the same product unfiltered doesn't.
        const productPath = (card) => card?.getAttribute('data-product-url')?.split('?')[0];
        const seen = new Set([...(list?.querySelectorAll('[data-product-url]') || [])].map(productPath));
        const incoming = [...doc.querySelectorAll(`${selector} > li`)].filter((item) => {
          const url = productPath(item.querySelector('[data-product-url]'));
          return !url || !seen.has(url);
        });
        if (list) list.append(...incoming);
        items.push(...incoming);
      }
      const next = doc.querySelector('[data-load-more]');
      const current = this.querySelector('[data-load-more]');
      if (current && next) current.replaceWith(next);
      else if (current) current.remove();

      // The server counts the page it rendered; after skipped repeats the
      // grid can hold a different number, so show what's really there.
      const progress = this.querySelector('[data-load-more-progress]');
      const grid = this.querySelector('.product-grid');
      if (progress && grid) {
        const actual = grid.querySelectorAll('[data-product-url]').length;
        const counted = progress.getAttribute('data-shown');
        if (counted && Number(counted) !== actual) {
          progress.textContent = progress.textContent.replace(counted, String(actual));
          progress.setAttribute('data-shown', String(actual));
          this.querySelector('.load-more__bar')?.setAttribute('value', String(actual));
        }
      }
      if (this.status && progress) this.status.textContent = progress.textContent.trim();
      // Every product on that page was already shown: fetch the next one.
      const following = this.querySelector('a[data-load-more-link]');
      if (!items.length && following) {
        link.removeAttribute('aria-busy');
        await this.loadMore(/** @type {HTMLAnchorElement} */ (following), moveFocus);
        return;
      }
      if (moveFocus && items[0]) items[0].querySelector('a')?.focus();
      this.observeLoadMore();
    } catch {
      window.location.href = link.href;
    }
  }

  get form() {
    return this.querySelector('[data-facets-form]');
  }

  /** Build the URL for the current form state. */
  formUrl() {
    const form = this.form;
    const data = new FormData(form);
    const params = new URLSearchParams();
    for (const [key, value] of data.entries()) {
      if (value !== '') params.append(key, String(value));
    }
    const url = new URL(form.action, window.location.origin);
    url.search = params.toString();
    return url.toString();
  }

  /** @param {Event} event */
  onChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement) || target.matches('[data-facets-price]')) return;
    if (target.closest('[data-facets-form]') || target.matches('[data-facets-sort]')) {
      this.render(this.formUrl());
    }
  }

  /**
   * Price slider: moving a handle writes its value into the matching From /
   * To field (which is what the form submits) and keeps the handles from
   * crossing; typing in a field moves its handle.
   * @param {HTMLInputElement} input
   */
  syncPrice(input) {
    const fieldset = input.closest('fieldset');
    if (!fieldset) return;
    const ranges = {
      min: /** @type {HTMLInputElement | null} */ (fieldset.querySelector('[data-price-range="min"]')),
      max: /** @type {HTMLInputElement | null} */ (fieldset.querySelector('[data-price-range="max"]')),
    };
    const fields = {
      min: /** @type {HTMLInputElement | null} */ (fieldset.querySelector('[data-price-field="min"]')),
      max: /** @type {HTMLInputElement | null} */ (fieldset.querySelector('[data-price-field="max"]')),
    };
    if (!ranges.min || !ranges.max || !fields.min || !fields.max) return;
    const side = input.getAttribute('data-price-range');
    if (side) {
      const low = Math.min(Number(ranges.min.value), Number(ranges.max.value));
      const high = Math.max(Number(ranges.min.value), Number(ranges.max.value));
      if (side === 'min') ranges.min.value = String(Math.min(Number(ranges.min.value), high));
      else ranges.max.value = String(Math.max(Number(ranges.max.value), low));
      fields.min.value = Number(ranges.min.value) > 0 ? ranges.min.value : '';
      fields.max.value = Number(ranges.max.value) < Number(ranges.max.max) ? ranges.max.value : '';
    } else {
      const which = input.getAttribute('data-price-field');
      const range = which === 'min' ? ranges.min : ranges.max;
      range.value = input.value || (which === 'min' ? '0' : range.max);
    }
  }

  /** Price fields: wait until typing pauses. @param {Event} event */
  onInput(event) {
    if (event.target instanceof HTMLInputElement && event.target.matches('[data-price-range], [data-price-field]')) this.syncPrice(event.target);
    // Slider handles filter once on release (the change event), not while dragging.
    if (!(event.target instanceof HTMLElement) || !event.target.matches('[data-facets-price]')) return;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.render(this.formUrl()), 700);
  }

  /** @param {SubmitEvent} event */
  onSubmit(event) {
    if (event.target !== this.form) return;
    event.preventDefault();
    this.render(this.formUrl());
    const panel = this.querySelector('[data-facets-panel]');
    if (panel && panel.matches(':popover-open')) panel.hidePopover();
  }

  /** Chips, "clear all", pagination and load more links. @param {MouseEvent} event */
  onClick(event) {
    const viewButton = event.target instanceof Element && event.target.closest('button[data-collection-view]');
    if (viewButton) {
      this.setView(viewButton.getAttribute('data-collection-view'));
      return;
    }
    const more = event.target instanceof Element && event.target.closest('a[data-load-more-link]');
    if (more) {
      event.preventDefault();
      this.autoLoads = 0;
      this.loadMore(/** @type {HTMLAnchorElement} */ (more), true);
      return;
    }
    const link = event.target instanceof Element && event.target.closest('a[data-facets-link]');
    if (!link) return;
    event.preventDefault();
    const isPagination = Boolean(link.closest('.pagination'));
    this.render(link.href).then(() => {
      if (isPagination) this.scrollIntoView({ block: 'start' });
    });
  }

  /**
   * @param {string} url
   * @param {boolean} [push] add a history entry
   */
  async render(url, push = true) {
    if (this.controller) this.controller.abort();
    this.controller = new AbortController();

    const results = this.querySelector('[data-facets-results]');
    if (results) results.setAttribute('aria-busy', 'true');

    const requestUrl = new URL(url);
    requestUrl.searchParams.set('section_id', this.sectionId);

    try {
      const response = await fetch(requestUrl.toString(), { signal: this.controller.signal });
      const html = await response.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');

      // Remember which control had focus so keyboard users stay in place.
      const active = document.activeElement;
      const activeId = active && this.contains(active) ? active.id : '';
      const openGroups = [...this.querySelectorAll('.facets__group')].map((group) => group.open);

      for (const selector of ['[data-facets-toolbar]', '[data-facets-body]', '[data-facets-results]']) {
        const next = doc.querySelector(selector);
        const current = this.querySelector(selector);
        if (next && current) current.replaceWith(next);
      }

      // Keep the open/closed state of filter groups the shopper chose.
      this.querySelectorAll('.facets__group').forEach((group, i) => {
        if (openGroups[i] !== undefined) group.open = openGroups[i];
      });

      if (activeId) {
        const again = document.getElementById(activeId);
        if (again) {
          if (this.pointer) {
            again.setAttribute('data-quiet-focus', '');
            again.addEventListener('blur', () => again.removeAttribute('data-quiet-focus'), { once: true });
          }
          again.focus();
        }
      }

      this.autoLoads = 0;
      this.observeLoadMore();
      this.syncViewButtons();

      const count = this.querySelector('[data-facets-count]');
      if (this.status && count) this.status.textContent = count.textContent.trim();

      const clean = new URL(url);
      clean.searchParams.delete('section_id');
      if (push) window.history.pushState({}, '', clean.toString());
    } catch (error) {
      if (error.name !== 'AbortError') window.location.href = url;
    } finally {
      const fresh = this.querySelector('[data-facets-results]');
      if (fresh) fresh.removeAttribute('aria-busy');
    }
  }
}

if (!customElements.get('facet-filters')) customElements.define('facet-filters', FacetFilters);
})();
