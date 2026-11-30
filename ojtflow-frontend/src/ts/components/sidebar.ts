
/* src/ts/components/sidebar.ts */

import {
  getNavigationItems,
  getPortalSectionLabel,
  logoutNavigationItem
} from '../core/navigation.config';

import {
  clearSession,
  getSession
} from '../core/session';

import type { Portal } from '../types/user.types';

import {
  escapeHtml,
  icon
} from '../utils/dom';

/* ========================================
   SIDEBAR CONFIGURATION
======================================== */

const LOGIN_ROUTES: Record<Portal, string> = {
  student: '/pages/auth/student-login.html',
  coordinator: '/pages/auth/coordinator-login.html',
  supervisor: '/pages/auth/supervisor-login.html'
};

const PORTAL_LABELS: Record<Portal, string> = {
  student: 'STUDENT PORTAL',
  coordinator: 'OJT COORDINATOR PORTAL',
  supervisor: 'SUPERVISOR PORTAL'
};

/* ========================================
   HELPER — LOGOUT
======================================== */

function handleLogout(portal: Portal): void {
  clearSession();

  window.location.replace(LOGIN_ROUTES[portal]);
}

/* ========================================
   RENDER — BRAND BLOCK
======================================== */

function renderBrand(portal: Portal): string {
  return `
    <div class="sidebar-brand">

      <img
        class="sidebar-brand__logo"
        src="/assets/images/unisphere-logo.svg"
        alt="UNISphere logo"
        width="42"
        height="42"
      />

      <div class="sidebar-brand__details">

        <p class="sidebar-brand__name">
          UNISphere
        </p>

        <p class="sidebar-brand__portal">
          ${PORTAL_LABELS[portal]}
        </p>

      </div>

    </div>
  `;
}

/* ========================================
   RENDER — NAVIGATION
======================================== */

function renderNavigation(
  portal: Portal,
  currentPage: string
): string {
  const items = getNavigationItems(portal);

  const links = items.map(item => {
    const isActive = currentPage === item.pageKey;

    return `
      <li class="sidebar-nav-item">

        
          <a
          href="${escapeHtml(item.href)}"
          class="sidebar-nav-link${isActive
            ? ' sidebar-nav-link--active'
            : ''}"
          title="${escapeHtml(item.label)}"
          ${isActive ? 'aria-current="page"' : ''}
          data-page-key="${escapeHtml(item.pageKey)}"
        >
        

          ${icon(item.icon, 'icon--20')}

          <span class="sidebar-nav-link__label">
            ${escapeHtml(item.label)}
          </span>

        </a>

      </li>
    `;
  }).join('');

  return `
    <nav
      class="sidebar-navigation"
      aria-label="Main navigation"
    >

      <p class="sidebar-section-label">
        ${getPortalSectionLabel(portal)}
      </p>

      <ul class="sidebar-nav-list">
        ${links}
      </ul>

    </nav>
  `;
}

/* ========================================
   RENDER — LOGOUT BUTTON
======================================== */

function renderLogout(): string {
  return `
    <button
      type="button"
      class="sidebar-logout"
      data-js-sidebar-logout
    >

      ${icon(logoutNavigationItem.icon, 'icon--20')}

      <span>
        ${escapeHtml(logoutNavigationItem.label)}
      </span>

    </button>
  `;
}

/* ========================================
   SIDEBAR INITIALIZATION
======================================== */

export function renderSidebar(
  container: HTMLElement
): void {
  const portalValue = document.body.dataset.portal;

  if (
    portalValue !== 'student' &&
    portalValue !== 'coordinator' &&
    portalValue !== 'supervisor'
  ) {
    console.error(
      'Sidebar initialization failed: invalid data-portal.'
    );

    return;
  }

  const portal: Portal = portalValue;

  const session = getSession();

  if (!session || session.user.portal !== portal) {
    console.error(
      'Sidebar initialization failed: invalid user session.'
    );

    return;
  }

  const currentPage =
    document.body.dataset.page || '';

  const bottomContent = renderLogout();

  container.innerHTML = `
    <div class="sidebar-mobile-heading">
      ${renderBrand(portal)}
      <button
        type="button"
        class="sidebar-mobile-close"
        data-js-mobile-nav-close
        aria-label="Close navigation menu"
      >
        <span class="icon" aria-hidden="true">close</span>
      </button>
    </div>

    ${renderNavigation(portal, currentPage)}

    <div class="sidebar-bottom">
      ${bottomContent}
    </div>
  `;

  const logoutButton =
    container.querySelector<HTMLButtonElement>(
      '[data-js-sidebar-logout]'
    );

  logoutButton?.addEventListener('click', () => {
    handleLogout(portal);
  });
}


/* ========================================
   UNIVERSAL MOBILE NAVIGATION DRAWER
======================================== */

let mobileNavigationInitialized = false;

export function initMobileNavigation(
  sidebar: HTMLElement,
  topbar: HTMLElement
): void {
  if (mobileNavigationInitialized) return;
  mobileNavigationInitialized = true;

  const menuButton = topbar.querySelector<HTMLButtonElement>(
    '[data-js-mobile-nav-toggle]'
  );
  if (!menuButton) {
    console.warn('Mobile navigation toggle was not found in the shared topbar.');
    return;
  }

  // A single shared overlay is used by every portal page.
  let overlay = document.querySelector<HTMLButtonElement>(
    '[data-js-mobile-nav-overlay]'
  );
  if (!overlay) {
    overlay = document.createElement('button');
    overlay.type = 'button';
    overlay.className = 'mobile-nav-overlay';
    overlay.dataset.jsMobileNavOverlay = '';
    overlay.setAttribute('aria-label', 'Close navigation menu');
    overlay.tabIndex = -1;
    document.body.appendChild(overlay);
  }

  const closeButton = sidebar.querySelector<HTMLButtonElement>(
    '[data-js-mobile-nav-close]'
  );
  const navLinks = Array.from(
    sidebar.querySelectorAll<HTMLAnchorElement>('.sidebar-nav-link')
  );
  const appMain = document.querySelector<HTMLElement>('.app-main');
  const desktopQuery = window.matchMedia('(min-width: 768px)');
  let previousMainOverflow = '';

  sidebar.id = sidebar.id || 'sidebar';
  menuButton.setAttribute('aria-controls', sidebar.id);
  menuButton.setAttribute('aria-expanded', 'false');
  sidebar.setAttribute('aria-label', 'Portal navigation');
  sidebar.setAttribute('tabindex', '-1');
  sidebar.setAttribute('aria-hidden', String(!desktopQuery.matches));

  const setOpen = (open: boolean, returnFocus = true): void => {
    if (desktopQuery.matches) open = false;

    sidebar.classList.toggle('is-mobile-nav-open', open);
    overlay!.classList.toggle('is-visible', open);
    document.body.classList.toggle('mobile-nav-is-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    menuButton.querySelector('.icon')!.textContent = open ? 'close' : 'menu';
    sidebar.setAttribute('aria-hidden', String(!open));

    if (appMain) {
      if (open) {
        previousMainOverflow = appMain.style.overflow;
        appMain.style.overflow = 'hidden';
      } else {
        appMain.style.overflow = previousMainOverflow;
      }
    }

    if (open) {
      window.requestAnimationFrame(() => {
        (closeButton || navLinks[0] || sidebar).focus();
      });
    } else if (returnFocus && !desktopQuery.matches) {
      menuButton.focus();
    }
  };

  menuButton.addEventListener('click', () => {
    const isOpen = menuButton.getAttribute('aria-expanded') === 'true';
    setOpen(!isOpen, false);
  });

  closeButton?.addEventListener('click', () => setOpen(false));
  overlay.addEventListener('click', () => setOpen(false));

  document.addEventListener('pointerdown', event => {
    if (menuButton.getAttribute('aria-expanded') !== 'true') return;
    const target = event.target;
    if (target instanceof Node && !sidebar.contains(target) && !menuButton.contains(target)) {
      setOpen(false, false);
    }
  });

  navLinks.forEach(link => {
    link.addEventListener('click', () => setOpen(false, false));
  });

  sidebar.querySelector<HTMLButtonElement>(
    '[data-js-sidebar-logout]'
  )?.addEventListener('click', () => setOpen(false, false));

  document.addEventListener('keydown', event => {
    if (menuButton.getAttribute('aria-expanded') !== 'true') return;

    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      return;
    }

    // Keep keyboard focus inside the drawer while it is open.
    if (event.key === 'Tab') {
      const focusable = Array.from(
        sidebar.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter(element => element.offsetParent !== null);

      if (!focusable.length) {
        event.preventDefault();
        sidebar.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  const handleBreakpointChange = (event: MediaQueryListEvent): void => {
    if (event.matches) setOpen(false, false);
    sidebar.setAttribute('aria-hidden', event.matches ? 'false' : String(menuButton.getAttribute('aria-expanded') !== 'true'));
  };

  if (typeof desktopQuery.addEventListener === 'function') {
    desktopQuery.addEventListener('change', handleBreakpointChange);
  } else {
    desktopQuery.addListener(handleBreakpointChange);
  }
}
