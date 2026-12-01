/**
 * Image gallery full-screen view: a button per image opens the shared
 * <dialog> with a large version; Escape, the close button or a backdrop
 * click closes it and focus returns to the image button.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
class ImageGallery extends HTMLElement {
  connectedCallback() {
    this.dialog = this.querySelector('[data-gallery-dialog]');
    if (!this.dialog) return;
    this.full = this.dialog.querySelector('[data-gallery-full]');
    this.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const opener = target.closest('[data-gallery-open]');
      if (opener) {
        const image = new Image();
        image.className = 'gallery__full';
        image.src = opener.dataset.galleryOpen;
        image.alt = opener.dataset.galleryAlt || '';
        this.full.replaceChildren(image);
        this.dialog.showModal();
        return;
      }
      if (target === this.dialog || target.closest('[data-gallery-close]')) this.dialog.close();
    });
  }
}

if (!customElements.get('image-gallery')) customElements.define('image-gallery', ImageGallery);
})();
