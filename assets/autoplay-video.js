/**
 * <autoplay-video>: a muted, looping product video that plays while it's on
 * screen and pauses off screen (Theme settings > Product video). On cards the
 * file is only set (data-src) the first time the card scrolls into view, so
 * a grid costs nothing until it's seen. Never plays for visitors who prefer
 * reduced motion or have Save-Data on: the image underneath stays. A pause
 * button (WCAG 2.2.2) or the video's own controls stop it for good.
 */

const stayStill = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData === true;

/** The visitor's "Reduce motion" choice in the accessibility panel (live). */
const motionOff = () => document.documentElement.dataset.a11yMotion === 'reduce';

class AutoplayVideo extends HTMLElement {
  connectedCallback() {
    this.video = this.querySelector('video');
    this.toggle = this.querySelector('[data-video-toggle]');
    if (!this.video || stayStill()) return;

    this.held = false;
    this.visible = false;
    // A pause from the visitor (native controls) while it's on screen sticks.
    this.video.addEventListener('pause', () => {
      if (this.visible && !this.pausing) this.hold(true);
    });
    // play() never runs while held, so a play then is the visitor's own.
    this.video.addEventListener('play', () => {
      if (this.held) this.hold(false);
    });
    this.toggle?.addEventListener('click', (event) => {
      event.preventDefault();
      this.hold(!this.held);
      if (!this.held) this.play();
    });

    this.observer = new IntersectionObserver(
      ([entry]) => {
        this.visible = entry.isIntersecting;
        if (this.visible) this.play();
        else this.pause();
      },
      { threshold: 0.25 }
    );
    this.observer.observe(this);

    this.onMotionChange = (event) => {
      if (event.detail?.reduce) this.pause();
      else if (this.visible) this.play();
    };
    document.addEventListener('drs:motion-change', this.onMotionChange);
  }

  disconnectedCallback() {
    this.observer?.disconnect();
    if (this.onMotionChange) document.removeEventListener('drs:motion-change', this.onMotionChange);
  }

  play() {
    if (this.held || this.stopped || motionOff()) return;
    const src = this.video.dataset.src;
    if (src && !this.video.getAttribute('src')) {
      // A smaller rendition named from the listed file may not exist: fall
      // back to the listed file once (snippets/product-card.liquid).
      const fallback = this.video.dataset.srcFallback;
      if (fallback) {
        this.video.addEventListener(
          'error',
          () => {
            if (this.video.getAttribute('src') === fallback) return;
            this.video.src = fallback;
            this.video.play().catch(() => {});
          },
          { once: true }
        );
      }
      this.video.src = src;
    }
    this.video.play().then(
      () => {
        this.classList.add('is-playing');
        if (this.toggle) this.toggle.hidden = false;
      },
      () => {}
    );
  }

  pause() {
    this.pausing = true;
    this.video.pause();
    this.pausing = false;
  }

  /** @param {boolean} held */
  hold(held) {
    this.held = held;
    this.toggle?.setAttribute('aria-pressed', String(held));
    if (held) this.pause();
  }

  /** Back to the image for good (a card's color swatch picked another image). */
  stop() {
    this.stopped = true;
    this.observer?.disconnect();
    this.video?.pause();
    this.classList.remove('is-playing');
    if (this.toggle) this.toggle.hidden = true;
  }
}

if (!customElements.get('autoplay-video')) customElements.define('autoplay-video', AutoplayVideo);
