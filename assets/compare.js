/**
 * product compare. Up to 4 picks, stored in localStorage (wrapped in
 * try/catch: private browsing can block it, and the feature then works for
 * the current page only). The table is built from /products/{handle}.js.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
const STORAGE_KEY = 'lapel-compare';
const MAX = 4;

class ProductCompare extends HTMLElement {
  connectedCallback() {
    this.bar = this.querySelector('[data-compare-bar]');
    this.status = this.querySelector('[data-compare-status]');
    this.dialog = this.querySelector('dialog');
    this.body = this.querySelector('[data-compare-body]');
    this.labels = (this.dataset.labels || '').split('|');
    this.picks = this.load();

    document.addEventListener('change', (event) => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || !input.matches('[data-compare-toggle]')) return;
      this.toggle(input.getAttribute('data-compare-toggle'), input);
    });

    this.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest('[data-compare-open]')) this.open();
      else if (target.closest('[data-compare-clear]')) this.save([]);
      else if (target.closest('[data-compare-close]') || target === this.dialog) this.dialog.close();
      else {
        const remove = target.closest('[data-compare-remove]');
        if (remove) {
          this.save(this.picks.filter((h) => h !== remove.getAttribute('data-compare-remove')));
          this.open();
        }
      }
    });

    // Cards rendered later (filters, recommendations) pick up their state.
    new MutationObserver(() => this.sync()).observe(document.body, { childList: true, subtree: true });
    this.sync();
  }

  load() {
    try {
      const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(value) ? value.slice(0, MAX) : [];
    } catch {
      return [];
    }
  }

  /** @param {string[]} picks */
  save(picks) {
    this.picks = picks;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(picks));
    } catch {
      // Storage unavailable: keep picks for this page only.
    }
    this.sync();
  }

  /**
   * @param {string | null} handle
   * @param {HTMLInputElement} input
   */
  toggle(handle, input) {
    if (!handle) return;
    if (input.checked) {
      if (this.picks.length >= MAX) {
        input.checked = false;
        this.status.textContent = this.dataset.maxLabel;
        return;
      }
      if (!this.picks.includes(handle)) this.save([...this.picks, handle]);
    } else {
      this.save(this.picks.filter((h) => h !== handle));
    }
  }

  sync() {
    document.querySelectorAll('[data-compare-toggle]').forEach((input) => {
      /** @type {HTMLInputElement} */ (input).checked = this.picks.includes(input.getAttribute('data-compare-toggle'));
    });
    this.bar.hidden = this.picks.length === 0;
    this.status.textContent = (this.dataset.openLabel || '').replace('[count]', String(this.picks.length));
  }

  /** @param {number} cents @param {string} currency */
  money(cents, currency) {
    try {
      return new Intl.NumberFormat(document.documentElement.lang || undefined, { style: 'currency', currency }).format(cents / 100);
    } catch {
      return (cents / 100).toFixed(2);
    }
  }

  async open() {
    if (!this.dialog.open) this.dialog.showModal();
    if (this.picks.length === 0) return;

    const root = this.dataset.root.endsWith('/') ? this.dataset.root : `${this.dataset.root}/`;
    const products = (
      await Promise.all(
        this.picks.map((handle) =>
          fetch(`${root}products/${encodeURIComponent(handle)}.js`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        )
      )
    ).filter(Boolean);

    const currency = (window.Shopify && window.Shopify.currency && window.Shopify.currency.active) || 'USD';
    const [labelProduct, labelPrice, labelVendor, labelType, labelAvailability, inStock, soldOut, view] = this.labels;
    const optionNames = [...new Set(products.flatMap((p) => p.options.map((o) => o.name)))];
    const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

    const cell = (fn) => products.map((p) => `<td>${fn(p)}</td>`).join('');
    const rows = [
      [labelPrice, (p) => {
        const compare = p.compare_at_price > p.price ? ` <s class="text-muted">${this.money(p.compare_at_price, currency)}</s>` : '';
        return `${this.money(p.price, currency)}${compare}`;
      }],
      [labelVendor, (p) => esc(p.vendor)],
      [labelType, (p) => esc(p.type)],
      ...optionNames.map((name) => [name, (p) => esc((p.options.find((o) => o.name === name) || { values: [] }).values.join(', '))]),
      [labelAvailability, (p) => (p.available ? inStock : soldOut)],
    ];

    const remove = (p) => (this.dataset.removeLabel || '').replace('[title]', p.title);
    this.body.innerHTML = `
      <div class="compare-table-wrapper" tabindex="0">
        <table class="compare-table">
          <caption class="visually-hidden">${esc(this.querySelector('#CompareTitle').textContent)}</caption>
          <thead>
            <tr>
              <th scope="col"><span class="visually-hidden">${esc(labelProduct)}</span></th>
              ${products.map((p) => `
                <th scope="col">
                  <a class="compare-table__product" href="${esc(p.url)}">
                    ${p.featured_image ? `<img src="${esc(`${p.featured_image}${p.featured_image.includes('?') ? '&' : '?'}width=300`)}" width="150" height="200" loading="lazy" alt="">` : ''}
                    <span>${esc(p.title)}</span>
                  </a>
                  <button type="button" class="button-link text-small" data-compare-remove="${esc(p.handle)}">${esc(remove(p))}</button>
                </th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.map(([label, fn]) => `<tr><th scope="row">${esc(label)}</th>${cell(fn)}</tr>`).join('')}
            <tr><th scope="row"><span class="visually-hidden">${esc(view)}</span></th>${cell((p) => `<a class="button button--small" href="${esc(p.url)}">${esc(view)}</a>`)}</tr>
          </tbody>
        </table>
      </div>`;
  }
}

if (!customElements.get('product-compare')) customElements.define('product-compare', ProductCompare);
})();
