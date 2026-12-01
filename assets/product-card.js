/**
 * product cards: quick add toggle, color swatches (switch image and
 * size group), quick add without a page load, and the quick add drawer for
 * products with more options. One delegated listener per event for every
 * card on the page, including cards added later (filters, recommendations).
 */

(() => {
  const lapel = () => window.ThemeConfig || { routes: {}, strings: {} };

  // Toggle the size panel (touch and keyboard).
  document.addEventListener('click', (event) => {
    const toggle = event.target instanceof Element && event.target.closest('[data-quick-add-toggle]');
    if (!toggle) return;
    const wrapper = toggle.closest('.quick-add');
    const open = !wrapper.classList.contains('is-open');
    wrapper.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) wrapper.querySelector('.quick-add__sizes:not([hidden]) button:not(:disabled)')?.focus();
  });

  // Escape closes an open size panel.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const wrapper = event.target instanceof Element && event.target.closest('.quick-add.is-open');
    if (!wrapper) return;
    wrapper.classList.remove('is-open');
    const toggle = wrapper.querySelector('[data-quick-add-toggle]');
    toggle?.setAttribute('aria-expanded', 'false');
    toggle?.focus();
  });

  // Color swatches: show that color's image and sizes. On click (tap,
  // keyboard), and also on mouse hover when the card has data-swatch-hover
  // (Theme settings > Product cards > Swatch changes the image on: Hover).
  /** @param {Element} swatch */
  function selectSwatch(swatch) {
    const card = swatch.closest('[data-product-card]');
    if (!card || swatch.getAttribute('aria-pressed') === 'true') return;

    card.querySelectorAll('[data-swatch-index]').forEach((el) => el.setAttribute('aria-pressed', String(el === swatch)));

    const srcset = swatch.getAttribute('data-srcset');
    const image = card.querySelector('[data-card-image]');
    if (srcset && image) {
      // The hover image is the product's second photo, usually another
      // colour: once a colour is chosen, hovering keeps showing that colour.
      card.classList.add('product-card--color-chosen');
      // The product video would cover the color's image.
      card.querySelector('autoplay-video')?.stop?.();
      image.srcset = srcset;
      image.removeAttribute('src');
      image.src = srcset.split(' ')[0];
    }

    const index = swatch.getAttribute('data-swatch-index');
    card.querySelectorAll('[data-size-group]').forEach((group) => {
      group.hidden = group.getAttribute('data-size-group') !== index;
    });
  }

  document.addEventListener('click', (event) => {
    const swatch = event.target instanceof Element && event.target.closest('[data-swatch-index]');
    if (swatch) selectSwatch(swatch);
  });

  document.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'mouse') return;
    const swatch = event.target instanceof Element && event.target.closest('[data-swatch-index]');
    if (swatch && swatch.closest('[data-swatch-hover]')) selectSwatch(swatch);
  });

  // Quick add: add the clicked size (or the single variant) without a page load.
  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches('[data-quick-add-form]')) return;
    if (lapel().cartType !== 'drawer' || !document.querySelector('cart-drawer')) return;

    event.preventDefault();
    const button = /** @type {HTMLButtonElement | null} */ (event.submitter);
    if (!button || button.getAttribute('aria-busy') === 'true') return;

    const body = new FormData(form);
    body.set('id', button.value);
    body.append('sections', 'cart-drawer');
    body.append('sections_url', window.location.pathname);
    button.setAttribute('aria-busy', 'true');

    try {
      const response = await fetch(`${lapel().routes.cartAdd}.js`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body,
      });
      const data = await response.json();
      if (!response.ok) {
        window.alert(data.description || data.message || lapel().strings.cartError);
        return;
      }
      document.dispatchEvent(new CustomEvent('cart:updated', { detail: { sections: data.sections } }));
      /** @type {any} */ (document.querySelector('cart-drawer'))?.open();
      form.closest('.quick-add')?.classList.remove('is-open');
    } catch {
      form.submit();
    } finally {
      button.removeAttribute('aria-busy');
    }
  });

  // Start loading the drawer's styles and scripts when the shopper points at
  // or focuses a quick view button, so the first open doesn't wait.
  const warmDrawer = (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('[data-quick-add-open]')) return;
    /** @type {any} */ (document.querySelector('quick-add-drawer'))?.prepare();
  };
  document.addEventListener('pointerover', warmDrawer, { passive: true });
  document.addEventListener('focusin', warmDrawer);

  // "Choose options": open the quick add drawer with this product.
  document.addEventListener('click', (event) => {
    const opener = event.target instanceof Element && event.target.closest('[data-quick-add-open]');
    if (!opener) return;
    const drawer = /** @type {any} */ (document.querySelector('quick-add-drawer'));
    if (!drawer) return;
    event.preventDefault();
    drawer.open(opener.getAttribute('data-quick-add-open'), opener);
  });
})();

class QuickAddDrawer extends HTMLElement {
  connectedCallback() {
    this.dialog = this.querySelector('dialog');
    this.content = this.querySelector('[data-quick-add-content]');
    this.addEventListener('click', (event) => {
      if (event.target === this.dialog || (event.target instanceof Element && event.target.closest('[data-quick-add-close]'))) {
        this.dialog.close();
      }
    });
    // After adding to cart from the drawer, close it so the cart drawer shows.
    document.addEventListener('cart:updated', () => {
      if (this.dialog.open) this.dialog.close();
    });
  }

  /**
   * Load a stylesheet once and wait for it, so the drawer never opens
   * unstyled. Shared with the search overlay through the same <link>.
   * @param {string} href
   * @returns {Promise<void>}
   */
  static ensureStyle(href) {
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

  /** Load a script once (the drawer reuses the product page's scripts). */
  static ensureScript(src) {
    if (!src || document.querySelector(`script[src="${src}"]`)) return;
    const script = document.createElement('script');
    script.src = src;
    script.defer = true;
    document.head.append(script);
  }

  /**
   * @param {string} url product URL
   * @param {Element} opener
   */
  /** Load the drawer's styles and the product scripts (once). */
  prepare() {
    if (!this.ready) {
      QuickAddDrawer.ensureScript(this.dataset.productInfoSrc);
      QuickAddDrawer.ensureScript(this.dataset.productFormSrc);
      const styles = (this.dataset.styles || '').split(' ').filter(Boolean);
      this.ready = Promise.all(styles.map((href) => QuickAddDrawer.ensureStyle(href)));
    }
    return this.ready;
  }

  async open(url, opener) {
    await this.prepare();
    this.content.innerHTML = '';
    this.content.setAttribute('aria-busy', 'true');
    this.dialog.showModal();

    try {
      const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}section_id=quick-add`);
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      const next = doc.querySelector('[data-quick-add-body]');
      if (next) this.content.replaceChildren(next);
      this.content.querySelector('h2, [data-option-value], button')?.focus();
    } catch {
      window.location.href = url;
    } finally {
      this.content.removeAttribute('aria-busy');
    }
    this.opener = opener;
  }
}

if (!customElements.get('quick-add-drawer')) customElements.define('quick-add-drawer', QuickAddDrawer);

/**
 * Dots for a scroll-snap image strip (quick view gallery). The dots go to an
 * image; scrolling or swiping the strip moves the current dot. Re-rendered
 * with the gallery on variant change, so each instance wires itself up.
 */
class MediaDots extends HTMLElement {
  connectedCallback() {
    this.list = document.getElementById(this.dataset.target || '');
    if (!this.list) return;
    this.dots = [...this.querySelectorAll('[data-index]')];
    this.addEventListener('click', (event) => {
      const dot = event.target instanceof Element && event.target.closest('[data-index]');
      if (!dot) return;
      const item = this.list.children[Number(dot.getAttribute('data-index'))];
      if (!(item instanceof HTMLElement)) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.a11yMotion === 'reduce';
      item.scrollIntoView({ block: 'nearest', inline: 'start', behavior: reduce ? 'auto' : 'smooth' });
    });
    this.onScroll = () => {
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => {
        const width = this.list.clientWidth || 1;
        const index = Math.round(Math.abs(this.list.scrollLeft) / width);
        this.dots.forEach((dot, i) => dot.setAttribute('aria-current', String(i === index)));
      });
    };
    this.list.addEventListener('scroll', this.onScroll, { passive: true });
  }

  disconnectedCallback() {
    this.list?.removeEventListener('scroll', this.onScroll);
    cancelAnimationFrame(this.frame);
  }
}

if (!customElements.get('media-dots')) customElements.define('media-dots', MediaDots);
