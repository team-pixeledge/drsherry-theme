/**
 * Hero background video. Starts playing only after the page has loaded, so
 * the poster image stays the first paint. Never autoplays for visitors who
 * prefer reduced motion. The pause button (WCAG 2.2.2) toggles playback.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class HeroVideo extends HTMLElement {
  connectedCallback() {
    this.video = this.querySelector('video');
    this.toggle = this.closest('.hero')?.querySelector('[data-hero-video-toggle]');
    if (!this.video) return;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const start = () => {
      if (reduceMotion.matches || document.documentElement.dataset.a11yMotion === 'reduce') {
        this.showToggle(false);
        return;
      }
      this.video.preload = 'auto';
      this.video.play().then(
        () => this.showToggle(true),
        () => this.showToggle(false)
      );
    };

    if (this.toggle) this.toggle.addEventListener('click', () => this.onToggle());
    // The visitor turned on "Reduce motion" in the accessibility panel.
    document.addEventListener('drs:motion-change', (event) => {
      if (event.detail?.reduce && !this.video.paused) {
        this.video.pause();
        this.setPressed(true);
      }
    });

    // After the page has loaded, and only once the hero is on screen: a
    // hero further down the page doesn't download its video unseen.
    const whenVisible = () => {
      if (!('IntersectionObserver' in window)) return start();
      const observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        start();
      });
      observer.observe(this);
    };
    if (document.readyState === 'complete') whenVisible();
    else window.addEventListener('load', whenVisible, { once: true });
  }

  onToggle() {
    if (this.video.paused) {
      this.video.play();
      this.setPressed(false);
    } else {
      this.video.pause();
      this.setPressed(true);
    }
  }

  /** @param {boolean} playing */
  showToggle(playing) {
    if (!this.toggle) return;
    this.toggle.hidden = false;
    this.setPressed(!playing);
    this.classList.toggle('is-playing', playing);
  }

  /** @param {boolean} paused */
  setPressed(paused) {
    this.toggle.setAttribute('aria-pressed', String(paused));
    // The button's name says what it does next: "Play" while paused.
    const label = this.toggle.querySelector('[data-hero-video-label]');
    if (label) label.textContent = paused ? label.dataset.labelPlay : label.dataset.labelPause;
    this.classList.toggle('is-playing', !paused);
  }
}

if (!customElements.get('hero-video')) customElements.define('hero-video', HeroVideo);
})();
