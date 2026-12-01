/**
 * Hover zoom on product images (desktop, fine pointer only): the image
 * scales up in CSS and this moves its transform origin to follow the
 * pointer. Clicking still opens the full-screen zoom dialog.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
// It also adds page-wide listeners, so only the first copy runs.
const loaded = (window.lapelScripts ||= new Set());
if (loaded.has('hover-zoom')) return;
loaded.add('hover-zoom');

if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
  document.addEventListener(
    'pointermove',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest('.product--hover-zoom .product-media__zoom') : null;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      target.style.setProperty('--zoom-x', `${((event.clientX - rect.left) / rect.width) * 100}%`);
      target.style.setProperty('--zoom-y', `${((event.clientY - rect.top) / rect.height) * 100}%`);
    },
    { passive: true }
  );
}
})();
