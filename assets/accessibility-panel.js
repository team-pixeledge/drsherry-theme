/**
 * <accessibility-panel> (snippets/accessibility-panel.liquid): the visitor's
 * presentation preferences. Each one is a data-a11y-* attribute on <html>,
 * styled by assets/accessibility-preferences.css and saved in localStorage
 * (snippets/accessibility-head.liquid re-applies saved ones before the next
 * first paint; keep OPTIONS and STORAGE_KEY in step with it). The page works
 * the same when storage is blocked: preferences then last for this page.
 * Changing "Reduce motion" fires `drs:motion-change` on document, which the
 * slideshow, video and spin wheel scripts listen for.
 */

const STORAGE_KEY = 'drs:a11y-preferences';
const OPTIONS = {
  text: ['lg', 'xl'],
  contrast: ['high'],
  links: ['underline'],
  font: ['readable'],
  motion: ['reduce'],
  focus: ['lg'],
  cursor: ['lg'],
};

/** @returns {Record<string, string> | null} null when storage can't be used. */
function readStored() {
  try {
    const value = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    return value && typeof value === 'object' ? value : {};
  } catch (error) {
    return null;
  }
}

/** @param {Record<string, string>} prefs @returns {boolean} */
function writeStored(prefs) {
  try {
    if (Object.keys(prefs).length) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    else window.localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch (error) {
    return false;
  }
}

class AccessibilityPanel extends HTMLElement {
  connectedCallback() {
    this.root = document.documentElement;
    this.button = this.querySelector('[data-a11y-open]');
    this.dialog = this.querySelector('dialog');
    this.status = this.querySelector('[data-a11y-status]');
    this.radios = [...this.querySelectorAll('[data-a11y-text]')];
    this.switches = [...this.querySelectorAll('[data-a11y-key]')];
    if (!this.button || !this.dialog) return;

    // The head script already applied what's saved: the attributes are the
    // current state.
    this.prefs = {};
    for (const key of Object.keys(OPTIONS)) {
      const value = this.root.getAttribute(`data-a11y-${key}`);
      if (value && OPTIONS[key].includes(value)) this.prefs[key] = value;
    }
    this.syncControls();
    if (readStored() === null) this.showNoStorage();

    this.button.addEventListener('click', () => this.open());
    this.button.addEventListener('pointerenter', () => this.loadPreferenceStyles(), { once: true });
    this.button.addEventListener('focus', () => this.loadPreferenceStyles(), { once: true });
    // Escape hides the tooltip without moving focus (WCAG 1.4.13).
    this.button.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.button.classList.add('is-tooltip-dismissed');
    });
    const restoreTooltip = () => this.button.classList.remove('is-tooltip-dismissed');
    this.button.addEventListener('blur', restoreTooltip);
    this.button.addEventListener('pointerleave', restoreTooltip);

    this.dialog.addEventListener('click', (event) => {
      const target = event.target instanceof Element ? event.target : null;
      // A click on the backdrop lands on the <dialog> itself.
      if (target === this.dialog || target?.closest('[data-a11y-close]')) this.dialog.close();
      else if (target?.closest('[data-a11y-reset]')) this.reset();
    });
    this.dialog.addEventListener('close', () => this.button.focus());
    this.dialog.addEventListener('change', (event) => this.onChange(event));

    // Another tab changed them.
    window.addEventListener('storage', (event) => {
      if (event.key !== STORAGE_KEY) return;
      const stored = readStored() || {};
      for (const key of Object.keys(OPTIONS)) this.apply(key, stored[key] || '');
      this.syncControls();
    });

    this.revealButton();
  }

  /** Shows the button once its stylesheet applies (it's loaded without blocking). */
  revealButton() {
    const link = document.querySelector('link[data-a11y-panel-styles]');
    const show = () => {
      this.button.hidden = false;
    };
    if (!link || link.media === 'all') show();
    else link.addEventListener('load', () => requestAnimationFrame(show), { once: true });
  }

  /** The preference rules load only for visitors who use them. */
  loadPreferenceStyles() {
    if (document.querySelector('link[data-a11y-preferences]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = this.dataset.preferencesUrl;
    link.dataset.a11yPreferences = '';
    document.head.append(link);
  }

  open() {
    this.loadPreferenceStyles();
    this.syncControls();
    this.status.textContent = '';
    if (!this.dialog.open) this.dialog.showModal();
  }

  /** @param {Event} event */
  onChange(event) {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.hasAttribute('data-a11y-text')) {
      this.set('text', input.value);
      const name = input.closest('label')?.textContent.trim() || '';
      this.announce(this.dataset.stateText.replace('[size]', name));
    } else if (input.dataset.a11yKey) {
      this.set(input.dataset.a11yKey, input.checked ? input.value : '');
      const label = document.getElementById(input.getAttribute('aria-labelledby') || '')?.textContent.trim() || '';
      const template = input.checked ? this.dataset.stateOn : this.dataset.stateOff;
      this.announce(template.replace('[option]', label));
    }
  }

  /** @param {string} key @param {string} value '' turns it off. */
  set(key, value) {
    this.loadPreferenceStyles();
    this.apply(key, value);
    if (!writeStored(this.prefs)) this.showNoStorage();
  }

  /** @param {string} key @param {string} value */
  apply(key, value) {
    if (!OPTIONS[key]) return;
    const valid = OPTIONS[key].includes(value);
    const before = this.prefs[key] || '';
    if (valid) {
      this.prefs[key] = value;
      this.root.setAttribute(`data-a11y-${key}`, value);
    } else {
      delete this.prefs[key];
      this.root.removeAttribute(`data-a11y-${key}`);
    }
    if (key === 'motion' && before !== (this.prefs[key] || '')) {
      document.dispatchEvent(new CustomEvent('drs:motion-change', { detail: { reduce: valid } }));
    }
  }

  reset() {
    for (const key of Object.keys(OPTIONS)) this.apply(key, '');
    if (!writeStored(this.prefs)) this.showNoStorage();
    this.syncControls();
    this.announce(this.dataset.stateReset);
  }

  syncControls() {
    for (const radio of this.radios) radio.checked = radio.value === (this.prefs.text || '');
    for (const input of this.switches) input.checked = this.prefs[input.dataset.a11yKey] === input.value;
  }

  showNoStorage() {
    const notice = this.querySelector('[data-a11y-no-storage]');
    if (notice) notice.hidden = false;
  }

  /** @param {string} message */
  announce(message) {
    // Cleared first, so the same message twice is still read.
    this.status.textContent = '';
    window.requestAnimationFrame(() => {
      this.status.textContent = message;
    });
  }
}

if (!customElements.get('accessibility-panel')) customElements.define('accessibility-panel', AccessibilityPanel);
