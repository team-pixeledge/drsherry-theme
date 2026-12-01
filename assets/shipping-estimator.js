/**
 * Shipping estimator on the cart page (snippets/shipping-estimator.liquid).
 * Country (with its provinces from all_country_option_tags), province and
 * postcode go to Shopify's cart shipping rates: prepare_shipping_rates.json
 * starts the calculation, async_shipping_rates.json returns the rates once
 * they're ready (polled briefly). Results and errors are announced.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class ShippingEstimator extends HTMLElement {
  connectedCallback() {
    this.group = this.querySelector('[role="group"]');
    this.button = this.querySelector('[data-estimate]');
    this.country = this.querySelector('[data-shipping-country]');
    this.province = this.querySelector('[data-shipping-province]');
    this.provinceField = this.querySelector('[data-province-field]');
    this.results = this.querySelector('[data-shipping-results]');
    if (!this.group || !this.country) return;
    this.closest('details')?.removeAttribute('hidden');

    // all_country_option_tags can't preselect: start from the shopper's
    // saved address or their market's country.
    if (this.dataset.country) this.country.value = this.dataset.country;
    this.country.addEventListener('change', () => this.updateProvinces());
    this.updateProvinces(this.dataset.province);
    this.button.addEventListener('click', () => this.estimate());
    // Inside the cart form: Enter would otherwise submit the cart.
    this.group.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
      event.preventDefault();
      this.estimate();
    });
  }

  /** @param {string} [selected] */
  updateProvinces(selected) {
    const option = this.country.selectedOptions[0];
    /** @type {[string, string][]} */
    let provinces = [];
    try {
      provinces = JSON.parse(option?.dataset.provinces || '[]');
    } catch {
      provinces = [];
    }
    this.province.replaceChildren(
      ...provinces.map(([value, label]) => new Option(label, value, false, value === selected))
    );
    this.provinceField.hidden = provinces.length === 0;
    this.province.disabled = provinces.length === 0;
  }

  async estimate() {
    const strings = this.dataset;
    const params = new URLSearchParams();
    params.set('shipping_address[country]', this.country.value);
    if (!this.province.disabled) params.set('shipping_address[province]', this.province.value);
    params.set('shipping_address[zip]', this.querySelector('[data-shipping-zip]').value.trim());

    const root = window.Shopify?.routes?.root || '/';
    const button = this.button;
    button.setAttribute('aria-busy', 'true');
    this.show(strings.loading);

    try {
      const prepare = await fetch(`${root}cart/prepare_shipping_rates.json?${params}`, { method: 'POST' });
      if (!prepare.ok) return this.showErrors(await prepare.json());

      let rates = null;
      for (let attempt = 0; attempt < 10 && !rates; attempt += 1) {
        const response = await fetch(`${root}cart/async_shipping_rates.json?${params}`);
        if (response.status === 202 || response.status === 404) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          continue;
        }
        const data = await response.json();
        if (!response.ok) return this.showErrors(data);
        rates = data.shipping_rates;
      }
      if (!rates) return this.show(strings.error);
      if (rates.length === 0) return this.show(strings.none);

      const list = document.createElement('ul');
      list.className = 'shipping-estimator__rates';
      list.setAttribute('role', 'list');
      const money = new Intl.NumberFormat(document.documentElement.lang || undefined, { style: 'currency', currency: rates[0].currency || strings.currency });
      for (const rate of rates) {
        const item = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = rate.name;
        const price = document.createElement('span');
        price.textContent = Number(rate.price) === 0 ? strings.free : money.format(Number(rate.price));
        item.append(name, price);
        list.append(item);
      }
      const summary = document.createElement('p');
      summary.textContent = rates.length === 1 ? strings.oneRate : strings.manyRates.replace('[count]', String(rates.length));
      this.results.replaceChildren(summary, list);
    } catch {
      this.show(strings.error);
    } finally {
      button.removeAttribute('aria-busy');
    }
  }

  /** @param {Record<string, string[] | string>} errors */
  showErrors(errors) {
    const messages = Object.entries(errors || {}).map(([field, value]) => `${field}: ${[].concat(value).join(', ')}`);
    this.show(messages.join(' ') || this.dataset.error);
  }

  /** @param {string} message */
  show(message) {
    const paragraph = document.createElement('p');
    paragraph.textContent = message;
    this.results.replaceChildren(paragraph);
  }
}

if (!customElements.get('shipping-estimator')) customElements.define('shipping-estimator', ShippingEstimator);
})();
