/**
 * Promo popup (sections/promo-popup.liquid). Opens once after the delay,
 * then stays closed for the chosen number of days (localStorage). Opens at
 * once when the shopper just signed up through it, to show the result. In
 * the theme editor it opens while the section is selected.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
const POPUP_KEY = 'drs:popup-closed';

class PromoPopup extends HTMLElement {
  connectedCallback() {
    this.dialog = this.querySelector('dialog');
    this.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      // A click on the backdrop lands on the <dialog> itself.
      if (target === this.dialog || (target && target.closest('[data-popup-close]'))) this.close();
    });
    this.dialog.addEventListener('cancel', () => this.remember());

    if (window.Shopify && window.Shopify.designMode) {
      document.addEventListener('shopify:section:select', (event) => {
        if (/** @type {CustomEvent} */ (event).detail.sectionId === this.dataset.sectionId) this.open();
      });
      document.addEventListener('shopify:section:deselect', () => this.dialog.close());
      return;
    }
    if (this.dataset.enabled !== 'true') return;

    // After a signup Shopify returns to the page with the form's id as the hash.
    if (window.location.hash === '#Newsletter-popup') {
      this.open();
      this.remember();
      // Going to the fragment when the page finishes loading moves focus to
      // the body; put it back on the signup result inside the dialog.
      if (document.readyState === 'complete') this.focusResult();
      else window.addEventListener('load', () => this.focusResult(), { once: true });
      return;
    }
    if (this.recentlyClosed() || this.shownThisSession()) return;
    this.arm();
  }

  /**
   * Trigger (section setting): after the delay, once the shopper has
   * scrolled the chosen share of the page, or on exit intent (the mouse
   * leaving through the top of the window). Touch screens have no exit
   * intent, so they use the scroll share instead.
   */
  arm() {
    const trigger = this.dataset.trigger || 'delay';
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (trigger === 'delay') {
      this.timer = window.setTimeout(() => this.open(), (Number(this.dataset.delay) || 10) * 1000);
      return;
    }
    if (trigger === 'exit' && finePointer) {
      const onLeave = (event) => {
        if (event.relatedTarget || event.clientY > 0) return;
        document.removeEventListener('mouseout', onLeave);
        this.open();
      };
      // Not in the first seconds: a quick move to the tabs isn't leaving.
      this.timer = window.setTimeout(() => document.addEventListener('mouseout', onLeave), 4000);
      return;
    }
    const share = (Number(this.dataset.scroll) || 40) / 100;
    const onScroll = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable <= 0 || window.scrollY / scrollable < share) return;
      window.removeEventListener('scroll', onScroll);
      this.open();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /** "Show once per session": not again until the browser tab is closed. */
  shownThisSession() {
    if (this.dataset.session !== 'true') return false;
    try {
      return sessionStorage.getItem(POPUP_KEY) === '1';
    } catch {
      return false;
    }
  }

  disconnectedCallback() {
    window.clearTimeout(this.timer);
  }

  recentlyClosed() {
    try {
      const closed = Number(localStorage.getItem(POPUP_KEY));
      return closed > 0 && Date.now() - closed < (Number(this.dataset.days) || 14) * 86400000;
    } catch {
      return false;
    }
  }

  remember() {
    try {
      localStorage.setItem(POPUP_KEY, String(Date.now()));
    } catch {
      /* Storage blocked: the popup may show again next visit. */
    }
  }

  open() {
    // Don't stack on top of another open dialog (cart drawer, search).
    if (this.dialog.open || document.querySelector('dialog[open]')) return;
    this.dialog.showModal();
    try {
      sessionStorage.setItem(POPUP_KEY, '1');
    } catch {
      /* Storage blocked. */
    }
  }

  /** Focus the signup message, else the close button. promo-spin.js puts focus on Spin itself. */
  focusResult() {
    if (!this.dialog.open || this.dialog.contains(document.activeElement)) return;
    if (this.dialog.querySelector('[data-spin-ready]:not([hidden])')) return;
    const target = this.dialog.querySelector('.newsletter-form__status') || this.dialog.querySelector('[data-popup-close]');
    if (target instanceof HTMLElement) target.focus();
  }

  close() {
    this.dialog.close();
    this.remember();
  }
}

if (!customElements.get('promo-popup')) customElements.define('promo-popup', PromoPopup);
})();
