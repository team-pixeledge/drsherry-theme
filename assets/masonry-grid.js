/**
 * Masonry layout for the collection grid (Collection section > Product
 * layout > Masonry) in browsers without native masonry (display: grid-lanes).
 * The grid gets small fixed rows and each item spans as many as its height
 * needs, so cards pack under the shortest one above instead of waiting for
 * the tallest card in the row. Items stay in the DOM in product order, so
 * keyboard and screen reader order is unchanged. Without this script the grid
 * is a plain top-aligned grid. Re-measures when cards resize, when "Load more"
 * appends cards, and when the shopper switches between grid / large / list.
 *
 * sections/collection.liquid inlines this file straight after the grid, so
 * the cards are packed before the first paint. The block keeps its names out
 * of the global scope, so running it twice (theme editor) is harmless.
 */
{
  const ROW = 2; // px; must match grid-auto-rows in .product-grid.is-packed

  class MasonryGrid extends HTMLElement {
    connectedCallback() {
      if (CSS.supports('display', 'grid-lanes')) return;
      this.grid = this.querySelector('.product-grid');
      if (!this.grid) return;

      this.schedule = () => {
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(() => this.pack());
      };

      // Card heights follow their width (image aspect ratio), so a resize of
      // any item, or of the grid itself (breakpoints change the gap), repacks.
      this.resize = new ResizeObserver(this.schedule);
      this.resize.observe(this.grid);
      [...this.grid.children].forEach((item) => this.resize.observe(item));

      this.added = new MutationObserver((records) => {
        records.forEach((record) =>
          record.addedNodes.forEach((node) => {
            if (node instanceof HTMLElement) this.resize.observe(node);
          })
        );
        this.schedule();
      });
      this.added.observe(this.grid, { childList: true });

      this.view = new MutationObserver(this.schedule);
      this.view.observe(document.documentElement, { attributes: true, attributeFilter: ['data-collection-view'] });

      this.pack();
    }

    disconnectedCallback() {
      this.resize?.disconnect();
      this.added?.disconnect();
      this.view?.disconnect();
      cancelAnimationFrame(this.frame);
    }

    pack() {
      const grid = this.grid;
      const items = [...grid.children].filter((item) => item instanceof HTMLElement);

      // The real row gap and column count come from the plain grid.
      grid.classList.remove('is-packed');
      items.forEach((item) => item.style.removeProperty('grid-row-end'));
      const style = getComputedStyle(grid);
      const gap = parseFloat(style.rowGap) || 0;
      const columns = style.gridTemplateColumns.split(' ').filter(Boolean).length;
      if (columns < 2) return;

      // Read every height first, then write, so the browser lays out once.
      const heights = items.map((item) => item.getBoundingClientRect().height);
      items.forEach((item, i) => {
        item.style.gridRowEnd = `span ${Math.max(1, Math.ceil((heights[i] + gap) / ROW))}`;
      });
      grid.classList.add('is-packed');
    }
  }

  if (!customElements.get('masonry-grid')) customElements.define('masonry-grid', MasonryGrid);
}
