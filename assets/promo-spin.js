/**
 * Promo popup, "Spin to win" style (sections/promo-popup.liquid). Loaded
 * only in that style.
 *
 * The shopper signs up with the popup's newsletter form first. Shopify
 * reloads the page with #Newsletter-popup and a success message, and
 * promo-popup.js reopens the popup; the Spin button then shows. A theme
 * can't create discounts, so the prize is a weighted random pick over the
 * merchant's prize blocks, made here. The result is remembered in
 * localStorage, so a refresh shows the same prize instead of a new spin.
 * In the theme editor the wheel can be spun again and nothing is stored.
 */
// Function scope: every section or snippet that needs this file includes
// it, so it can run more than once on a page; top-level class and const
// declarations would throw "already been declared" on the second copy.
(() => {
const SPIN_READY_KEY = 'drs:spin-ready';
const SPIN_RESULT_KEY = 'drs:spin-result';
const SPIN_TURNS = 5;
// Matches the transition in component-promo-spin.css, plus some slack.
const SPIN_FALLBACK_MS = 6000;

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Storage blocked: a refresh asks to sign up or spin again. */
  }
}

class PromoSpin extends HTMLElement {
  connectedCallback() {
    this.dialog = this.closest('dialog');
    if (!this.dialog) return;
    this.wheel = this.dialog.querySelector('[data-spin-wheel]');
    this.slices = Array.from(this.dialog.querySelectorAll('[data-prize]'));
    this.form = this.querySelector('form');
    this.readyBox = this.querySelector('[data-spin-ready]');
    this.button = this.querySelector('[data-spin-button]');
    this.buttonLabel = this.button.textContent;
    this.message = this.querySelector('[data-spin-message]');
    this.resultBox = this.querySelector('[data-spin-result]');
    this.codeEl = this.querySelector('[data-spin-code]');
    this.copyStatus = this.querySelector('[data-spin-copy-status]');
    this.angle = 0;
    this.spinning = false;
    this.designMode = Boolean(window.Shopify && window.Shopify.designMode);

    this.button.addEventListener('click', () => this.spin());
    this.querySelector('[data-spin-copy]').addEventListener('click', () => this.copy());

    if (this.designMode) {
      // Let the merchant try the wheel without signing up.
      this.readyBox.hidden = false;
      return;
    }

    const saved = this.savedResult();
    if (saved !== null) {
      this.showResult(saved, false);
      return;
    }
    // The success message is only rendered on the page Shopify returns to
    // after the signup; remember it for refreshes.
    if (this.querySelector('.newsletter-form__status[role="status"]')) writeStorage(SPIN_READY_KEY, '1');
    if (readStorage(SPIN_READY_KEY) === '1') this.makeReady();
  }

  /** Signed up: swap the form for the Spin button. */
  makeReady() {
    if (this.form) this.form.hidden = true;
    this.readyBox.hidden = false;
    // promo-popup.js opened the dialog already when returning from the signup.
    if (!this.dialog.open) return;
    this.button.focus();
    // Going to the #Newsletter-popup fragment when the page finishes loading
    // moves focus back to the body; put it on Spin again.
    if (document.readyState !== 'complete') {
      window.addEventListener(
        'load',
        () => {
          if (this.dialog.open && !this.dialog.contains(document.activeElement)) this.button.focus();
        },
        { once: true },
      );
    }
  }

  /** Index of the stored prize, or null when there is none or it no longer matches the blocks. */
  savedResult() {
    try {
      const saved = JSON.parse(readStorage(SPIN_RESULT_KEY) || 'null');
      if (!saved) return null;
      const slice = this.slices[saved.index];
      if (!slice || slice.dataset.code !== saved.code || slice.dataset.label !== saved.label) return null;
      return saved.index;
    } catch {
      return null;
    }
  }

  /** Weighted random pick; a weight of 0 never wins unless every weight is 0. */
  pick() {
    let weights = this.slices.map((slice) => Math.max(0, Number(slice.dataset.weight) || 0));
    let total = weights.reduce((sum, weight) => sum + weight, 0);
    if (total === 0) {
      weights = weights.map(() => 1);
      total = weights.length;
    }
    let roll = Math.random() * total;
    for (let index = 0; index < weights.length; index += 1) {
      roll -= weights[index];
      if (roll < 0) return index;
    }
    return weights.length - 1;
  }

  /** Total rotation that brings slice `index` under the pointer at the top. */
  targetAngle(index, extraTurns) {
    const step = 360 / this.slices.length;
    // Land somewhere inside the slice, not always on its middle.
    const jitter = (Math.random() - 0.5) * step * 0.7;
    const wanted = (((-index * step + jitter) % 360) + 360) % 360;
    const current = ((this.angle % 360) + 360) % 360;
    const delta = (((wanted - current) % 360) + 360) % 360;
    return this.angle + extraTurns * 360 + delta;
  }

  setAngle(angle, animate) {
    this.angle = angle;
    this.wheel.classList.toggle('is-spinning', animate);
    this.wheel.style.transform = `rotate(${angle}deg)`;
  }

  spin() {
    if (this.spinning || this.button.getAttribute('aria-disabled') === 'true') return;
    const index = this.pick();
    const label = this.slices[index].dataset.label;
    const code = this.slices[index].dataset.code;
    // Stored before the wheel turns, so a refresh mid-spin can't spin again.
    if (!this.designMode) writeStorage(SPIN_RESULT_KEY, JSON.stringify({ index, code, label }));

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.a11yMotion === 'reduce';
    if (reduceMotion) {
      this.setAngle(this.targetAngle(index, 0), false);
      this.showResult(index, true);
      return;
    }

    this.spinning = true;
    this.button.setAttribute('aria-disabled', 'true');
    this.button.textContent = this.dataset.spinning;
    this.setAngle(this.targetAngle(index, SPIN_TURNS), true);

    const done = () => {
      if (!this.spinning) return;
      this.spinning = false;
      window.clearTimeout(fallback);
      this.wheel.removeEventListener('transitionend', onEnd);
      this.wheel.classList.remove('is-spinning');
      this.button.removeAttribute('aria-disabled');
      this.button.textContent = this.buttonLabel;
      this.showResult(index, true);
    };
    const onEnd = (event) => {
      if (event.target === this.wheel && event.propertyName === 'transform') done();
    };
    const fallback = window.setTimeout(done, SPIN_FALLBACK_MS);
    this.wheel.addEventListener('transitionend', onEnd);
  }

  /** Shows the prize. `announce` moves focus to it (after a spin, not on a restore). */
  showResult(index, announce) {
    const slice = this.slices[index];
    const code = slice.dataset.code;
    if (!announce) this.setAngle(this.targetAngle(index, 0), false);
    if (!this.designMode) {
      if (this.form) this.form.hidden = true;
      this.readyBox.hidden = true;
    }

    this.message.textContent = code
      ? this.dataset.won.replace('[prize]', slice.dataset.label).replace('[code]', code)
      : this.dataset.lost;
    this.resultBox.hidden = !code;
    if (code) {
      this.codeEl.textContent = code;
      const root = this.dataset.root.endsWith('/') ? this.dataset.root : `${this.dataset.root}/`;
      this.querySelector('[data-spin-apply]').href =
        `${root}discount/${encodeURIComponent(code)}?redirect=${encodeURIComponent(this.dataset.cart)}`;
    }
    if (!announce || this.designMode) return;
    const copyButton = this.querySelector('[data-spin-copy]');
    (code ? copyButton : this.message).focus();
  }

  async copy() {
    const code = this.codeEl.textContent;
    let text = this.dataset.copied;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // No clipboard access: select the code so it can be copied by hand.
      const range = document.createRange();
      range.selectNodeContents(this.codeEl);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      text = this.dataset.copyFailed;
    }
    // Clear first so the same message is announced again on a second copy.
    this.copyStatus.textContent = '';
    window.setTimeout(() => {
      this.copyStatus.textContent = text;
    }, 100);
  }
}

if (!customElements.get('promo-spin')) customElements.define('promo-spin', PromoSpin);
})();
