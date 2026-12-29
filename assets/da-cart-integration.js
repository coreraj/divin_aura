/* Drawer-only storefront routing. Shopify remains the source of all prices and cart quantities. */
(() => {
  if (window.DACart) return;
  const base = () => (window.Shopify?.routes?.root || window.DACartRoutes?.root || '/').replace(/\/?$/, '/');
  const cartUrl = () => window.DACartRoutes?.cart || window.routes?.cart_url || base() + 'cart';
  const drawer = () => document.querySelector('cart-drawer');
  const toURL = value => { try { return new URL(value, location.href); } catch (_) { return null; } };
  const cleanPath = path => path.replace(/\/+$/, '') || '/';
  const isCartPage = value => { const u=toURL(value); return !!u && u.origin===location.origin && (cleanPath(u.pathname)===cleanPath(toURL(cartUrl()).pathname) || /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?cart\/?$/i.test(u.pathname)); };
  const isAdd = (value,method) => { const u=toURL(value);return !!u && u.origin===location.origin && String(method||'GET').toUpperCase()==='POST' && /\/cart\/add(?:\.js|\.json)?\/?$/.test(u.pathname); };
  let timer, requestedOpen=false, sequence=0, couponMessage=null, retryTimer;
  function showError(message) {
    const d=drawer(); if(!d)return;
    let el=d.querySelector('[data-da-refresh-error]');
    if(!el){el=document.createElement('div');el.dataset.daRefreshError='';el.setAttribute('role','status');el.style.cssText='padding:12px 16px;background:#fff5f2;color:#721620;font-size:13px;';(d.querySelector('.drawer__header') || d.querySelector('.drawer__inner'))?.after(el);}
    el.textContent=message;
    const b=document.createElement('button');b.type='button';b.textContent='Retry';b.style.cssText='margin-left:8px;text-decoration:underline;cursor:pointer';b.addEventListener('click',()=>refresh(true));el.append(b);
  }
  function readyDrawer() { return drawer() && typeof drawer().renderContents==='function'; }
  async function getSections() {
    // Do NOT send Accept: application/json here. Shopify can return cart JSON
    // rather than the rendered HTML section map when that header is present.
    const path=cartUrl();
    try {
      const res=await fetch(path+'?sections=cart-drawer,cart-icon-bubble',{cache:'no-store'});
      if(res.ok){const data=await res.json();if(typeof data['cart-drawer']==='string' && data['cart-drawer'].includes('id="CartDrawer"'))return data;}
    } catch (_) {}
    // Independent HTML section request if bundled sections are missing.
    const res=await fetch(path+'?section_id=cart-drawer',{cache:'no-store'});
    if(!res.ok)throw Error('Unable to load cart drawer');
    const html=await res.text();if(!html.includes('id="CartDrawer"'))throw Error('Cart drawer HTML unavailable');
    let bubble=null;
    try {const r=await fetch(path+'?section_id=cart-icon-bubble',{cache:'no-store'});if(r.ok)bubble=await r.text();} catch (_) {}
    return {'cart-drawer':html,'cart-icon-bubble':bubble};
  }
  function refresh(open=false) {
    requestedOpen=requestedOpen||open;clearTimeout(timer);clearTimeout(retryTimer);
    const seq=++sequence;
    timer=setTimeout(async()=>{
      if(seq!==sequence)return;
      if(!readyDrawer()){
        if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',()=>refresh(requestedOpen),{once:true});return;}
        retryTimer=setTimeout(()=>{if(seq===sequence&&readyDrawer())refresh(requestedOpen);else if(seq===sequence)console.warn('Cart drawer is not initialized.');},500);
        return;
      }
      const d=drawer();
      try {
        const sections=await getSections();if(seq!==sequence)return;
        const shouldOpen=requestedOpen;requestedOpen=false;
        if(d.renderContents({sections},shouldOpen)===false)throw Error('Cart drawer markup invalid');
        d.querySelector('[data-da-refresh-error]')?.remove();
        if(couponMessage){const status=d.querySelector('[data-da-coupon-status]');if(status){status.textContent=couponMessage;status.hidden=false;}couponMessage=null;}
      } catch(e) {
        if(seq!==sequence)return;
        console.warn('Cart refresh:',e);const shouldOpen=requestedOpen||open;requestedOpen=false;
        if(shouldOpen)d.open();
        showError('Cart could not refresh. Your cart has not been resubmitted.');
      }
    },100);
  }
  function openCart(trigger) {
    if(readyDrawer())drawer().open(trigger);
    refresh(true);
  }
  window.DACart={refresh,open:openCart};
  // Observe successful Ajax adds, including app-owned requests. Never resend them.
  const originalFetch=window.fetch;
  window.fetch=function(input,init){const add=isAdd(typeof input==='string'||input instanceof URL?input:input?.url,init?.method||input?.method);return originalFetch.apply(this,arguments).then(res=>{if(add&&res.ok)refresh(true);return res;});};
  const xhrOpen=XMLHttpRequest.prototype.open,xhrSend=XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open=function(method,url){this.__daCartAdd=isAdd(url,method);return xhrOpen.apply(this,arguments);};
  XMLHttpRequest.prototype.send=function(){if(this.__daCartAdd)this.addEventListener('load',()=>{if(this.status>=200&&this.status<300)refresh(true);},{once:true});return xhrSend.apply(this,arguments);};
  // Delegate all ordinary cart links, including links inserted later by app blocks.
  document.addEventListener('click',e=>{
    const el=e.target.closest?.('a[href],[data-da-open-cart]');
    if(!el||(!el.hasAttribute('data-da-open-cart')&&!isCartPage(el.href)))return;
    e.preventDefault();e.stopImmediatePropagation();openCart(el);
  },true);
  document.addEventListener('keydown',e=>{if(e.key!==' ')return;const el=e.target.closest?.('a[href]');if(el&&isCartPage(el.href)){e.preventDefault();e.stopImmediatePropagation();openCart(el);}},true);
  // Fallback for forms that do not have an AJAX handler. Allow existing theme/app
  // submit handlers to run first; do not intercept explicit express checkout.
  const pending=new WeakSet();
  const formIsAdd=(form,submitter)=>form instanceof HTMLFormElement && isAdd(submitter?.getAttribute('formaction')||form.action,submitter?.getAttribute('formmethod')||form.method) && submitter?.name!=='checkout' && !submitter?.closest('.shopify-payment-button');
  async function ajaxFallback(form,submitter) {
    if(pending.has(form))return;
    pending.add(form);const data=submitter?new FormData(form,submitter):new FormData(form);
    const previous=submitter?.disabled;if(submitter){submitter.disabled=true;submitter.setAttribute('aria-busy','true');}
    try {
      const res=await fetch(base()+'cart/add.js',{method:'POST',headers:{Accept:'application/json'},body:data});
      const result=await res.json();if(!res.ok||Number(result.status)>=400)throw Error(result.description||result.message||'Unable to add product.');
      refresh(true);
    }catch(err){
      let status=form.querySelector('[data-da-submit-error]');if(!status){status=document.createElement('p');status.dataset.daSubmitError='';status.setAttribute('role','alert');form.append(status);}status.textContent=err.message;
    }finally{pending.delete(form);if(submitter){submitter.disabled=previous;submitter.removeAttribute('aria-busy');}}
  }
  // Registered on window after DOMContentLoaded so app document-level listeners
  // have the first opportunity to handle options and fees.
  function installSubmitFallback(){window.addEventListener('submit',e=>{if(!e.defaultPrevented&&formIsAdd(e.target,e.submitter)){e.preventDefault();ajaxFallback(e.target,e.submitter);}});}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',installSubmitFallback,{once:true});else installSubmitFallback();
  const nativeSubmit=HTMLFormElement.prototype.submit;
  HTMLFormElement.prototype.submit=function(){if(formIsAdd(this,null)){ajaxFallback(this,null);return;}return nativeSubmit.apply(this,arguments);};
  // Catch script-driven GET /cart navigations where the browser supports Navigation API.
  // Never cancel the drawer's POST /cart checkout form or any checkout navigation.
  window.navigation?.addEventListener('navigate',e=>{
    if(e.cancelable && e.canIntercept && !e.formData && !e.downloadRequest && e.navigationType!=='traverse' && !isCartPage(location.href) && isCartPage(e.destination.url)){
      e.preventDefault();openCart();
    }
  });
  // In browsers without Navigation API, a direct visit or app redirect to /cart
  // returns the shopper to the previous storefront page (or homepage), then opens the drawer.
  const openKey='da:open-drawer-after-cart';
  if(isCartPage(location.href) && !window.Shopify?.designMode && !window.DACartRoutes?.designMode){
    let destination=toURL(document.referrer);
    if(!destination||destination.origin!==location.origin||isCartPage(destination.href)||/\/(?:cart\/|checkouts?\/|account(?:\/|$))/i.test(destination.pathname))destination=toURL(base());
    if(!isCartPage(destination.href)){
      const from=toURL(location.href);
      for(const key of ['preview_theme_id','_fd','pb'])if(from.searchParams.has(key)&&!destination.searchParams.has(key))destination.searchParams.set(key,from.searchParams.get(key));
      // URL flag also works when sessionStorage is unavailable.
      destination.searchParams.set('da_open_cart','1');
      try {sessionStorage.setItem(openKey,'1');}catch(_){}
      location.replace(destination.href);
    }
  }
  document.addEventListener('DOMContentLoaded',()=>{
    let shouldOpen=false;try{shouldOpen=sessionStorage.getItem(openKey)==='1';sessionStorage.removeItem(openKey);}catch(_){}
    const url=toURL(location.href);if(url.searchParams.has('da_open_cart')){shouldOpen=true;url.searchParams.delete('da_open_cart');history.replaceState(history.state,'',url.href);}
    if(shouldOpen||isCartPage(location.href))openCart();
  },{once:true});
  document.addEventListener('divineaura:cart-updated',()=>refresh(true));
  for(const event of ['cart:updated','cart:refresh'])document.addEventListener(event,()=>refresh(false));
  document.addEventListener('click',async e=>{
    const button=e.target.closest?.('[data-da-cart-add],[data-da-cart-coupon]');if(!button||!button.closest('cart-drawer'))return;
    if(button.disabled)return;
    if(button.hasAttribute('data-da-cart-add')){
      button.disabled=true;const original=button.textContent;button.textContent='Adding…';
      try{const res=await fetch(base()+'cart/add.js',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({items:[{id:button.dataset.daCartAdd,quantity:1}]})});const data=await res.json();if(!res.ok||data.status>=400)throw Error(data.description||data.message||'Unable to add item');refresh(true);}
      catch(err){button.textContent='Try again';const error=button.closest('cart-drawer').querySelector('#CartDrawer-CartErrors');if(error)error.textContent=err.message;}
      finally{button.disabled=false;if(button.textContent==='Adding…')button.textContent=original;}
      return;
    }
    const module=button.closest('.da-cart-coupon');const input=module.querySelector('input'),status=module.querySelector('[data-da-coupon-status]');const code=input.value.trim();
    if(!code){status.hidden=false;status.textContent='Enter a discount code.';input.focus();return;}
    button.disabled=true;status.hidden=false;status.textContent='Checking code…';
    try{
      const res=await fetch(base()+'cart/update.js',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({discount:code})});const data=await res.json();if(!res.ok||data.status>=400)throw Error(data.description||data.message||'Unable to apply code.');
      const match=(data.discount_codes||[]).find(d=>String(d.code).toLowerCase()===code.toLowerCase());
      if(match&&match.applicable===false){status.textContent='This code is not applicable to the current cart.';return;}
      if(match?.applicable===true){status.textContent='Code applied.';couponMessage=status.textContent;refresh(false);}else{status.textContent='Code submitted. Confirm eligibility and savings at checkout.';couponMessage=status.textContent;refresh(false);}
    }catch(err){status.textContent=err.message;}
    finally{button.disabled=false;}
  });
  document.addEventListener('change',async e=>{
    const input=e.target;if(!input.matches?.('[data-da-cart-extra]')||!input.closest('cart-drawer'))return;
    const checked=input.checked;input.disabled=true;
    try{
      const endpoint=checked?'cart/add.js':'cart/change.js';
      const body=checked?{items:[{id:input.dataset.daCartExtra,quantity:1,properties:{_da_drawer_addon:'true'}}]}:{id:input.dataset.lineKey,quantity:0};
      if(!checked&&!body.id)throw Error('Refresh the cart before removing this item.');
      const res=await fetch(base()+endpoint,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});
      const data=await res.json();if(!res.ok||data.status>=400)throw Error(data.description||data.message||'Unable to update add-on');refresh(false);
    }catch(err){input.checked=!checked;const error=input.closest('cart-drawer').querySelector('#CartDrawer-CartErrors');if(error)error.textContent=err.message;}
    finally{input.disabled=false;}
  });
  document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('#da-cart-discount')){e.preventDefault();e.target.closest('.da-cart-coupon').querySelector('button').click();}});
})();
