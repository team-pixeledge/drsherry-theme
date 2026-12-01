/**
 * Country/region and language pickers (snippets/localization-form.liquid).
 * They're <details> with submit buttons, so they work without this file; it
 * keeps one open at a time, closes on Escape (focus back on the button) or
 * a click outside, focuses the country search on open and filters the list.
 */

const pickers = () => document.querySelectorAll('[data-localization-picker]');

document.addEventListener(
  'toggle',
  (event) => {
    const picker = event.target;
    if (!(picker instanceof HTMLDetailsElement) || !picker.matches('[data-localization-picker]')) return;
    if (!picker.open) {
      // Closed: the next open starts from the full list.
      const search = picker.querySelector('[data-picker-search]');
      if (search instanceof HTMLInputElement && search.value) {
        search.value = '';
        search.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return;
    }
    pickers().forEach((other) => {
      if (other !== picker) other.removeAttribute('open');
    });
    const search = picker.querySelector('[data-picker-search]');
    if (search instanceof HTMLInputElement && window.matchMedia('(hover: hover) and (pointer: fine)').matches) search.focus();
  },
  true
);

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const picker = event.target instanceof Element && event.target.closest('[data-localization-picker][open]');
  if (!picker) return;
  event.preventDefault();
  picker.removeAttribute('open');
  picker.querySelector('summary')?.focus();
});

document.addEventListener('click', (event) => {
  pickers().forEach((picker) => {
    if (picker.open && event.target instanceof Node && !picker.contains(event.target)) picker.removeAttribute('open');
  });
});

document.addEventListener('input', (event) => {
  const search = event.target;
  if (!(search instanceof HTMLInputElement) || !search.matches('[data-picker-search]')) return;
  const picker = search.closest('[data-localization-picker]');
  if (!picker) return;
  const query = search.value.trim().toLowerCase();
  let shown = 0;
  picker.querySelectorAll('[data-picker-item]').forEach((item) => {
    const match = !query || (item.getAttribute('data-picker-item') || '').includes(query);
    item.toggleAttribute('hidden', !match);
    if (match) shown += 1;
  });
  const empty = picker.querySelector('[data-picker-empty]');
  if (empty) empty.textContent = shown === 0 ? empty.getAttribute('data-picker-empty') || '' : '';
});
