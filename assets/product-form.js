/**
 * product form: when the cart type is "Drawer", add to cart without a
 * page load and open the cart drawer. Without JavaScript, or with the cart
 * type set to "Page", the form submits normally and goes to the cart.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class ProductForm extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('form');
    this.error = this.querySelector('[data-product-form-error]');
    this.button = this.querySelector('[type="submit"]');

    const lapel = window.ThemeConfig || {};
    if (!this.form || lapel.cartType !== 'drawer' || !document.querySelector('cart-drawer')) return;

    this.form.addEventListener('submit', this.onSubmit.bind(this));
  }

  /** @param {SubmitEvent} event */
  async onSubmit(event) {
    event.preventDefault();
    if (!this.button || this.button.getAttribute('aria-disabled') === 'true') return;

    const lapel = window.ThemeConfig;
    const label = this.button.textContent;
    this.button.setAttribute('aria-disabled', 'true');
    this.button.textContent = lapel.strings.adding;
    this.showError('');

    const body = new FormData(this.form);
    body.append('sections', 'cart-drawer');
    body.append('sections_url', window.location.pathname);

    try {
      const response = await fetch(`${lapel.routes.cartAdd}.js`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body,
      });
      const data = await response.json();

      if (!response.ok) {
        this.showError(data.description || data.message || lapel.strings.cartError);
        return;
      }

      document.dispatchEvent(new CustomEvent('cart:updated', { detail: { sections: data.sections } }));
      const drawer = document.querySelector('cart-drawer');
      if (drawer) /** @type {any} */ (drawer).open();
    } catch {
      this.showError(lapel.strings.cartError);
    } finally {
      this.button.removeAttribute('aria-disabled');
      this.button.textContent = label;
    }
  }

  /** @param {string} message */
  showError(message) {
    if (!this.error) return;
    this.error.textContent = message;
    this.error.hidden = !message;
  }
}

if (!customElements.get('product-form')) customElements.define('product-form', ProductForm);
})();
