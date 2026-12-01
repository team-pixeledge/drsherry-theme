/**
 * Quick order list (snippets/quick-order-list.liquid): adds every row with
 * a quantity in one /cart/add.js request, then updates the cart drawer the
 * same way the product form does. Rows left at 0 are skipped. Quantities
 * below a variant's minimum are raised to it.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class QuickOrder extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('form');
    this.error = this.querySelector('[data-quick-order-error]');
    this.button = this.form.querySelector('[type="submit"]');
    this.form.addEventListener('submit', this.onSubmit.bind(this));
  }

  /** @param {SubmitEvent} event */
  async onSubmit(event) {
    event.preventDefault();
    const lapel = window.ThemeConfig || { routes: {}, strings: {} };
    const items = [...this.form.querySelectorAll('input[type="number"]:not(:disabled)')]
      .map((input) => {
        const quantity = Number(input.value) || 0;
        const id = Number(input.previousElementSibling.value);
        return { id, quantity: quantity > 0 ? Math.max(quantity, Number(input.dataset.min) || 1) : 0 };
      })
      .filter((item) => item.quantity > 0);

    if (!items.length) {
      this.showError(this.dataset.empty);
      return;
    }

    this.showError('');
    this.button.setAttribute('aria-disabled', 'true');
    const useDrawer = lapel.cartType === 'drawer' && document.querySelector('cart-drawer');
    try {
      const response = await fetch(`${lapel.routes.cartAdd}.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ items, sections: useDrawer ? 'cart-drawer' : undefined, sections_url: window.location.pathname }),
      });
      const data = await response.json();
      if (!response.ok) {
        this.showError(data.description || data.message || lapel.strings.cartError);
        return;
      }
      if (!useDrawer) {
        window.location.href = this.dataset.cartUrl;
        return;
      }
      this.form.querySelectorAll('input[type="number"]').forEach((input) => {
        input.value = '0';
      });
      document.dispatchEvent(new CustomEvent('cart:updated', { detail: { sections: data.sections } }));
      /** @type {any} */ (document.querySelector('cart-drawer')).open();
    } catch {
      this.showError(lapel.strings.cartError);
    } finally {
      this.button.removeAttribute('aria-disabled');
    }
  }

  /** @param {string} message */
  showError(message) {
    this.error.textContent = message || '';
    this.error.hidden = !message;
  }
}

if (!customElements.get('quick-order')) customElements.define('quick-order', QuickOrder);
})();
