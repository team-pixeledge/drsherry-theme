/**
 * header: close an open mega menu with Escape or a click outside it.
 * Only one menu is open at a time thanks to <details name="header-mega">.
 * Also keeps --header-height current for sticky offsets (0 while hidden),
 * --header-icons-width for the split-menu layout, and runs "Hide on scroll"
 * and the transparent home page header.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
// It also adds page-wide listeners, so only the first copy runs.
const loaded = (window.lapelScripts ||= new Set());
if (loaded.has('header')) return;
loaded.add('header');

const megaMenus = () => document.querySelectorAll('details[data-mega][open]');

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  megaMenus().forEach((details) => {
    details.removeAttribute('open');
    const summary = details.querySelector('summary');
    if (summary && details.contains(document.activeElement)) summary.focus();
  });
});

document.addEventListener('click', (event) => {
  megaMenus().forEach((details) => {
    if (event.target instanceof Node && !details.contains(event.target)) details.removeAttribute('open');
  });
});

// Everything below binds to the header's elements. The theme editor
// re-renders the header section in place when a setting changes, so it runs
// again on shopify:section:load (old listeners and observers removed first).
/** @type {AbortController | null} */
let headerAbort = null;
/** @type {ResizeObserver[]} */
let observers = [];

function initHeader() {
  headerAbort?.abort();
  observers.forEach((observer) => observer.disconnect());
  observers = [];
  headerAbort = new AbortController();
  const { signal } = headerAbort;

  // "Open menus on: Hover" (data-mega-hover): with a mouse, a menu opens when
  // the pointer rests on its item and closes shortly after it leaves both
  // the item and the panel (the delays let it cross the gap between them).
  // Clicks, taps and the keyboard keep working as before; a click right after
  // a hover-open doesn't close the menu again.
  const HOVER_OPEN_DELAY = 80;
  const HOVER_CLOSE_DELAY = 250;
  document.querySelectorAll('[data-mega-hover] details[data-mega]').forEach((details) => {
    let timer = 0;
    let openedAt = 0;
    details.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'mouse') return;
      window.clearTimeout(timer);
      if (details.open) return;
      timer = window.setTimeout(() => {
        details.open = true;
        openedAt = Date.now();
      }, HOVER_OPEN_DELAY);
    }, { signal });
    details.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'mouse') return;
      window.clearTimeout(timer);
      // Keyboard focus inside the panel keeps it open (not a mouse click's focus).
      timer = window.setTimeout(() => {
        if (!details.querySelector(':focus-visible')) details.open = false;
      }, HOVER_CLOSE_DELAY);
    }, { signal });
    details.querySelector('summary')?.addEventListener('click', (event) => {
      if (details.open && Date.now() - openedAt < 600) event.preventDefault();
    }, { signal });
  });

  const header = document.querySelector('[data-header]');
  let headerHeight = 0;
  // The rail layout is a sidebar from 1200 px: nothing sits above the page.
  const railQuery = window.matchMedia('(min-width: 1200px)');
  const isRail = () => Boolean(header?.querySelector('.header--rail')) && railQuery.matches;
  const setHeaderHeight = () => {
    // A header hidden by "Hide on scroll" takes no room, so sticky filter and
    // summary bars move up into its place.
    const hidden = header?.classList.contains('is-hidden') || isRail();
    document.documentElement.style.setProperty('--header-height', `${hidden ? 0 : headerHeight}px`);
  };
  railQuery.addEventListener('change', setHeaderHeight, { signal });
  if (header && 'ResizeObserver' in window) {
    const headerObserver = new ResizeObserver(([entry]) => {
      headerHeight = Math.round(entry.contentRect.height);
      setHeaderHeight();
    });
    headerObserver.observe(header);
    observers.push(headerObserver);
  }

  // Hide on scroll and the transparent home page header. Past the header's own
  // bottom edge, a transparent sticky header turns solid (fixed to the top);
  // a hide-on-scroll header slides away while the shopper scrolls down and
  // comes back on any scroll up. It never hides with a menu open or focus
  // inside it.
  if (header instanceof HTMLElement) {
    const hideOnScroll = header.classList.contains('header-wrapper--hide-on-scroll');
    const solidOnScroll = header.classList.contains('header-wrapper--transparent') && header.classList.contains('header-wrapper--sticky');
    if (hideOnScroll || solidOnScroll) {
      const threshold = header.getBoundingClientRect().bottom + window.scrollY;
      let last = window.scrollY;
      let frame = 0;
      const update = () => {
        frame = 0;
        const y = window.scrollY;
        if (solidOnScroll) header.classList.toggle('is-solid', y > threshold);
        if (hideOnScroll) {
          const busy = header.querySelector('details[open]') || header.contains(document.activeElement);
          let hidden = header.classList.contains('is-hidden');
          if (y <= threshold || busy || y < last - 4) hidden = false;
          else if (y > last + 4) hidden = true;
          if (hidden !== header.classList.contains('is-hidden')) {
            header.classList.toggle('is-hidden', hidden);
            setHeaderHeight();
          }
        }
        last = y;
      };
      window.addEventListener('scroll', () => {
        if (!frame) frame = requestAnimationFrame(update);
      }, { passive: true, signal });
      header.addEventListener('focusin', () => {
        if (!header.classList.contains('is-hidden')) return;
        header.classList.remove('is-hidden');
        setHeaderHeight();
      }, { signal });
      update();
    }
  }

  const icons = document.querySelector('.header--center_split .header__icons');
  if (icons instanceof HTMLElement && 'ResizeObserver' in window) {
    const iconsObserver = new ResizeObserver(([entry]) => {
      icons.parentElement?.style.setProperty('--header-icons-width', `${Math.round(entry.contentRect.width)}px`);
    });
    iconsObserver.observe(icons);
    observers.push(iconsObserver);
  }

  // A text logo (no logo image) that is still wider than its space after the
  // CSS estimate (base.css: wide display fonts vary a lot) is scaled down to
  // fit exactly, never below 10 px. Re-checked when the font loads and when the
  // space changes. The header's height doesn't depend on it, so nothing shifts.
  const logoText = document.querySelector('.header__logo-text');
  if (logoText instanceof HTMLElement) {
    const fitLogo = () => {
      logoText.style.removeProperty('font-size');
      // Letter spacing or padding in fixed units doesn't scale with the font
      // size, so one proportional step can fall short: step until it fits.
      for (let step = 0; step < 6; step += 1) {
        const { scrollWidth, clientWidth } = logoText;
        if (scrollWidth - clientWidth <= 1 || clientWidth === 0) return;
        const size = parseFloat(getComputedStyle(logoText).fontSize);
        if (size <= 10) return;
        logoText.style.fontSize = `${Math.max(10, Math.floor(size * (clientWidth / scrollWidth) * 0.98 * 10) / 10)}px`;
      }
    };
    fitLogo();
    document.fonts?.ready.then(fitLogo);
    if ('ResizeObserver' in window && logoText.parentElement) {
      let width = 0;
      const logoObserver = new ResizeObserver(([entry]) => {
        const next = Math.round(entry.contentRect.width);
        if (next !== width) {
          width = next;
          fitLogo();
        }
      });
      logoObserver.observe(logoText.parentElement);
      observers.push(logoObserver);
    }
  }
}

initHeader();
document.addEventListener('shopify:section:load', (event) => {
  if (event.target instanceof Element && event.target.querySelector('[data-header]')) initHeader();
});
})();
