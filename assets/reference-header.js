(() => {
  if (window.referenceHeaderInitialized) return;
  window.referenceHeaderInitialized = true;
  function init(root) {
    const nav = root.querySelector('.rh-menu');
    if (!nav || nav.dataset.ready) return;
    nav.dataset.ready = 'true';
    nav.querySelectorAll('.rh-panel-tabs').forEach(tabs => { const panel = tabs.parentElement; const buttons = [...tabs.querySelectorAll('button')]; function select(id){buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.rhTab===id))); panel.querySelectorAll('[data-rh-pane]').forEach(p=>p.hidden=p.dataset.rhPane!==id);} buttons.forEach(b=>{b.addEventListener('click',()=>select(b.dataset.rhTab)); b.addEventListener('pointerenter',()=>select(b.dataset.rhTab));}); if(buttons.length) select(buttons[0].dataset.rhTab); });
    const menus = [...nav.querySelectorAll('header-menu > details')];
    let timer;
    const close = (except) => menus.forEach(d => { if (d !== except && d.open) { d.open = false; d.querySelector('summary').setAttribute('aria-expanded','false'); } });
    menus.forEach(d => {
      const summary = d.querySelector('summary');
      d.addEventListener('toggle', () => { summary.setAttribute('aria-expanded', String(d.open)); if (d.open) close(d); const sticky = root.closest('sticky-header'); if (sticky) sticky.preventHide = menus.some(m => m.open); });
      if (nav.dataset.hover === 'true') {
        d.parentElement.addEventListener('pointerenter', e => { if (e.pointerType !== 'mouse' || !matchMedia('(min-width: 990px)').matches) return; clearTimeout(timer); close(d); d.open = true; });
        d.parentElement.addEventListener('pointerleave', e => { if (e.pointerType !== 'mouse') return; clearTimeout(timer); timer = setTimeout(() => { if (!d.matches(':focus-within')) d.open = false; }, 160); });
      }
    });
    nav.querySelectorAll(':scope > ul > li > a').forEach(a => a.addEventListener('pointerenter', e => { if(e.pointerType === 'mouse' && nav.dataset.hover === 'true') close(); }));
    document.addEventListener('keydown', e => { if(e.key === 'Escape' && root.isConnected) { const open = menus.find(d => d.open); if(open) { close(); if(nav.contains(document.activeElement)) open.querySelector('summary').focus(); } } });
    root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget)) close(); });
    root.addEventListener('pointerdown', e => { if (!nav.contains(e.target)) close(); });
    if (window.Shopify?.designMode) root.addEventListener('shopify:block:select', e => { const details = e.target.closest('details'); if(details) { close(details); details.open = true; } });
  }
  const scan = () => document.querySelectorAll('[data-reference-header]').forEach(init);
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  document.addEventListener('shopify:section:load', scan);
  document.addEventListener('pointerdown', e => { document.querySelectorAll('.rh-menu details[open]').forEach(d => { if (!d.closest('.rh-menu').contains(e.target)) d.open = false; }); });
})();
