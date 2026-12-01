/**
 * "Add the whole look" (snippets/look-add-all.liquid). With the cart drawer
 * on, adds every piece in one cart/add.js request and opens the drawer;
 * otherwise the form posts to the cart as usual. The browser checks that
 * every size is chosen (required selects) before this runs.
 */
// Block scope: the snippet loads this file once per look, and a second
// top-level class declaration would throw.
{
class LookAddAll extends HTMLElement {
  connectedCallback() {
    this.form = this.querySelector('form');
    this.button = this.querySelector('[type="submit"]');
    this.error = this.querySelector('[data-look-add-all-error]');
    const lapel = window.ThemeConfig || {};
    if (!this.form || lapel.cartType !== 'drawer' || !document.querySelector('cart-drawer')) return;
    this.form.addEventListener('submit', this.onSubmit.bind(this));
  }

  /** @param {SubmitEvent} event */
  async onSubmit(event) {
    event.preventDefault();
    if (!this.button || this.button.getAttribute('aria-busy') === 'true') return;
    const lapel = window.ThemeConfig;
    const data = new FormData(this.form);
    const ids = data.getAll('items[][id]');
    const items = ids.map((id) => ({ id: Number(id), quantity: 1 }));

    this.button.setAttribute('aria-busy', 'true');
    this.showError('');
    try {
      const response = await fetch(`${lapel.routes.cartAdd}.js`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ items, sections: 'cart-drawer', sections_url: window.location.pathname }),
      });
      const result = await response.json();
      if (!response.ok) {
        this.showError(result.description || result.message || lapel.strings.cartError);
        return;
      }
      document.dispatchEvent(new CustomEvent('cart:updated', { detail: { sections: result.sections } }));
      /** @type {any} */ (document.querySelector('cart-drawer'))?.open();
    } catch {
      this.showError(lapel.strings.cartError);
    } finally {
      this.button.removeAttribute('aria-busy');
    }
  }

  /** @param {string} message */
  showError(message) {
    if (!this.error) return;
    this.error.textContent = message;
    this.error.hidden = !message;
  }
}

if (!customElements.get('look-add-all')) customElements.define('look-add-all', LookAddAll);
}
