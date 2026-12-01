/**
 * product page. Choosing an option fetches this section for the new
 * variant through the Section Rendering API and swaps every region marked
 * [data-product-region] (price, picker, stock, buy box, media), so all
 * prices, stock and pickup details come straight from Liquid. Also handles
 * the zoom dialog, size chart, quantity stepper, 3D models, gift card
 * recipient fields, copy link and "Worn with" recommendations.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
// Gift recipient fields start disabled so they're not submitted by default;
// the toggle enables them. Run for each product block when it connects (page
// load, quick add drawer, theme editor re-render) and after a variant change
// swaps the buy box.
/** @param {ParentNode} root */
const syncGiftFields = (root) => {
  root.querySelectorAll('[data-gift-toggle]').forEach((toggle) => {
    toggle.closest('.gift-recipient')?.querySelectorAll('[data-gift-field]').forEach((field) => {
      field.disabled = !toggle.checked;
    });
  });
};

/**
 * What the shopper set in the gift recipient fields, to put back after the
 * buy box is replaced (choosing another gift card value).
 * @param {ParentNode} root
 */
const readGiftState = (root) => {
  const toggle = root.querySelector('[data-gift-toggle]');
  if (!toggle) return null;
  const values = {};
  root.querySelectorAll('[data-gift-field]').forEach((field) => {
    if (field.name) values[field.name] = field.value;
  });
  return { checked: toggle.checked, values };
};

/** @param {ParentNode} root @param {ReturnType<typeof readGiftState>} state */
const restoreGiftState = (root, state) => {
  if (state) {
    const toggle = root.querySelector('[data-gift-toggle]');
    if (toggle) toggle.checked = state.checked;
    root.querySelectorAll('[data-gift-field]').forEach((field) => {
      if (field.name && field.name in state.values) field.value = state.values[field.name];
    });
  }
  syncGiftFields(root);
};

class ProductInfo extends HTMLElement {
  connectedCallback() {
    this.sectionId = this.dataset.sectionId;
    this.productUrl = this.dataset.productUrl;
    this.status = this.querySelector('[data-product-status]');
    this.controller = null;
    syncGiftFields(this);

    this.addEventListener('change', this.onChange.bind(this));
    this.addEventListener('click', this.onClick.bind(this));
    // The share block's "Share" button opens the device's own share sheet.
    if (typeof navigator.share === 'function') {
      this.querySelectorAll('[data-native-share-item]').forEach((item) => item.removeAttribute('hidden'));
    }
    this.loadRecommendations();
  }

  /** @param {Event} event */
  onChange(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;

    if (target.matches('[data-option-value]') && target.dataset.variantId) {
      this.selectVariant(target.dataset.variantId, target.id);
    }

    if (target.matches('[data-gift-toggle]')) this.syncGiftFields(target);
  }

  /** @param {MouseEvent} event */
  onClick(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const zoom = target.closest('[data-lightbox-open]');
    if (zoom) return this.openLightbox(zoom.getAttribute('data-lightbox-open'));
    if (target.closest('[data-lightbox-close]')) return this.querySelector('[data-lightbox]')?.close();
    const lightboxStep = target.closest('[data-lightbox-step]');
    if (lightboxStep) return this.stepLightbox(Number(lightboxStep.getAttribute('data-lightbox-step')));

    if (target.closest('[data-size-chart-open]')) return this.querySelector('[data-size-chart]')?.showModal();
    if (target.closest('[data-size-chart-close]')) return this.querySelector('[data-size-chart]')?.close();

    // Click on a dialog's backdrop lands on the dialog element itself.
    if (target instanceof HTMLDialogElement) return target.close();

    const step = target.closest('[data-quantity-step]');
    if (step) return this.stepQuantity(step);

    const model = target.closest('[data-model-load]');
    if (model) return this.loadModel(model);

    const share = target.closest('[data-native-share]');
    if (share) {
      navigator
        .share({ title: share.getAttribute('data-share-title') || document.title, url: share.getAttribute('data-share-url') || location.href })
        .catch(() => {
          /* Closed without sharing. */
        });
      return;
    }

    const copy = target.closest('[data-copy-link]');
    if (copy) {
      navigator.clipboard?.writeText(copy.getAttribute('data-copy-link')).then(() => {
        this.announce(copy.getAttribute('data-copied'));
      });
    }
  }

  /**
   * @param {string} variantId
   * @param {string} focusId id of the control to refocus after the swap
   */
  async selectVariant(variantId, focusId) {
    if (this.controller) this.controller.abort();
    this.controller = new AbortController();
    this.setAttribute('aria-busy', 'true');

    const url = `${this.productUrl}?variant=${variantId}&section_id=${this.sectionId}`;
    try {
      const response = await fetch(url, { signal: this.controller.signal });
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');

      const giftState = readGiftState(this);
      this.querySelectorAll('[data-product-region]').forEach((region) => {
        const next = doc.querySelector(`[data-product-region="${region.dataset.productRegion}"]`);
        if (next) region.replaceWith(next);
      });
      restoreGiftState(this, giftState);

      this.dispatchEvent(new CustomEvent('product:updated', { bubbles: true }));

      const focusTarget = focusId && document.getElementById(focusId);
      if (focusTarget) focusTarget.focus();

      if (this.dataset.updateUrl === 'true') {
        window.history.replaceState({}, '', `${this.productUrl}?variant=${variantId}`);
      }

      const selected = [...this.querySelectorAll('[data-selected-value]')].map((el) => el.textContent.trim());
      this.announce(selected.join(', '));
    } catch (error) {
      if (error.name !== 'AbortError') window.location.href = `${this.productUrl}?variant=${variantId}`;
    } finally {
      this.removeAttribute('aria-busy');
    }
  }

  /** @param {string | null} mediaId */
  openLightbox(mediaId) {
    const dialog = /** @type {HTMLDialogElement | null} */ (this.querySelector('[data-lightbox]'));
    if (!dialog) return;
    const list = dialog.querySelector('[data-lightbox-list]');
    const slides = list ? [...list.children] : [];
    const item = mediaId && dialog.querySelector(`[id$="-${mediaId}"]`);
    const index = Math.max(0, item ? slides.indexOf(item) : 0);
    if (!dialog.dataset.bound && list) {
      dialog.dataset.bound = 'true';
      list.addEventListener('scroll', () => this.syncLightbox(), { passive: true });
      dialog.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const rtl = getComputedStyle(list).direction === 'rtl';
        this.stepLightbox((event.key === 'ArrowRight') !== rtl ? 1 : -1);
      });
    }
    dialog.showModal();
    this.loadLightboxNear(index);
    if (list) list.scrollTo({ left: this.slideOffset(list, index), behavior: 'instant' });
    this.syncLightbox(index);
  }

  /** @param {Element} list @param {number} index */
  slideOffset(list, index) {
    const width = list.clientWidth;
    return getComputedStyle(list).direction === 'rtl' ? -index * width : index * width;
  }

  /** The opened image and its neighbours load at once (they're lazy in the page). */
  loadLightboxNear(index) {
    const slides = [...(this.querySelector('[data-lightbox-list]')?.children || [])];
    [index - 1, index, index + 1].forEach((i) => {
      const img = slides[i]?.querySelector('img');
      if (img) img.loading = 'eager';
    });
  }

  currentLightboxIndex() {
    const list = this.querySelector('[data-lightbox-list]');
    if (!list || !list.clientWidth) return 0;
    return Math.round(Math.abs(list.scrollLeft) / list.clientWidth);
  }

  /** @param {number} direction */
  stepLightbox(direction) {
    const list = this.querySelector('[data-lightbox-list]');
    if (!list) return;
    const count = list.children.length;
    const next = Math.min(count - 1, Math.max(0, this.currentLightboxIndex() + direction));
    const still =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.a11yMotion === 'reduce';
    this.loadLightboxNear(next);
    list.scrollTo({ left: this.slideOffset(list, next), behavior: still ? 'instant' : 'smooth' });
  }

  /** Counter text and button states for the slide in view. */
  syncLightbox(index = this.currentLightboxIndex()) {
    const dialog = this.querySelector('[data-lightbox]');
    const list = dialog?.querySelector('[data-lightbox-list]');
    if (!list) return;
    const count = list.children.length;
    this.loadLightboxNear(index);
    const counter = dialog.querySelector('[data-lightbox-count]');
    if (counter) {
      counter.textContent = (counter.dataset.template || '').replace('[current]', String(index + 1)).replace('[total]', String(count));
      counter.hidden = count < 2;
    }
    dialog.querySelectorAll('[data-lightbox-step]').forEach((button) => {
      const direction = Number(button.getAttribute('data-lightbox-step'));
      /** @type {HTMLButtonElement} */ (button).disabled = direction < 0 ? index <= 0 : index >= count - 1;
      /** @type {HTMLButtonElement} */ (button).hidden = count < 2;
    });
  }

  /** @param {Element} button */
  stepQuantity(button) {
    const input = /** @type {HTMLInputElement} */ (button.parentElement.querySelector('input[type="number"]'));
    const step = Number(input.step) || 1;
    const min = Number(input.min) || 1;
    const max = input.max ? Number(input.max) : Infinity;
    const next = Number(input.value) + Number(button.getAttribute('data-quantity-step')) * step;
    input.value = String(Math.min(max, Math.max(min, next)));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** Replace a 3D poster with the model viewer, loading Shopify's viewer on demand. */
  loadModel(button) {
    const wrapper = button.closest('[data-model]');
    const template = wrapper && wrapper.querySelector('[data-model-template]');
    if (!template) return;
    wrapper.replaceChildren(template.content.cloneNode(true));
    if (window.Shopify && window.Shopify.loadFeatures) {
      window.Shopify.loadFeatures([{ name: 'model-viewer-ui', version: '1.0', onLoad: () => {} }]);
    }
  }

  /** Recipient fields are only sent when the shopper chose to send it as a gift. */
  syncGiftFields(toggle) {
    const fields = toggle.closest('.gift-recipient').querySelectorAll('[data-gift-field]');
    fields.forEach((field) => {
      field.disabled = !toggle.checked;
    });
  }

  async loadRecommendations() {
    const container = this.querySelector('[data-recommendations]');
    if (!container) return;
    try {
      const response = await fetch(container.getAttribute('data-url'));
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      const list = doc.querySelector('[data-recommendations-list]');
      if (list && list.children.length > 0) container.querySelector('[data-recommendations-target]').replaceWith(list);
      else container.hidden = true;
    } catch {
      container.hidden = true;
    }
  }

  /** @param {string | null} message */
  announce(message) {
    if (!this.status || !message) return;
    this.status.textContent = '';
    window.requestAnimationFrame(() => {
      this.status.textContent = message;
    });
  }
}

if (!customElements.get('product-info')) customElements.define('product-info', ProductInfo);

})();
