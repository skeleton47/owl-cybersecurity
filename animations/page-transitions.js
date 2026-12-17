/**
 * Seamless Soft-Navigation Router (PJAX) + Hover Prefetch + Cyber Progress Bar.
 * Keeps the 3D Owl WebGL scene, sidebar, and user session 100% alive across
 * workspace page transitions without flash or reload.
 */

const prefetchedDocs = new Map();
let isNavigating = false;

function isInternalHtmlLink(anchor) {
  if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return false;
  const href = anchor.getAttribute('href');
  if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
    return false;
  }
  try {
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin) return false;
    if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) {
      return false;
    }
    return url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  } catch {
    return false;
  }
}

async function fetchPageHtml(url) {
  if (prefetchedDocs.has(url)) {
    return prefetchedDocs.get(url);
  }
  const promise = fetch(url, { credentials: 'same-origin' }).then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  });
  prefetchedDocs.set(url, promise);
  return promise;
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

function staggerMainSections(main) {
  if (!main) return;
  Array.from(main.children).forEach((child, idx) => {
    if (idx < 6) {
      child.classList.remove('owl-section-enter');
      void child.offsetWidth;
      child.classList.add('owl-section-enter');
      child.style.animationDelay = `${idx * 40}ms`;
    }
  });
}

async function navigateSoft(targetUrl, { push = true } = {}) {
  if (isNavigating) return;
  isNavigating = true;

  const bar = ensureProgressBar();
  bar.classList.remove('is-done');
  bar.classList.add('is-active');

  const currentMain = document.querySelector('main');
  const currentHasShell = Boolean(document.getElementById('app-sidebar'));

  try {
    // Run exit fade concurrently with fetch
    if (currentMain) {
      currentMain.classList.remove('owl-main-entering');
      currentMain.classList.add('owl-main-leaving');
    }

    const [html] = await Promise.all([
      fetchPageHtml(targetUrl),
      new Promise((r) => setTimeout(r, 145)),
    ]);

    const doc = new DOMParser().parseFromString(html, 'text/html');
    const nextHasShell = Boolean(doc.getElementById('app-sidebar-mount'));
    const nextMain = doc.querySelector('main');
    const nextModuleScript = doc.querySelector('script[type="module"][src*="scripts/pages/"]');

    // Only soft-swap when staying inside the persistent App Shell workspace
    if (!currentHasShell || !nextHasShell || !currentMain || !nextMain || !nextModuleScript) {
      window.location.href = targetUrl;
      return;
    }

    // Run previous page teardown cleanup (stops audio, clears stale listeners)
    if (typeof window.__owlPageCleanup === 'function') {
      try {
        window.__owlPageCleanup();
      } catch {
        // ignore cleanup error
      }
      window.__owlPageCleanup = null;
    }

    // Close mobile sidebar drawer if open
    window.__owlToggleSidebar?.(false);

    // Update URL & document title
    if (push) {
      window.history.pushState({ owlUrl: targetUrl }, '', targetUrl);
    }
    if (doc.title) {
      document.title = doc.title;
    }

    // Swap <main> classes & content cleanly
    currentMain.className = nextMain.className;
    currentMain.classList.add('owl-main-stage');
    currentMain.innerHTML = nextMain.innerHTML;

    window.scrollTo({ top: 0, behavior: 'instant' });

    // Resolve and mount target page ES module controller
    const resolvedModuleUrl = new URL(nextModuleScript.getAttribute('src'), targetUrl).href;
    window.__owlSkipAutoMount = true;
    let mod;
    try {
      mod = await import(resolvedModuleUrl);
    } finally {
      window.__owlSkipAutoMount = false;
    }
    if (typeof mod?.mountPage === 'function') {
      mod.mountPage();
    }

    // Trigger smooth RTL entrance animation
    currentMain.classList.remove('owl-main-leaving');
    void currentMain.offsetWidth;
    currentMain.classList.add('owl-main-entering');
    staggerMainSections(currentMain);

    bar.classList.remove('is-active');
    bar.classList.add('is-done');
  } catch (err) {
    console.warn('[OWL Transition] fallback to full navigation:', err);
    // Graceful fallback to standard navigation if anything fails
    window.location.href = targetUrl;
  } finally {
    isNavigating = false;
  }
}

export function registerPageCleanup(fn) {
  window.__owlPageCleanup = fn;
}

export function initPageTransitions() {
  if (window.__owlTransitionsInit) return;
  window.__owlTransitionsInit = true;

  const main = document.querySelector('main');
  if (main) {
    main.classList.add('owl-main-stage', 'owl-main-entering');
    staggerMainSections(main);
  }

  // Prefetch on hover/focus so target HTML is cached before click
  document.addEventListener(
    'pointerenter',
    (e) => {
      const anchor = e.target?.closest?.('a');
      if (anchor && isInternalHtmlLink(anchor)) {
        fetchPageHtml(anchor.href).catch(() => {});
      }
    },
    true
  );

  // Intercept internal link clicks for seamless transitions
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    const anchor = e.target?.closest?.('a');
    if (!anchor || !isInternalHtmlLink(anchor)) return;

    const targetUrl = anchor.href;
    if (targetUrl === window.location.href) {
      e.preventDefault();
      return;
    }

    const inWorkspace = Boolean(document.getElementById('app-sidebar'));
    const pointsToWorkspace =
      targetUrl.includes('/pages/') &&
      !targetUrl.endsWith('/auth.html') &&
      inWorkspace;

    if (pointsToWorkspace) {
      e.preventDefault();
      navigateSoft(targetUrl, { push: true });
      return;
    }

    // Cross-shell (Homepage <-> Auth <-> Dashboard): smooth fade exit before navigation
    const bar = ensureProgressBar();
    bar.classList.remove('is-done');
    bar.classList.add('is-active');
    if (main) {
      e.preventDefault();
      main.classList.add('owl-main-leaving');
      setTimeout(() => {
        window.location.href = targetUrl;
      }, 145);
    }
  });

  // Support browser Back/Forward buttons cleanly
  window.addEventListener('popstate', () => {
    if (document.getElementById('app-sidebar') && window.location.pathname.includes('/pages/') && !window.location.pathname.endsWith('/auth.html')) {
      navigateSoft(window.location.href, { push: false });
    }
  });

  window.addEventListener('pageshow', () => {
    const bar = document.getElementById('owl-route-bar');
    if (bar) {
      bar.classList.remove('is-active');
      bar.classList.add('is-done');
    }
    const m = document.querySelector('main');
    if (m) m.classList.remove('owl-main-leaving');
  });
}
