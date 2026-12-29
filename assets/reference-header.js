(() => {
  const init = (root) => {
    if (root.dataset.ready) return;
    root.dataset.ready = 'true';
    const nav = root.querySelector('.rh-menu');
    const drawer = root.querySelector('header-drawer');
    const sticky = root.closest('sticky-header');
    const panels = [...root.querySelectorAll('.rh-panel[id]')];
    // Auto-wire any mega menu panel to its matching nav item if not already linked in Liquid.
    panels.forEach(panel => {
      if (root.querySelector(`[data-rh-trigger][aria-controls="${panel.id}"]`)) return;
      const target = (panel.dataset.rhTarget || '').trim().toLowerCase();
      const pos = panel.dataset.rhPosition || '';
      const navItems = [...root.querySelectorAll('.rh-menu li[data-rh-nav-pos]')];
      let li = target ? navItems.find(el => (el.dataset.rhNavTitle || '').trim().toLowerCase() === target) : null;
      if (!li && pos && pos !== '0') li = navItems.find(el => el.dataset.rhNavPos === pos);
      const link = li?.querySelector(':scope > a.header__menu-item, :scope > header-menu > details > summary.header__menu-item');
      if (link) {
        link.setAttribute('data-rh-trigger', panel.id.replace(/^RhPanel-/, ''));
        link.setAttribute('aria-controls', panel.id);
        link.setAttribute('aria-expanded', 'false');
      }
    });
    const triggers = [...root.querySelectorAll('[data-rh-trigger]')];
    const basic = [...root.querySelectorAll('.rh-menu header-menu > details')];
    let active;
    let opener;
    let timer;

    function selectTab(panel, id) {
      panel.querySelectorAll('[data-rh-tab]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.rhTab === id));
      });
      panel.querySelectorAll('[data-rh-pane]').forEach(pane => {
        pane.hidden = pane.dataset.rhPane !== id;
      });
    }

    // Keep the cards stacked independently of the design and price column.
    const cardSizes = new ResizeObserver(entries => {
      entries.forEach(({ target }) => {
        if (target.offsetHeight) {
          target.parentElement.style.setProperty('--rh-promo-height', target.offsetHeight + 'px');
        }
      });
    });
    root.querySelectorAll('.rh-promo').forEach(card => cardSizes.observe(card));
    root.addEventListener('shopify:section:unload', () => cardSizes.disconnect());

    panels.forEach(panel => {
      const tabs = [...panel.querySelectorAll('[data-rh-tab]')];
      if (tabs.length) selectTab(panel, tabs[0].dataset.rhTab);
      tabs.forEach(button => {
        const select = () => selectTab(panel, button.dataset.rhTab);
        button.addEventListener('click', select);
        button.addEventListener('pointerenter', event => {
          if (event.pointerType === 'mouse') select();
        });
      });
    });

    function close(restore = false) {
      clearTimeout(timer);
      if (!active) return;
      const mobile = active.hasAttribute('data-rh-drawer-panel');
      const panel = active;
      active = null;
      panel.hidden = true;
      panel.removeAttribute('data-rh-drawer-panel');
      opener.setAttribute('aria-expanded', 'false');
      if (sticky) sticky.preventHide = false;
      if (mobile) {
        removeTrapFocus();
        if (drawer.querySelector('details').open) trapFocus(drawer, opener);
      } else if (restore) {
        opener.focus();
      }
    }

    function open(trigger, focus = false) {
      clearTimeout(timer);
      const panel = panels.find(p => p.id === trigger.getAttribute('aria-controls'));
      if (!panel) return;
      if (panel !== active) {
        close();
        basic.forEach(details => { details.open = false; });
        active = panel;
        opener = trigger;
        trigger.setAttribute('aria-expanded', 'true');
        panel.hidden = false;
        if (sticky) sticky.preventHide = true;
      }
      if (drawer?.contains(trigger)) {
        panel.setAttribute('data-rh-drawer-panel', '');
        panel.removeAttribute('data-rh-positioned');
        panel.style.left = '';
        trapFocus(panel, panel.querySelector('[data-rh-back]'));
      } else {
        if (panel.classList.contains('rh-panel--compact')) {
          const header = root.querySelector('.rh-header');
          if (header) {
            const hRect = header.getBoundingClientRect();
            const tRect = trigger.getBoundingClientRect();
            const pWidth = panel.offsetWidth || 760;
            const idealLeft = (tRect.left - hRect.left) + (tRect.width / 2) - (pWidth / 2);
            const maxLeft = Math.max(16, hRect.width - pWidth - 16);
            const clampedLeft = Math.max(16, Math.min(idealLeft, maxLeft));
            panel.style.left = `${Math.round(clampedLeft)}px`;
            panel.setAttribute('data-rh-positioned', 'true');
          }
        }
        if (focus) panel.focus();
      }
    }

    function leave(event) {
      if (event.pointerType !== 'mouse' || !active || active.contains(document.activeElement)) return;
      clearTimeout(timer);
      timer = setTimeout(() => close(), 160);
    }

    triggers.forEach(trigger => {
      trigger.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (opener === trigger && active) close(true);
        else open(trigger, event.detail === 0);
      });
      trigger.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown' || event.key === ' ') {
          event.preventDefault();
          open(trigger, true);
        }
      });
      if (nav?.dataset.hover === 'true' && nav.contains(trigger)) {
        trigger.addEventListener('pointerenter', event => {
          if (event.pointerType === 'mouse') open(trigger);
        });
        trigger.addEventListener('pointerleave', leave);
      }
    });

    panels.forEach(panel => {
      panel.querySelector('[data-rh-back]').addEventListener('click', () => close(true));
      panel.addEventListener('pointerenter', () => clearTimeout(timer));
      panel.addEventListener('pointerleave', event => {
        if (nav?.dataset.hover === 'true' && !panel.hasAttribute('data-rh-drawer-panel')) leave(event);
      });
    });

    basic.forEach(details => {
      details.addEventListener('toggle', () => {
        details.querySelector('summary').setAttribute('aria-expanded', String(details.open));
        if (details.open) {
          close();
          basic.forEach(other => { if (other !== details) other.open = false; });
        }
        if (sticky) sticky.preventHide = !!active || basic.some(item => item.open);
      });
      if (nav.dataset.hover === 'true') {
        details.addEventListener('pointerenter', event => {
          if (event.pointerType !== 'mouse') return;
          clearTimeout(timer);
          details.open = true;
        });
        details.addEventListener('pointerleave', event => {
          if (event.pointerType === 'mouse' && !details.matches(':focus-within')) {
            timer = setTimeout(() => { details.open = false; }, 160);
          }
        });
      }
    });

    root.addEventListener('keydown', event => {
      if (event.key === 'Escape' && active) {
        event.preventDefault();
        if (active.hasAttribute('data-rh-drawer-panel')) {
          opener.addEventListener('keyup', release => release.stopPropagation(), { once: true });
        }
        close(true);
      } else if (event.key === 'Tab' && active && !active.hasAttribute('data-rh-drawer-panel')) {
        if (event.target === opener && !event.shiftKey) {
          event.preventDefault();
          active.focus();
        } else if (event.target === active && event.shiftKey) {
          event.preventDefault();
          opener.focus();
        }
      }
    });
    root.addEventListener('focusout', event => {
      if (active && event.relatedTarget !== opener && !active.contains(event.relatedTarget)) close();
    });
    root.addEventListener('pointerdown', event => {
      if (active && !active.contains(event.target) && !opener.contains(event.target)) close();
    });
    drawer?.querySelector('details')?.addEventListener('toggle', event => {
      if (!event.target.open && active?.hasAttribute('data-rh-drawer-panel')) close();
    });
    root.addEventListener('shopify:block:select', event => {
      const panel = event.target.closest('.rh-panel[id]');
      if (!panel) return;
      const trigger = triggers.find(t => t.getAttribute('aria-controls') === panel.id && t.offsetWidth);
      if (!trigger) return;
      if (drawer?.contains(trigger) && !drawer.querySelector('details').open) {
        drawer.querySelector('summary').click();
      }
      open(trigger);
      const tab = event.target.closest('[data-rh-pane]')?.dataset.rhPane ||
        event.target.closest('.rh-tab')?.querySelector('[data-rh-tab]')?.dataset.rhTab;
      if (tab) selectTab(panel, tab);
    });
    root.addEventListener('shopify:block:deselect', () => close());
    root.addEventListener('rh:close', () => close());
  };

  const scan = () => document.querySelectorAll('[data-reference-header]').forEach(init);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
  else scan();
  document.addEventListener('shopify:section:load', scan);
  document.addEventListener('pointerdown', event => {
    document.querySelectorAll('[data-reference-header]').forEach(root => {
      if (!root.contains(event.target)) root.dispatchEvent(new Event('rh:close'));
    });
    document.querySelectorAll('.rh-menu details[open]').forEach(details => {
      if (!details.contains(event.target)) details.open = false;
    });
  });
  window.addEventListener('resize', () => {
    document.querySelectorAll('[data-reference-header]').forEach(root => {
      if (root.querySelector('[data-rh-trigger][aria-expanded="true"]')?.offsetWidth === 0) {
        root.dispatchEvent(new Event('rh:close'));
      }
    });
  });
})();
