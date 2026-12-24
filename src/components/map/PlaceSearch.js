// Place search using OpenStreetMap Nominatim.
// A request is sent only when the user presses Enter or clicks the search
// button, never while typing, and at most one request per second.
import L from 'leaflet';
import { ATTRIBUTION_HTML, createRateLimiter, searchPlaces } from './placeSearchCore';

export const PlaceSearchControl = L.Control.extend({
  options: { position: 'topleft', onSelect: null },

  initialize(options) {
    L.setOptions(this, options);
    this._limiter = createRateLimiter();
  },

  onAdd() {
    const container = L.DomUtil.create('div', 'place-search leaflet-bar');
    container.innerHTML =
      '<form class="place-search-form" role="search">' +
      '<input type="text" class="place-search-input" placeholder="Search place, press Enter" aria-label="Search for a place" autocomplete="off">' +
      '<button type="submit" class="place-search-button" title="Search" aria-label="Search">&#128269;</button>' +
      '</form>' +
      '<ul class="place-search-results" hidden></ul>' +
      `<div class="place-search-attribution">${ATTRIBUTION_HTML}</div>`;
    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.disableScrollPropagation(container);

    const form = container.querySelector('form');
    const input = container.querySelector('input');
    const list = container.querySelector('ul');
    // Submit only: no input/keyup handlers, so nothing is sent while typing.
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const query = input.value.trim();
      if (query.length < 2) return;
      this._show(list, [{ message: 'Searching…' }]);
      try {
        const results = await searchPlaces(query, this._limiter);
        this._show(list, results.length ? results : [{ message: 'No places found' }]);
      } catch (e) {
        this._show(list, [{ message: 'Place search is unavailable right now' }]);
      }
    });
    return container;
  },

  _show(list, items) {
    list.innerHTML = '';
    items.forEach((item) => {
      const li = document.createElement('li');
      if (item.message) {
        li.className = 'place-search-message';
        li.textContent = item.message;
      } else {
        li.textContent = item.display_name; // textContent: result text is never parsed as HTML
        li.tabIndex = 0;
        const pick = () => {
          list.hidden = true;
          if (this.options.onSelect) this.options.onSelect(L.latLng(+item.lat, +item.lon), item.display_name);
        };
        li.addEventListener('click', pick);
        li.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
      }
      list.appendChild(li);
    });
    list.hidden = false;
  },
});
