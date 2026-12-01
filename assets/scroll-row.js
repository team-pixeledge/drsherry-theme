/**
 * <scroll-row>: a sideways scrolling row (CSS scroll snap) with previous /
 * next buttons. The buttons show only while the row overflows and are
 * disabled at either end; each press moves by about one view. Native
 * scrolling (touch, trackpad, Shift + wheel, keyboard inside the row) keeps
 * working. Markup: [data-scroll-row-list] plus [data-scroll-row-prev] and
 * [data-scroll-row-next] buttons (hidden in the HTML, so without JavaScript
 * the row is a plain scroller).
 */
(() => {
  class ScrollRow extends HTMLElement {
    connectedCallback() {
      this.list = this.querySelector('[data-scroll-row-list]');
      this.prev = this.querySelector('[data-scroll-row-prev]');
      this.next = this.querySelector('[data-scroll-row-next]');
      if (!this.list || !this.prev || !this.next) return;
      this.update = this.update.bind(this);
      this.prev.addEventListener('click', () => this.step(-1));
      this.next.addEventListener('click', () => this.step(1));
      this.list.addEventListener('scroll', this.update, { passive: true });
      this.observer = new ResizeObserver(this.update);
      this.observer.observe(this.list);
      this.update();
    }

    disconnectedCallback() {
      if (this.observer) this.observer.disconnect();
    }

    get rtl() {
      return getComputedStyle(this.list).direction === 'rtl';
    }

    /** @param {number} direction -1 = back, 1 = forward (in reading order) */
    step(direction) {
      const still =
        window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.a11yMotion === 'reduce';
      const distance = this.list.clientWidth * 0.85 * direction * (this.rtl ? -1 : 1);
      this.list.scrollBy({ left: distance, behavior: still ? 'auto' : 'smooth' });
    }

    update() {
      const { scrollWidth, clientWidth } = this.list;
      const overflow = scrollWidth - clientWidth > 1;
      // scrollLeft runs negative in right-to-left layouts.
      const position = Math.abs(this.list.scrollLeft);
      this.prev.hidden = !overflow;
      this.next.hidden = !overflow;
      this.toggleAttribute('data-overflow', overflow);
      const focused = document.activeElement;
      this.prev.disabled = position <= 1;
      this.next.disabled = position >= scrollWidth - clientWidth - 1;
      // A button that just reached its end is disabled: don't drop focus to <body>.
      if (focused === this.prev && this.prev.disabled && !this.next.disabled) this.next.focus();
      if (focused === this.next && this.next.disabled && !this.prev.disabled) this.prev.focus();
    }
  }

  if (!customElements.get('scroll-row')) customElements.define('scroll-row', ScrollRow);
})();
