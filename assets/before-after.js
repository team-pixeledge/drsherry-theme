/** Before/after slider: mirror the range input's value into --position. */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class BeforeAfter extends HTMLElement {
  connectedCallback() {
    const range = this.querySelector('[data-before-after-range]');
    if (!range) return;
    range.addEventListener('input', () => this.style.setProperty('--position', `${range.value}%`));
  }
}

if (!customElements.get('before-after')) customElements.define('before-after', BeforeAfter);
})();
