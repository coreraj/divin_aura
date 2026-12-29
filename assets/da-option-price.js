/* UPO compatibility: the app remains responsible for actual cart charges.
 * Optional deterministic display fallback: set an option's Class Name to da-upo-option
 * and Show price to Show all in Ultimate Product Options. Use single-quantity swatches.
 * Never infer a charge from unselected choices or change cart prices in browser code.
 */
(() => {
  if (window.DAPriceBridge) return;
  const states = new WeakMap();
  const roots = new Set();
  const selector = '.da-upo-option';
  const parseCharge = (label, currency) => {
    // Explicit signed currency values only. Do not mistake a bead size for a price.
    const m = String(label || '').match(/\+\s*(?:(₹|INR|Rs\.?|\$|USD|€|EUR|£|GBP)\s*([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)\s*(₹|INR|Rs\.?|\$|USD|€|EUR|£|GBP))/i);
    if (!m) return null;
    const code = ({'₹':'INR','RS':'INR','RS.':'INR','$':'USD','€':'EUR','£':'GBP'})[(m[1]||m[4]).toUpperCase()] || (m[1]||m[4]).toUpperCase();
    if (code !== currency) return null;
    const n = Number((m[2]||m[3]).replace(/,/g,''));
    return Number.isFinite(n) ? Math.round(n*100) : null;
  };
  function selectedCharges(root, currency) {
    const scopes = [...root.querySelectorAll(selector)].filter(el=>!el.parentElement?.closest(selector));
    if (!scopes.length) return null;
    let sum = 0, hasPriceEvidence = false;
    for (const scope of scopes) {
      if (scope.closest('[hidden]') || scope.getClientRects().length === 0) continue;
      const controls = [...scope.querySelectorAll('input[type=radio],input[type=checkbox],select')].filter(el=>!el.disabled && !el.closest('[hidden]'));
      // Native radio/checkbox and select fields are the most reliable selection state.
      if (controls.length) {
        for (const el of controls) {
          if (el.tagName === 'SELECT') {
            for (const op of el.options) {
              const amount = parseCharge(op.textContent,currency) ?? parseCharge(op.value,currency);
              if (amount !== null) {hasPriceEvidence=true;if(op.selected)sum+=amount;}
            }
          } else {
            const label = [...(el.labels || [])].map(x=>x.textContent).join(' ');
            const amount = parseCharge(label,currency) ?? parseCharge(el.value,currency) ?? parseCharge(el.closest('label')?.textContent,currency);
            if (amount !== null) {hasPriceEvidence=true;if(el.checked)sum+=amount;}
          }
        }
      } else {
        const candidates = [...scope.querySelectorAll('[aria-checked],[aria-pressed],[aria-selected],button,[role=option],[role=radio]')];
        const selected = candidates.filter(el=>el.matches('[aria-checked="true"],[aria-pressed="true"],[aria-selected="true"],button.is-selected,button.selected,[role=option].selected,[role=radio].selected'));
        const getAmount=el=>parseCharge(el.getAttribute('aria-label'),currency) ?? parseCharge(el.textContent,currency) ?? parseCharge(el.title,currency);
        if(candidates.some(el=>getAmount(el)!==null))hasPriceEvidence=true;
        for (const el of selected.filter(el=>!selected.some(other=>other!==el && other.contains(el)))) {
          const amount = getAmount(el);
          if (amount !== null) sum += amount;
        }
      }
    }
    return hasPriceEvidence ? sum : null;
  }

  function format(n,cfg) {
    try {return new Intl.NumberFormat(document.documentElement.lang || 'en-IN',{style:'currency',currency:cfg.currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(n/100);} catch(_) {return (n/100).toFixed(2);}
  }
  function render(root) {
    const state=states.get(root); if (!state || !root.isConnected) return;
    let extra = selectedCharges(root,state.cfg.currency);
    if (extra === null && state.lastFallback && !root.querySelector(selector)?.getClientRects().length) {extra=0;}
    if (extra === null) return; // no configured fallback: allow UPO to update standard price selectors itself.
    state.lastFallback=true;
    const price=Number(state.variant.price), compare=Number(state.variant.compare)||0, total=price+extra;
    const savings=Math.max(0,compare-total);
    const set=(selector,text,visible=true)=>{root.querySelectorAll(selector).forEach(el=>{if(el.textContent!==text)el.textContent=text;if(el.hidden===visible)el.hidden=!visible;});};
    set('.da-price [data-price]',format(total,state.cfg));
    set('.da-price [data-compare]',format(compare,state.cfg),savings>0);
    set('.da-price [data-save]','SAVE '+format(savings,state.cfg),savings>0);
    set('.da-price [data-percent]',(compare>0?Math.round(savings/compare*100):0)+'% OFF',savings>0);
  }
  function schedule(root) {
    const state=states.get(root);if(!state)return;
    clearTimeout(state.timer);state.timer=setTimeout(()=>render(root),70);
  }
  function setVariant(root,variant) {
    let state=states.get(root);
    if(!state) {
      let cfg; try{cfg=JSON.parse(root.querySelector('[data-config]').textContent);}catch(_){return;}
      state={cfg,variant}; states.set(root,state); roots.add(root);
      const observer=new MutationObserver(records=>{if(records.some(r=>r.target.closest?.(selector)||[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches?.(selector)||n.querySelector?.(selector)))))schedule(root);});
      observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['checked','selected','aria-checked','aria-pressed','aria-selected','hidden','class','style']});
      state.observer=observer;
    }
    state.variant=variant;
    schedule(root);
  }
  function init(root){if(states.has(root))return;try{const variants=JSON.parse(root.querySelector('[data-variants]').textContent);const v=variants.find(v=>String(v.id)===root.querySelector('[data-variant-select]')?.value)||variants[0];if(v)setVariant(root,v);}catch(_){}}
  window.DAPriceBridge={setVariant};
  const scan=()=>document.querySelectorAll('.da-pdp').forEach(init);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scan);else scan();
  for(const type of ['change','input','click'])document.addEventListener(type,e=>{const root=e.target.closest?.('.da-pdp');if(root&&e.target.closest(selector))schedule(root);});
  document.addEventListener('shopify:section:load',scan);
  document.addEventListener('shopify:section:unload',()=>{for(const root of roots){if(!root.isConnected){states.get(root)?.observer.disconnect();clearTimeout(states.get(root)?.timer);roots.delete(root);}}});
})();
