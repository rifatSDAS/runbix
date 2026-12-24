// Place search using OpenStreetMap Nominatim.
// A request is sent only when the user presses Enter or clicks the search
// button, never while typing, and at most one request per second.
import L from 'leaflet';
import { ATTRIBUTION_HTML, createRateLimiter, createToggleState, searchPlaces } from './placeSearchCore';

export const PlaceSearchControl = L.Control.extend({
  options: { position: 'topleft', onSelect: null },

  initialize(options) {
    L.setOptions(this, options);
    this._limiter = createRateLimiter();
  },

  onAdd() {
    const container = L.DomUtil.create('div', 'place-search');
    container.innerHTML =
      '<div class="leaflet-bar place-search-toggle-bar">' +
      '<a class="place-search-toggle" href="#" role="button" title="Search for a place" aria-label="Open place search" aria-expanded="false" aria-controls="place-search-panel"><i class="fas fa-search" aria-hidden="true"></i></a>' +
      '</div>' +
      '<div class="place-search-panel" id="place-search-panel" hidden>' +
      '<form class="place-search-form" role="search">' +
      '<input type="text" class="place-search-input" placeholder="Search place, press Enter" aria-label="Search for a place" autocomplete="off">' +
      '<button type="submit" class="place-search-button" title="Search" aria-label="Search"><i class="fas fa-search" aria-hidden="true"></i></button>' +
      '</form>' +
      '<ul class="place-search-results" hidden></ul>' +
      `<div class="place-search-attribution">${ATTRIBUTION_HTML}</div>` +
      '</div>';
    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.disableScrollPropagation(container);

    const toggle = container.querySelector('.place-search-toggle');
    const panel = container.querySelector('.place-search-panel');
    const onKey = (e) => {
      if (e.key === 'Escape' && this._state.close()) toggle.focus();
    };
    this._state = createToggleState((open) => {
      panel.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close place search' : 'Open place search');
      if (open) {
        document.addEventListener('keydown', onKey);
        container.querySelector('input').focus();
      } else {
        document.removeEventListener('keydown', onKey);
        container.querySelector('ul').hidden = true;
      }
    });
    toggle.addEventListener('click', (e) => {
      e.preventDefault();
      this._state.toggle();
    });
    toggle.addEventListener('keydown', (e) => {
      if (e.key === ' ') { e.preventDefault(); this._state.toggle(); }
    });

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

  // Closes the box if it is open; true means it was open (the caller must
  // then not treat the same map click as a location selection).
  closeIfOpen() {
    return this._state ? this._state.close() : false;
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
          this._state.close();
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
