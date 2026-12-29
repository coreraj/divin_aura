/* DivineAura Studio — Global Product Card interactions (wishlist, AJAX add-to-bag, price fit) */
(() => {
  if (window.__daGlobalCardInit) return;
  window.__daGlobalCardInit = true;

  let toastEl = null;
  let toastTimer = null;

  const getShopKey = (card) => {
    const shop = card?.dataset.shop || window.Shopify?.shop || 'store';
    return 'divineaura:wishlist:' + shop;
  };

  const getWishlist = (key) => {
    try {
      const ids = JSON.parse(localStorage.getItem(key) || '[]');
      return new Set(Array.isArray(ids) ? ids.map(String) : []);
    } catch (_) {
      return new Set();
    }
  };

  const syncAllWishlists = () => {
    document.querySelectorAll('.da-global-card[data-product-id]').forEach((card) => {
      const btn = card.querySelector('[data-da-global-wishlist]');
      if (!btn) return;
      const ids = getWishlist(getShopKey(card));
      btn.setAttribute('aria-pressed', String(ids.has(String(card.dataset.productId))));
    });
  };

  const notify = (msg) => {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'da-global-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      toastEl.hidden = true;
      document.body.appendChild(toastEl);
    }
    clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.hidden = false;
    toastTimer = setTimeout(() => {
      if (toastEl) toastEl.hidden = true;
    }, 3000);
  };

  const fitPrices = (row) => {
    const children = [...row.children];
    if (!children.length || !row.clientWidth) return;
    children.forEach((el) => el.style.removeProperty('font-size'));
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    const widths = children.reduce((sum, el) => sum + el.getBoundingClientRect().width, 0);
    const available = row.clientWidth - gap * (children.length - 1);
    if (widths <= available || available <= 0) return;
    const scale = available / widths;
    children.forEach((el) => {
      el.style.fontSize = (parseFloat(getComputedStyle(el).fontSize) * scale * 0.98).toFixed(2) + 'px';
    });
  };

  const ro = new ResizeObserver((entries) => {
    entries.forEach((entry) => fitPrices(entry.target));
  });

  const scan = (root = document) => {
    syncAllWishlists();
    root.querySelectorAll('.da-global-card .da-prices').forEach((row) => {
      if (row.dataset.daFitBound) return;
      row.dataset.daFitBound = '1';
      ro.observe(row);
      fitPrices(row);
    });
  };

  document.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-da-global-wishlist]');
    if (!btn) return;
    const card = btn.closest('.da-global-card[data-product-id]');
    if (!card) return;
    const key = getShopKey(card);
    const id = String(card.dataset.productId);
    const ids = getWishlist(key);
    const liked = !ids.has(id);
    if (liked) ids.add(id);
    else ids.delete(id);
    try {
      localStorage.setItem(key, JSON.stringify([...ids]));
    } catch (_) {}
    syncAllWishlists();
    document.dispatchEvent(new CustomEvent('divineaura:wishlist-updated'));
    notify(liked ? 'Saved to favourites' : 'Removed from favourites');
  });

  document.addEventListener('submit', async (event) => {
    const form = event.target.closest('[data-da-global-form]');
    if (!form) return;
    event.preventDefault();
    const btn = form.querySelector('.da-add');
    if (!btn || btn.disabled) return;
    const label = btn.querySelector('[data-da-add-label]');
    const initial = label ? label.textContent : 'Add to bag';
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    if (label) label.textContent = 'Adding…';
    let added = false;
    try {
      const addUrl = (window.DACartRoutes?.cart || '/cart') + '/add.js';
      const response = await fetch(addUrl, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new FormData(form),
      });
      const result = await response.json();
      if (!response.ok || result.status >= 400) {
        throw new Error(result.description || result.message || 'Unable to add this product.');
      }
      added = true;
      if (label) label.textContent = 'Added ✓';
      notify('Added to your bag');
      try {
        const cartRes = await fetch((window.DACartRoutes?.cart || '/cart') + '.js', {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (cartRes.ok) {
          const cart = await cartRes.json();
          document.dispatchEvent(new CustomEvent('divineaura:cart-updated', { detail: cart }));
        }
      } catch (_) {}
    } catch (err) {
      notify(err.message || 'Could not add item. Please try again.');
    } finally {
      btn.removeAttribute('aria-busy');
      if (added) {
        setTimeout(() => {
          if (label) label.textContent = initial;
          btn.disabled = false;
        }, 1100);
      } else {
        if (label) label.textContent = initial;
        btn.disabled = false;
      }
    }
  });

  document.addEventListener('divineaura:wishlist-updated', syncAllWishlists);
  window.addEventListener('storage', syncAllWishlists);
  document.addEventListener('shopify:section:load', (e) => scan(e.target));

  const mo = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.addedNodes.length) {
        scan();
        break;
      }
    }
  });

  const boot = () => {
    scan();
    mo.observe(document.body, { childList: true, subtree: true });
    if (document.fonts) {
      document.fonts.ready.then(() => {
        document.querySelectorAll('.da-global-card .da-prices').forEach(fitPrices);
      });
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
