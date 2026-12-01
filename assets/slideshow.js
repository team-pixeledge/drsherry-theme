/**
 * Slideshow (sections/slideshow.liquid). The track is a CSS scroll-snap
 * strip; this adds arrows, dots, the current-slide state, and optional
 * autoplay that pauses on hover, focus, the pause button, a hidden tab or
 * a reduced-motion preference (the system's, or the visitor's choice in
 * the accessibility panel: data-a11y-motion on <html>).
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class SlideShow extends HTMLElement {
  connectedCallback() {
    this.track = this.querySelector('[data-slides]');
    this.slides = [...this.track.children];
    this.dots = [...this.querySelectorAll('[data-slide-to]')];
    this.index = 0;
    if (this.slides.length < 2) return;

    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) this.setCurrent(this.slides.indexOf(entry.target));
        }
      },
      { root: this.track, threshold: 0.6 }
    );
    this.slides.forEach((slide) => this.observer.observe(slide));

    this.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      if (target.closest('[data-slide-prev]')) this.go(this.index - 1);
      else if (target.closest('[data-slide-next]')) this.go(this.index + 1);
      else if (target.closest('[data-slide-to]')) this.go(Number(target.closest('[data-slide-to]').dataset.slideTo));
      else if (target.closest('[data-slide-pause]')) this.togglePause(target.closest('[data-slide-pause]'));
    });

    const delay = Number(this.dataset.autoplay);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (delay && !reduced) {
      this.delay = delay * 1000;
      this.paused = false;
      this.hovered = false;
      this.addEventListener('pointerenter', () => (this.hovered = true));
      this.addEventListener('pointerleave', () => (this.hovered = false));
      this.timer = window.setInterval(() => {
        if (this.paused || this.hovered || this.contains(document.activeElement) || document.hidden) return;
        if (document.documentElement.dataset.a11yMotion === 'reduce') return;
        this.go(this.index + 1);
      }, this.delay);
    } else {
      this.querySelector('[data-slide-pause]')?.remove();
    }
  }

  disconnectedCallback() {
    this.observer?.disconnect();
    window.clearInterval(this.timer);
  }

  /** @param {number} index */
  go(index) {
    const next = (index + this.slides.length) % this.slides.length;
    const slide = this.slides[next];
    // Measured from the rendered boxes, so it works left-to-right and right-to-left.
    const offset = slide.getBoundingClientRect().left - this.track.getBoundingClientRect().left;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.a11yMotion === 'reduce';
    this.track.scrollTo({ left: this.track.scrollLeft + offset, behavior: still ? 'auto' : 'smooth' });
    this.setCurrent(next);
  }

  /** @param {number} index */
  setCurrent(index) {
    if (index < 0) return;
    this.index = index;
    this.dots.forEach((dot, i) => dot.setAttribute('aria-current', String(i === index)));
    this.slides.forEach((slide, i) => slide.toggleAttribute('inert', i !== index));
  }

  /** @param {Element} button */
  togglePause(button) {
    this.paused = !this.paused;
    button.setAttribute('aria-pressed', String(this.paused));
  }
}

if (!customElements.get('slide-show')) customElements.define('slide-show', SlideShow);
})();
