import React from 'react';
import ReactDOM from 'react-dom/client';
import { FloatingCard } from './FloatingCard';
import { extractStayFromDOM } from '../lib/scraper';
import { subscribeTripPreferences } from '../lib/tripPreferences';
import { clearSearchBadges, ingestLiveDiscoveredCoords, injectSearchResultsBadges } from './searchResultsInjector';

let currentRoot: ReactDOM.Root | null = null;
let currentMountUrl = '';
let searchObserver: MutationObserver | null = null;
let searchDebounceTimer: number | undefined;
let cardPollInterval: number | undefined;

function unmountHotelCard() {
  const existing = document.getElementById('hop-extension-root');
  if (currentRoot) {
    currentRoot.unmount();
    currentRoot = null;
  }
  if (existing) {
    existing.remove();
  }
  currentMountUrl = '';
}

function mountHotelCard(): boolean {
  const href = window.location.href;
  if (document.getElementById('hop-extension-root') && currentMountUrl === href) return true;

  const stay = extractStayFromDOM();
  if (!stay) return false;

  unmountHotelCard();

  const host = document.createElement('div');
  host.id = 'hop-extension-root';
  host.style.position = 'fixed';
  host.style.bottom = '20px';
  host.style.right = '20px';
  host.style.zIndex = '2147483647';
  document.body.appendChild(host);

  const shadow = host.attachShadow({ mode: 'open' });
  const mountPoint = document.createElement('div');
  shadow.appendChild(mountPoint);

  currentRoot = ReactDOM.createRoot(mountPoint);
  currentMountUrl = href;
  currentRoot.render(
    <React.StrictMode>
      <FloatingCard stay={stay} />
    </React.StrictMode>
  );
  return true;
}

function isSearchResultsPage(url: string): boolean {
  return url.includes('searchresults') || (url.includes('airbnb.') && url.includes('/s/'));
}

function isListingPage(url: string): boolean {
  return url.includes('/hotel/') || url.includes('/rooms/');
}

function cleanupRouteHooks() {
  if (searchObserver) {
    searchObserver.disconnect();
    searchObserver = null;
  }
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = undefined;
  }
  if (cardPollInterval) {
    clearInterval(cardPollInterval);
    cardPollInterval = undefined;
  }
}

function initForCurrentUrl() {
  cleanupRouteHooks();
  const url = window.location.href;

  if (isSearchResultsPage(url)) {
    unmountHotelCard();
    setTimeout(injectSearchResultsBadges, 250);
    searchObserver = new MutationObserver((mutations) => {
      const onlyHop = mutations.every(
        (m) =>
          m.target instanceof Element &&
          (m.target.closest('.hop-result-badge') || m.target.id === 'hop-extension-root')
      );
      if (onlyHop || searchDebounceTimer !== undefined) return;
      searchDebounceTimer = window.setTimeout(() => {
        searchDebounceTimer = undefined;
        injectSearchResultsBadges();
      }, 350);
    });
    const observeTarget = document.body || document.documentElement;
    if (observeTarget) {
      searchObserver.observe(observeTarget, { childList: true, subtree: true });
    }
  } else if (isListingPage(url)) {
    let attempts = 0;
    if (!mountHotelCard()) {
      cardPollInterval = window.setInterval(() => {
        attempts++;
        if (mountHotelCard() || attempts >= 10) {
          clearInterval(cardPollInterval);
          cardPollInterval = undefined;
        }
      }, 900);
    }
  } else {
    unmountHotelCard();
  }
}

// Reaccionar si cambian las preferencias del viaje desde el Popup
subscribeTripPreferences(() => {
  if (isSearchResultsPage(window.location.href)) {
    clearSearchBadges();
    injectSearchResultsBadges();
  }
});

// Escuchar coordenadas descubiertas dinámicamente al ordenar, filtrar o paginar
window.addEventListener('hop-coords-discovered', (event) => {
  if (!isSearchResultsPage(window.location.href)) return;
  const custom = event as CustomEvent<Array<{ id?: string; name?: string; lat: number; lng: number }>>;
  ingestLiveDiscoveredCoords(custom.detail);
  if (searchDebounceTimer === undefined) {
    searchDebounceTimer = window.setTimeout(() => {
      searchDebounceTimer = undefined;
      injectSearchResultsBadges();
    }, 350);
  }
});

// Monitorear cambios de ruta SPA (Airbnb / Booking)
let lastObservedUrl = window.location.href;
initForCurrentUrl();

window.setInterval(() => {
  if (window.location.href !== lastObservedUrl) {
    lastObservedUrl = window.location.href;
    initForCurrentUrl();
  }
}, 1000);
