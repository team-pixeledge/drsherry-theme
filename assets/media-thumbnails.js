/**
 * Controls for the product gallery's one-at-a-time layouts (Product section >
 * Gallery layout): thumbnails (a thumbnail goes to its item in the
 * scroll-snap main row; swiping moves the current thumbnail, which scrolls
 * into view inside the strip, never the page) and the slider (previous /
 * next buttons and an "n / total" counter). Re-rendered with the gallery
 * on variant change, so each instance wires itself up.
 */
class MediaThumbnails extends HTMLElement {
  connectedCallback() {
    this.list = document.getElementById(this.dataset.target || '');
    if (!this.list) return;
    this.thumbs = [...this.querySelectorAll('[data-index]')];

    this.counter = this.querySelector('[data-media-counter]');
    this.index = 0;

    this.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const thumb = target.closest('[data-index]');
      if (thumb) return this.go(Number(thumb.getAttribute('data-index')));
      if (target.closest('[data-media-prev]')) this.go(this.index - 1);
      else if (target.closest('[data-media-next]')) this.go(this.index + 1);
    });

    this.onScroll = () => {
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(() => this.setCurrent(this.currentIndex()));
    };
    this.list.addEventListener('scroll', this.onScroll, { passive: true });
  }

  disconnectedCallback() {
    this.list?.removeEventListener('scroll', this.onScroll);
    cancelAnimationFrame(this.frame);
  }

  /** The item whose centre is nearest the row's centre. */
  currentIndex() {
    const box = this.list.getBoundingClientRect();
    const centre = box.left + box.width / 2;
    let best = 0;
    let distance = Infinity;
    [...this.list.children].forEach((item, i) => {
      const rect = item.getBoundingClientRect();
      const d = Math.abs(rect.left + rect.width / 2 - centre);
      if (d < distance) {
        distance = d;
        best = i;
      }
    });
    return best;
  }

  /** @param {number} index - Wraps around at either end. */
  go(index) {
    const count = this.list.children.length;
    const next = (index + count) % count;
    const item = this.list.children[next];
    if (!(item instanceof HTMLElement)) return;
    // Scroll the row only: scrollIntoView would also move the page when the
    // controls sit below the fold.
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.a11yMotion === 'reduce';
    const row = this.list.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    this.list.scrollBy({ left: rect.left - row.left - (row.width - rect.width) / 2, behavior: reduce ? 'auto' : 'smooth' });
    this.setCurrent(next);
  }

  /** @param {number} index */
  setCurrent(index) {
    this.index = index;
    if (this.counter) this.counter.textContent = `${index + 1} / ${this.list.children.length}`;
    const current = this.thumbs[index];
    if (!current || current.getAttribute('aria-current') === 'true') return;
    this.thumbs.forEach((thumb) => thumb.setAttribute('aria-current', String(thumb === current)));
    // Keep the current thumbnail visible inside the strip without moving the page.
    const strip = this.getBoundingClientRect();
    const rect = current.getBoundingClientRect();
    if (this.scrollHeight > this.clientHeight) {
      this.scrollTop += rect.top - strip.top - (strip.height - rect.height) / 2;
    } else {
      this.scrollLeft += rect.left - strip.left - (strip.width - rect.width) / 2;
    }
  }
}

if (!customElements.get('media-thumbnails')) customElements.define('media-thumbnails', MediaThumbnails);
