/**
 * Sticky add to cart bar on the product page. Shows once the product
 * form's own Add to cart button has scrolled above the viewport. While it
 * shows, the page gets bottom padding of the bar's height so the end of
 * the page (footer) is never covered. Its button submits the product form
 * (form attribute), so the cart drawer and page flows stay the same.
 * Hidden states are inert, so the bar never takes keyboard focus.
 *
 * Position is read on scroll (once per frame, passive listener) rather
 * than with IntersectionObserver, which missed the change in mobile
 * emulation. The button is looked up each time, so variant changes that
 * swap it need no extra handling.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class StickyCart extends HTMLElement {
  connectedCallback() {
    this.productInfo = this.closest('product-info');
    this.shown = false;
    this.frame = 0;
    this.onScroll = () => {
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.update();
      });
    };
    window.addEventListener('scroll', this.onScroll, { passive: true });
    window.addEventListener('resize', this.onScroll, { passive: true });
    this.update();
  }

  disconnectedCallback() {
    window.removeEventListener('scroll', this.onScroll);
    window.removeEventListener('resize', this.onScroll);
    if (this.frame) cancelAnimationFrame(this.frame);
  }

  update() {
    const button = this.productInfo?.querySelector('[data-product-region="buy"] [name="add"]');
    const show = Boolean(button) && button.getBoundingClientRect().bottom < 0;
    if (show === this.shown) return;
    this.shown = show;
    this.classList.toggle('is-visible', show);
    this.inert = !show;
    const root = document.documentElement;
    root.classList.toggle('has-sticky-cart', show);
    if (show) root.style.setProperty('--sticky-cart-height', `${this.offsetHeight}px`);
  }
}

if (!customElements.get('sticky-cart')) customElements.define('sticky-cart', StickyCart);
})();
