/**
 * Video section (sections/video.liquid): swap the cover for the player when
 * the shopper presses play. The <template> holds the uploaded video (or the
 * YouTube / Vimeo iframe), so nothing loads before that. Focus moves to the
 * player so keyboard and screen reader users land on its controls.
 */
// Function scope: the section can appear more than once on a page.
(() => {
class DeferredVideo extends HTMLElement {
  connectedCallback() {
    this.addEventListener('click', (event) => {
      const play = event.target instanceof Element && event.target.closest('[data-video-play]');
      if (!play) return;
      event.preventDefault();
      this.load();
    });
  }

  load() {
    const template = this.querySelector('template[data-video-template]');
    if (!(template instanceof HTMLTemplateElement)) return;
    const player = template.content.firstElementChild?.cloneNode(true);
    if (!(player instanceof HTMLElement)) return;
    this.querySelector('[data-video-cover]')?.remove();
    template.remove();
    this.append(player);
    if (player instanceof HTMLVideoElement) {
      player.setAttribute('tabindex', '-1');
      player.play().catch(() => {});
    }
    player.focus();
  }
}

if (!customElements.get('deferred-video')) customElements.define('deferred-video', DeferredVideo);
})();
