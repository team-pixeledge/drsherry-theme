/**
 * cart: the cart drawer (mini cart), the cart page, the header cart
 * count, and the free shipping bar's currency conversion.
 *
 * Cart markup always comes from the server (Section Rendering API), so
 * prices, discounts and translations match Liquid exactly. This file only
 * sends changes and swaps in the fresh markup. The drawer and the cart page
 * share the same line-editing logic (CartItems).
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
const DRAWER_SECTION = 'cart-drawer';

function config() {
  return window.ThemeConfig || { routes: {}, strings: {} };
}

/**
 * Update every header cart count and the cart link's accessible name.
 * @param {number} count
 */
function updateCartCount(count) {
  document.querySelectorAll('[data-cart-count]').forEach((el) => {
    el.textContent = String(count);
    el.hidden = count === 0;
  });
  document.querySelectorAll('[data-cart-link]').forEach((link) => {
    const template = count === 1 ? link.dataset.labelOne : link.dataset.labelOther;
    if (template) link.setAttribute('aria-label', template.replace('[count]', String(count)));
  });
}

/**
 * The free shipping threshold is set in the store's default currency. When
 * the shopper uses another currency, convert it with Shopify's rate, format
 * it in the active currency, and reveal the bar.
 * @param {ParentNode} root
 */
function convertFreeShipping(root) {
  const currency = window.Shopify && window.Shopify.currency;
  root.querySelectorAll('[data-free-shipping][hidden]').forEach((el) => {
    if (!currency || !currency.rate) return;

    const threshold = Math.ceil(Number(el.dataset.threshold) * Number(currency.rate));
    const total = Number(el.dataset.total);
    const remaining = threshold - total;
    const message = el.querySelector('[data-free-shipping-message]');
    const bar = el.querySelector('[data-free-shipping-bar]');

    if (remaining > 0) {
      const amount = new Intl.NumberFormat(document.documentElement.lang || undefined, {
        style: 'currency',
        currency: currency.active,
      }).format(remaining / 100);
      message.innerHTML = el.dataset.template.replace('[amount]', amount);
    } else {
      message.textContent = el.dataset.reached;
    }

    bar.max = threshold;
    bar.value = Math.min(total, threshold);
    el.hidden = false;
  });
}

/**
 * Shared line editing: quantity stepper, quantity field, remove, order note,
 * gift wrapping.
 * Subclasses say which section to re-render (sectionId).
 */
class CartItems extends HTMLElement {
  connectedCallback() {
    this.status = this.querySelector('[data-cart-status]');
    this.controller = null;
    this.addEventListener('click', this.onClick.bind(this));
    this.addEventListener('change', this.onChange.bind(this));
    this.addEventListener('keydown', (event) => {
      const input = event.target instanceof Element && event.target.closest('[data-cart-discount-input]');
      if (!input || event.key !== 'Enter') return;
      event.preventDefault();
      this.applyDiscount(/** @type {HTMLInputElement} */ (input).value);
    });
    convertFreeShipping(this);
    this.removeOrphanGiftWrap();
  }

  /**
   * Gift wrap is never bought on its own: when the cart holds nothing else
   * (cart-gift-wrap.liquid outputs [data-gift-wrap-orphan] with its line
   * keys), remove it and re-render.
   */
  async removeOrphanGiftWrap() {
    const marker = this.querySelector('[data-gift-wrap-orphan]');
    if (!marker || this.removingWrap) return;
    const keys = (marker.getAttribute('data-keys') || '').split(',').filter(Boolean);
    if (!keys.length) return;
    this.removingWrap = true;
    try {
      const updates = Object.fromEntries(keys.map((key) => [key, 0]));
      const response = await fetch(`${config().routes.cartUpdate}.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ updates, sections: this.sectionsToRender(), sections_url: window.location.pathname }),
      });
      if (response.ok) this.render((await response.json()).sections);
    } catch {
      // Left in the cart; the next change or page view tries again.
    } finally {
      this.removingWrap = false;
    }
  }

  /** @returns {string} */
  get sectionId() {
    return DRAWER_SECTION;
  }

  get content() {
    return this.querySelector('[data-cart-content]');
  }

  /** @param {MouseEvent} event */
  onClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    if (target.closest('[data-cart-discount-apply]')) {
      event.preventDefault();
      const input = /** @type {HTMLInputElement | null} */ (this.querySelector('[data-cart-discount-input]'));
      this.applyDiscount(input ? input.value : '');
      return;
    }
    const remove = target.closest('[data-cart-discount-remove]');
    if (remove) {
      event.preventDefault();
      this.applyDiscount(null, remove.getAttribute('data-cart-discount-remove') || '');
      return;
    }

    const line = target.closest('[data-line]');
    if (!line) return;

    const step = target.closest('[data-quantity-change]');
    if (step) {
      event.preventDefault();
      if (step.getAttribute('aria-disabled') === 'true') return;
      const input = line.querySelector('[data-quantity-input]');
      const increment = Number(input.step) || 1;
      const next = Math.max(0, Number(input.value) + Number(step.dataset.quantityChange) * increment);
      this.changeLine(line, next, `[data-quantity-change="${step.dataset.quantityChange}"]`);
      return;
    }

    if (target.closest('[data-remove]')) {
      event.preventDefault();
      this.changeLine(line, 0);
    }
  }

  /**
   * Add a discount code (code) or remove one (removeCode), keeping the
   * others: /cart/update.js takes the full comma-separated list.
   * @param {string | null} code
   * @param {string} [removeCode]
   */
  async applyDiscount(code, removeCode) {
    const value = (code || '').trim();
    if (code !== null && !value) return;
    const strings = config().strings;
    this.content.setAttribute('aria-busy', 'true');
    try {
      const current = await fetch(`${(window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/'}cart.js`).then((r) => r.json());
      // Codes that didn't apply are dropped, so they don't linger in the cart.
      let codes = (current.discount_codes || []).filter((d) => d.applicable).map((d) => d.code);
      if (removeCode) codes = codes.filter((c) => c.toLowerCase() !== removeCode.toLowerCase());
      if (value && !codes.some((c) => c.toLowerCase() === value.toLowerCase())) codes.push(value);
      const response = await fetch(`${config().routes.cartUpdate}.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ discount: codes.join(','), sections: this.sectionsToRender(), sections_url: window.location.pathname }),
      });
      const data = await response.json();
      if (!response.ok) {
        this.announce(data.description || data.message || strings.cartError);
        return;
      }
      this.render(data.sections);
      // The re-rendered row starts closed when no code is left: keep it open.
      const details = /** @type {HTMLDetailsElement | null} */ (this.querySelector('[data-cart-discount]'));
      if (details) details.open = true;
      const applied = (data.discount_codes || []).find((d) => d.code.toLowerCase() === value.toLowerCase());
      const error = this.querySelector('[data-cart-discount-error]');
      if (value && (!applied || !applied.applicable)) {
        if (error) error.hidden = false;
        const input = /** @type {HTMLInputElement | null} */ (this.querySelector('[data-cart-discount-input]'));
        if (input) {
          input.value = value;
          input.focus();
        }
      } else {
        this.announce(strings.cartUpdated);
        this.querySelector('[data-cart-discount-input]')?.focus();
      }
    } catch {
      this.announce(strings.cartError);
    } finally {
      this.content?.removeAttribute('aria-busy');
    }
  }

  /** @param {Event} event */
  onChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;

    if (target.matches('[data-quantity-input]')) {
      const line = target.closest('[data-line]');
      this.changeLine(line, Math.max(0, Number(/** @type {HTMLInputElement} */ (target).value) || 0), '[data-quantity-input]');
      return;
    }

    if (target.matches('[data-gift-wrap-toggle]')) {
      this.toggleGiftWrap(/** @type {HTMLInputElement} */ (target));
      return;
    }

    if (target.matches('[data-cart-note]')) {
      fetch(`${config().routes.cartUpdate}.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ note: /** @type {HTMLTextAreaElement} */ (target).value }),
      });
    }
  }

  /** Sections to request with every change. */
  sectionsToRender() {
    return [this.sectionId];
  }

  /**
   * @param {Element} line
   * @param {number} quantity
   * @param {string} [focusSelector] control to refocus after the re-render
   */
  async changeLine(line, quantity, focusSelector) {
    const lineNumber = Number(line.getAttribute('data-line'));
    const strings = config().strings;

    if (this.controller) this.controller.abort();
    this.controller = new AbortController();
    this.content.setAttribute('aria-busy', 'true');

    try {
      const response = await fetch(`${config().routes.cartChange}.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          line: lineNumber,
          quantity,
          sections: this.sectionsToRender(),
          sections_url: window.location.pathname,
        }),
        signal: this.controller.signal,
      });
      const data = await response.json();

      if (!response.ok) {
        this.announce(data.description || data.message || strings.cartError);
        this.content.removeAttribute('aria-busy');
        return;
      }

      this.render(data.sections);
      this.announce(strings.cartUpdated);

      // Keep keyboard users where they were: same control on the same line,
      // or the first focusable control if that line is gone.
      const sameLine = this.querySelector(`[data-line="${lineNumber}"]`);
      const focusTarget =
        (quantity > 0 && focusSelector && sameLine && sameLine.querySelector(focusSelector)) || this.fallbackFocus();
      if (focusTarget instanceof HTMLElement) focusTarget.focus();
    } catch (error) {
      if (error.name === 'AbortError') return;
      this.announce(strings.cartError);
      this.content.removeAttribute('aria-busy');
    }
  }

  /**
   * Add one gift wrap, or remove its line, then re-render.
   * @param {HTMLInputElement} input
   */
  async toggleGiftWrap(input) {
    const wrap = input.closest('[data-gift-wrap]');
    const strings = config().strings;
    const url = input.checked ? `${config().routes.cartAdd}.js` : `${config().routes.cartChange}.js`;
    const change = input.checked
      ? { items: [{ id: Number(wrap.dataset.variantId), quantity: 1, properties: { _gift_wrap: '1' } }] }
      : { line: Number(wrap.dataset.wrapLine), quantity: 0 };

    this.content.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...change, sections: this.sectionsToRender(), sections_url: window.location.pathname }),
      });
      const data = await response.json();
      if (!response.ok) {
        input.checked = !input.checked;
        this.announce(data.description || data.message || strings.cartError);
        return;
      }
      this.render(data.sections);
      // cart/add.js returns no cart count; the re-rendered section carries it.
      this.announce(strings.cartUpdated);
      const next = this.querySelector('[data-gift-wrap-toggle]');
      if (next instanceof HTMLElement) next.focus();
    } catch {
      input.checked = !input.checked;
      this.announce(strings.cartError);
    } finally {
      this.content?.removeAttribute('aria-busy');
    }
  }

  fallbackFocus() {
    return this.querySelector('[data-cart-content] a, [data-cart-content] button');
  }

  /** @param {Record<string, string>} sections */
  render(sections) {
    const html = sections && sections[this.sectionId];
    if (!html) return;

    const next = new DOMParser().parseFromString(html, 'text/html').querySelector('[data-cart-content]');
    if (!next) return;

    this.content.replaceWith(next);
    convertFreeShipping(this);
    updateCartCount(Number(next.getAttribute('data-item-count')) || 0);
    this.removeOrphanGiftWrap();
  }

  /** @param {string} message */
  announce(message) {
    if (!this.status || !message) return;
    this.status.textContent = '';
    // A fresh text node makes screen readers announce repeats too.
    window.requestAnimationFrame(() => {
      this.status.textContent = message;
    });
  }
}

class CartDrawer extends CartItems {
  connectedCallback() {
    super.connectedCallback();
    this.dialog = this.querySelector('dialog');
    this.onDocumentClick = this.onDocumentClick.bind(this);
    document.addEventListener('click', this.onDocumentClick);
    this.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      // A click on the backdrop lands on the <dialog> itself.
      if (target === this.dialog || (target && target.closest('[data-cart-drawer-close]'))) this.close();
    });
    document.addEventListener('cart:updated', (event) => {
      if (event.detail && event.detail.sections) this.render(event.detail.sections);
    });
    this.addEventListener('submit', (event) => {
      const form = event.target;
      if (form instanceof HTMLFormElement && form.matches('[data-cart-recs-form]')) {
        event.preventDefault();
        this.addRecommendation(form);
      }
    });
  }

  /**
   * Add a suggested product ("You may also like") and re-render.
   * @param {HTMLFormElement} form
   */
  async addRecommendation(form) {
    const button = form.querySelector('button');
    if (!button || button.getAttribute('aria-busy') === 'true') return;
    const strings = config().strings;
    const body = new FormData(form);
    body.append('sections', this.sectionsToRender().join(','));
    body.append('sections_url', window.location.pathname);
    button.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(`${config().routes.cartAdd}.js`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body,
      });
      const data = await response.json();
      if (!response.ok) {
        this.announce(data.description || data.message || strings.cartError);
        return;
      }
      this.render(data.sections);
      this.announce(strings.cartUpdated);
      const focusTarget = this.fallbackFocus();
      if (focusTarget instanceof HTMLElement) focusTarget.focus();
    } catch {
      this.announce(strings.cartError);
    } finally {
      button.removeAttribute('aria-busy');
    }
  }

  disconnectedCallback() {
    document.removeEventListener('click', this.onDocumentClick);
  }

  fallbackFocus() {
    return this.querySelector('[data-cart-drawer-close]');
  }

  open() {
    if (!this.dialog.open) this.dialog.showModal();
  }

  close() {
    this.dialog.close();
  }

  /** @param {MouseEvent} event */
  onDocumentClick(event) {
    const opener = event.target instanceof Element && event.target.closest('[data-cart-drawer-open]');
    if (!opener) return;
    event.preventDefault();
    this.open();
  }
}

/**
 * "You may also like" in the drawer (sections/cart-recommendations.liquid).
 * The drawer's markup is replaced on every cart change, so each new copy of
 * this element reuses earlier answers (one request per product) and shows
 * the last list while a new one loads, so the row doesn't flash.
 */
const recsCache = new Map();
/** @type {string[]} */
let lastRecs = [];

class CartRecommendations extends HTMLElement {
  connectedCallback() {
    this.list = this.querySelector('[data-cart-recs-slot]');
    const exclude = new Set((this.dataset.exclude || '').split(',').filter(Boolean));
    const limit = Number(this.dataset.limit) || 4;
    if (lastRecs.length) this.show(lastRecs, exclude, limit);
    this.load(exclude, limit);
  }

  /** @param {string} url */
  fetchList(url) {
    if (!recsCache.has(url)) {
      recsCache.set(
        url,
        fetch(url)
          .then((response) => (response.ok ? response.text() : ''))
          .then((html) => {
            const list = new DOMParser().parseFromString(html, 'text/html').querySelector('[data-cart-recs-list]');
            return list ? [...list.children].map((li) => li.outerHTML) : [];
          })
          .catch(() => {
            recsCache.delete(url);
            return [];
          }),
      );
    }
    return recsCache.get(url);
  }

  /**
   * Complementary products first ("Worn with" in Search & Discovery), then
   * related ones to fill the row.
   * @param {Set<string>} exclude
   * @param {number} limit
   */
  async load(exclude, limit) {
    const base = this.dataset.url;
    if (!base) return;
    const items = [...(await this.fetchList(`${base}&intent=complementary`))];
    if (this.count(items, exclude) < limit) items.push(...(await this.fetchList(base)));
    if (!this.isConnected) return;
    if (this.pick(items, exclude, limit)) lastRecs = items;
    this.show(items, exclude, limit);
  }

  /** @param {string[]} items @param {Set<string>} exclude */
  count(items, exclude) {
    return items.filter((html) => !exclude.has(this.idOf(html))).length;
  }

  /** @param {string} html */
  idOf(html) {
    const match = html.match(/data-product-id="(\d+)"/);
    return match ? match[1] : '';
  }

  /** @param {string[]} items @param {Set<string>} exclude @param {number} limit */
  pick(items, exclude, limit) {
    const seen = new Set(exclude);
    const kept = [];
    for (const html of items) {
      const id = this.idOf(html);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      kept.push(html);
      if (kept.length >= limit) break;
    }
    return kept.join('');
  }

  /** @param {string[]} items @param {Set<string>} exclude @param {number} limit */
  show(items, exclude, limit) {
    const kept = this.pick(items, exclude, limit);
    if (!kept || !this.list) {
      this.hidden = true;
      return;
    }
    // A slider (<scroll-row>, assets/scroll-row.js): one card in view,
    // previous / next arrows, swipe still works.
    const arrows = this.querySelector('template[data-cart-recs-arrows]')?.innerHTML || '';
    this.list.innerHTML = `<scroll-row class="scroll-row cart-recs__scroller"><ul class="cart-recs__list" role="list" data-scroll-row-list tabindex="0" aria-labelledby="CartRecsHeading">${kept}</ul>${arrows}</scroll-row>`;
    this.hidden = false;
  }
}

class CartPage extends CartItems {
  get sectionId() {
    return this.dataset.sectionId;
  }
}

if (!customElements.get('cart-drawer')) customElements.define('cart-drawer', CartDrawer);
if (!customElements.get('cart-page')) customElements.define('cart-page', CartPage);
if (!customElements.get('cart-recommendations')) customElements.define('cart-recommendations', CartRecommendations);

// The cart page renders the bar without the drawer.
convertFreeShipping(document);
})();
