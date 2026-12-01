/**
 * Countdown timer (sections/countdown.liquid): counts down to data-end
 * (ISO date with the store's time zone), once a second. Before data-start
 * (optional) the section stays hidden and appears at the start time. When
 * the end passes, the whole section is hidden; it never restarts.
 * data-hide="self" scopes the hiding to the timer itself (the password
 * page's launch clock sits inside a section that must stay visible).
 * data-end-action="reload" reloads the page once at zero (password page:
 * the store may be open now). The reloaded page renders no clock, because
 * the date has passed server-side, so it can't loop.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class CountdownTimer extends HTMLElement {
  connectedCallback() {
    // data-end-format="ms": epoch milliseconds (product countdown, from a metafield).
    this.end = this.dataset.endFormat === 'ms' ? Number(this.dataset.end) : Date.parse(this.dataset.end);
    this.start = this.dataset.start ? Date.parse(this.dataset.start) : 0;
    this.section = this.dataset.hide === 'self' ? this : this.closest('.shopify-section') || this;
    this.designMode = Boolean(window.Shopify && window.Shopify.designMode);
    this.values = Object.fromEntries([...this.querySelectorAll('[data-unit]')].map((el) => [el.dataset.unit, el]));
    if (Number.isNaN(this.end)) return;
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 1000);
  }

  disconnectedCallback() {
    window.clearInterval(this.timer);
  }

  tick() {
    const now = Date.now();
    if (!this.designMode) this.section.hidden = Boolean(this.start) && now < this.start;
    const left = Math.max(0, this.end - now);
    if (left === 0) {
      window.clearInterval(this.timer);
      if (!this.designMode) this.section.hidden = true;
      if (!this.designMode && this.dataset.endAction === 'reload' && this.wasCounting) window.location.reload();
      return;
    }
    this.wasCounting = true;
    const seconds = Math.floor(left / 1000);
    const parts = {
      days: Math.floor(seconds / 86400),
      hours: Math.floor((seconds % 86400) / 3600),
      minutes: Math.floor((seconds % 3600) / 60),
      seconds: seconds % 60,
    };
    for (const [unit, value] of Object.entries(parts)) {
      if (this.values[unit]) this.values[unit].textContent = String(value).padStart(2, '0');
    }
  }
}

if (!customElements.get('countdown-timer')) customElements.define('countdown-timer', CountdownTimer);
})();
