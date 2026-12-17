/**
 * Smooth Page Transition, Hover Prefetch, and Cyber Progress Indicator.
 * Pairs with CSS @view-transition for native cross-document transitions and
 * graceful smooth enter/leave animations on every browser.
 */

const prefetched = new Set();

function isInternalPageLink(anchor) {
  if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return false;
  const href = anchor.getAttribute('href');
  if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
    return false;
  }
  try {
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin) return false;
    // Ignore same-page hash jumps
    if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function prefetchUrl(url) {
  if (prefetched.has(url)) return;
  prefetched.add(url);
  const link = document.createElement('link');
  link.rel = 'prefetch';
  link.as = 'document';
  link.href = url;
  document.head.appendChild(link);
}

function ensureProgressBar() {
  let bar = document.getElementById('owl-route-bar');
  if (bar) return bar;
  bar = document.createElement('div');
  bar.id = 'owl-route-bar';
  bar.setAttribute('aria-hidden', 'true');
  bar.className = 'owl-route-progress';
  document.body.appendChild(bar);
  return bar;
}

export function initPageTransitions() {
  if (window.__owlTransitionsInit) return;
  window.__owlTransitionsInit = true;

  const main = document.querySelector('main');
  if (main) {
    main.classList.add('owl-main-stage');
    // Stagger direct child sections cleanly on entrance
    Array.from(main.children).forEach((child, idx) => {
      if (idx < 6) {
        child.classList.add('owl-section-enter');
        child.style.animationDelay = `${idx * 45}ms`;
      }
    });
  }

  // Prefetch internal pages on pointer hover for instant transitions
  document.addEventListener(
    'pointerenter',
    (e) => {
      const anchor = e.target?.closest?.('a');
      if (anchor && isInternalPageLink(anchor)) {
        prefetchUrl(anchor.href);
      }
    },
    true
  );

  // Smooth navigation handler with top cyber progress indicator
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const anchor = e.target?.closest?.('a');
    if (!anchor || !isInternalPageLink(anchor)) return;

    const bar = ensureProgressBar();
    bar.classList.remove('is-done');
    bar.classList.add('is-active');

    // If browser supports native cross-document @view-transition, let it handle the native snapshot smoothly
    const supportsCrossDocVT =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('view-transition-name', 'owl-main') &&
      'onpageswap' in window;

    if (supportsCrossDocVT) return;

    // Graceful smooth exit animation fallback
    if (main) {
      e.preventDefault();
      main.classList.add('owl-main-leaving');
      setTimeout(() => {
        window.location.href = anchor.href;
      }, 145);
    }
  });

  // Restore clean state if user navigates via Back/Forward bfcache
  window.addEventListener('pageshow', () => {
    const bar = document.getElementById('owl-route-bar');
    if (bar) {
      bar.classList.remove('is-active');
      bar.classList.add('is-done');
    }
    if (main) {
      main.classList.remove('owl-main-leaving');
    }
  });
}
