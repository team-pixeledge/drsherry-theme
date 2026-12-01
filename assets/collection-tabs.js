/**
 * ARIA tabs: the WAI-ARIA tabs pattern with automatic activation, used by
 * collection tabs (<collection-tabs>) and the contact page's support hub
 * (<aria-tabs>). Click or Left/Right/Home/End moves between tabs; only the
 * selected tab is in the tab order. A tab with data-hash="faq" is selected
 * when the URL hash is #faq (on load and on hashchange), unless a
 * panel holds an element with data-tabs-keep (the contact form's status
 * after sending, which must stay in view).
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class CollectionTabs extends HTMLElement {
  connectedCallback() {
    this.tabs = [...this.querySelectorAll('[role="tab"]')];
    if (this.tabs.length < 2) return;

    this.addEventListener('click', (event) => {
      const tab = event.target instanceof Element && event.target.closest('[role="tab"]');
      if (tab) this.select(tab);
    });

    this.addEventListener('keydown', (event) => {
      const index = this.tabs.indexOf(/** @type {HTMLElement} */ (document.activeElement));
      if (index < 0) return;
      const rtl = getComputedStyle(this).direction === 'rtl';
      const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
      let next = -1;
      if (step) next = (index + step + this.tabs.length) % this.tabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = this.tabs.length - 1;
      if (next < 0) return;
      event.preventDefault();
      this.select(this.tabs[next]);
      this.tabs[next].focus();
    });

    if (this.tabs.some((tab) => tab.hasAttribute('data-hash'))) {
      if (!this.querySelector('[data-tabs-keep]')) this.selectFromHash();
      window.addEventListener('hashchange', () => this.selectFromHash());
    }
  }

  selectFromHash() {
    const hash = decodeURIComponent(location.hash.slice(1));
    const tab = hash && this.tabs.find((candidate) => candidate.getAttribute('data-hash') === hash);
    if (tab) this.select(tab);
  }

  /** @param {Element} tab */
  select(tab) {
    this.tabs.forEach((other) => {
      const selected = other === tab;
      other.setAttribute('aria-selected', String(selected));
      other.setAttribute('tabindex', selected ? '0' : '-1');
      const panel = document.getElementById(other.getAttribute('aria-controls') || '');
      if (panel) panel.hidden = !selected;
    });
  }
}

if (!customElements.get('collection-tabs')) customElements.define('collection-tabs', CollectionTabs);
if (!customElements.get('aria-tabs')) customElements.define('aria-tabs', class extends CollectionTabs {});
})();
