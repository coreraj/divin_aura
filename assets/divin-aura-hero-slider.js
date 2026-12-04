(() => {
  if (customElements.get('divin-aura-hero')) return;

  class DivinAuraHero extends HTMLElement {
    connectedCallback() {
      if (this.listeners) return;
      this.slides = Array.from(this.querySelectorAll('[data-da-slide]'));
      if (this.slides.length < 2) return;

      this.listeners = new AbortController();
      this.viewport = this.querySelector('[data-da-viewport]');
      this.cta = this.querySelector('[data-da-cta]');
      this.ctaLabel = this.querySelector('[data-da-cta-label]');
      this.dots = Array.from(this.querySelectorAll('[data-da-dot]'));
      this.motion = matchMedia('(prefers-reduced-motion: reduce)');
      this.index = 0;
      this.flow = getComputedStyle(this).direction === 'rtl' ? -1 : 1;
      this.hovering = this.matches(':hover') && matchMedia('(hover: hover)').matches;
      this.focused = this.contains(document.activeElement);
      this.visible = !('IntersectionObserver' in window);
      this.animations = [];
      this.present(0);

      this.listen(this, 'click', (event) => {
        const button = event.target.closest('[data-da-step], [data-da-dot]');
        if (!button) return;
        if (button.hasAttribute('data-da-step')) {
          const direction = Number(button.dataset.daStep);
          this.go(this.index + direction, direction);
        } else {
          this.go(Number(button.dataset.daDot));
        }
      });
      this.listen(this, 'pointerenter', (event) => {
        if (event.pointerType !== 'mouse') return;
        this.hovering = true;
        this.schedule();
      });
      this.listen(this, 'pointerleave', (event) => {
        if (event.pointerType !== 'mouse') return;
        this.hovering = false;
        this.schedule();
      });
      this.listen(this, 'focusin', () => {
        this.focused = true;
        this.schedule();
      });
      this.listen(this, 'focusout', (event) => {
        this.focused = this.contains(event.relatedTarget);
        this.schedule();
      });
      this.listen(this, 'keydown', (event) => {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || event.altKey || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        const visualDirection = event.key === 'ArrowRight' ? 1 : -1;
        const direction = visualDirection * this.flow;
        this.go(this.index + direction, direction);
      });
      this.listen(this, 'shopify:block:select', (event) => {
        const selected = this.slides.findIndex((slide) => slide.dataset.blockId === event.detail.blockId);
        if (selected < 0) return;
        this.editorSelected = true;
        this.go(selected, 0, true);
      });
      this.listen(this, 'shopify:block:deselect', () => {
        this.editorSelected = false;
        this.schedule();
      });

      this.listen(document, 'visibilitychange', () => this.schedule());
      this.listen(this.motion, 'change', () => {
        this.clearDrag();
        this.clearAnimations();
        this.present(this.index);
        this.schedule();
      });

      this.listen(this.viewport, 'pointerdown', (event) => this.startDrag(event), { passive: true });
      this.listen(this.viewport, 'dragstart', (event) => event.preventDefault());
      this.listen(this.viewport, 'click', (event) => {
        if (!this.suppressClick || event.detail === 0) return;
        event.preventDefault();
        event.stopImmediatePropagation();
      }, { capture: true });

      if (!this.visible) {
        this.observer = new IntersectionObserver(([entry]) => {
          if (!this.listeners) return;
          this.visible = entry.isIntersecting && entry.intersectionRatio >= 0.15;
          this.schedule();
        }, { threshold: 0.15 });
        this.observer.observe(this.viewport);
      }
      this.schedule();
    }

    disconnectedCallback() {
      if (!this.listeners) return;
      this.listeners.abort();
      this.listeners = null;
      this.observer?.disconnect();
      this.observer = null;
      clearTimeout(this.timer);
      this.clearDrag();
      this.clearAnimations();
      this.editorSelected = false;
      this.present(0);
    }

    listen(target, type, handler, options = {}) {
      target.addEventListener(type, handler, { ...options, signal: this.listeners.signal });
    }

    wrap(index) {
      return (index + this.slides.length) % this.slides.length;
    }

    schedule() {
      clearTimeout(this.timer);
      if (!this.listeners || this.dataset.autoplay !== 'true' || !this.visible || document.hidden ||
          this.motion.matches || this.hovering || this.focused || this.drag || this.editorSelected) return;
      this.timer = setTimeout(() => this.go(this.index + 1, 1), Number(this.dataset.interval));
    }

    present(index, outgoing = null) {
      const active = this.slides[index];
      for (const slide of this.slides) {
        slide.hidden = slide !== active && slide !== outgoing;
        slide.inert = slide !== active;
      }
      for (const [dotIndex, dot] of this.dots.entries()) {
        if (dotIndex === index) dot.setAttribute('aria-current', 'true');
        else dot.removeAttribute('aria-current');
      }

      if (active.dataset.background) this.style.setProperty('--da-slide-bg', active.dataset.background);
      else this.style.removeProperty('--da-slide-bg');

      if (this.cta) {
        const { ctaUrl, ctaLabel } = active.dataset;
        this.cta.hidden = !ctaUrl || !ctaLabel;
        this.ctaLabel.textContent = ctaLabel;
        if (ctaUrl) this.cta.setAttribute('href', ctaUrl);
        else this.cta.removeAttribute('href');
      }
    }

    clearAnimations() {
      for (const animation of this.animations) animation.cancel();
      this.animations = [];
    }

    go(target, direction = Math.sign(target - this.index), immediate = false, offset = 0) {
      const next = this.wrap(target);
      const current = this.index;
      const outgoing = this.slides[current];
      const incoming = this.slides[next];
      const restoreFocus = outgoing.contains(document.activeElement);
      this.clearDrag();
      this.clearAnimations();
      this.index = next;
      const duration = immediate || this.motion.matches ? 0 : Number(this.dataset.speed);
      const animate = next !== current && duration > 0 && typeof incoming.animate === 'function';
      this.present(next, animate ? outgoing : null);

      if (restoreFocus && next !== current) {
        const targetLink = incoming.querySelector('a[href]') || this.dots[next] ||
          this.querySelector('[data-da-step]') || this.viewport;
        if (targetLink === this.viewport) targetLink.tabIndex = -1;
        targetLink.focus({ preventScroll: true });
      }

      if (animate) {
        const distance = (direction || 1) * this.flow * 100;
        const easing = 'cubic-bezier(.22,.65,.3,1)';
        const fade = this.dataset.transition === 'fade';
        const leaving = fade ? [{ opacity: 1 }, { opacity: 0 }] :
          [{ transform: `translateX(${offset}%)` }, { transform: `translateX(${-distance}%)` }];
        const entering = fade ? [{ opacity: 0 }, { opacity: 1 }] :
          [{ transform: `translateX(${distance + offset}%)` }, { transform: 'translateX(0%)' }];

        const animations = [
          outgoing.animate(leaving, { duration, easing, fill: 'both' }),
          incoming.animate(entering, { duration, easing, fill: 'both' }),
        ];
        this.animations = animations;
        animations[1].finished.then(() => {
          if (this.animations !== animations) return;
          outgoing.hidden = true;
          this.clearAnimations();
        }).catch(() => {});
      }
      this.schedule();
    }

    startDrag(event) {
      if (this.drag || !event.isPrimary || event.button !== 0) return;
      this.suppressClick = false;
      const listeners = new AbortController();
      const { signal } = listeners;
      window.addEventListener('pointermove', (pointer) => this.moveDrag(pointer), { passive: true, signal });
      window.addEventListener('pointerup', (pointer) => this.endDrag(pointer), { signal });
      window.addEventListener('pointercancel', (pointer) => this.endDrag(pointer, true), { signal });
      window.addEventListener('blur', () => {
        this.clearDrag();
        this.present(this.index);
        this.schedule();
      }, { signal });
      this.drag = {
        listeners,
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        width: this.viewport.clientWidth,
        flow: this.flow,
        offset: 0,
      };
      this.schedule();
    }

    moveDrag(event) {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved) {
        if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) return;
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
        drag.moved = true;
        this.viewport.setPointerCapture(event.pointerId);
        this.clearAnimations();
        this.present(this.index);
      }
      drag.offset = Math.max(-95, Math.min(95, 100 * dx / Math.max(1, drag.width)));
      if (this.dataset.transition === 'fade' || this.motion.matches) return;

      const direction = drag.offset * drag.flow < 0 ? 1 : -1;
      const neighbor = this.slides[this.wrap(this.index + direction)];
      if (drag.neighbor && drag.neighbor !== neighbor) {
        drag.neighbor.hidden = true;
        drag.neighbor.style.transform = '';
      }
      drag.neighbor = neighbor;
      neighbor.hidden = false;
      neighbor.style.transform = `translateX(${direction * drag.flow * 100 + drag.offset}%)`;
      this.slides[this.index].style.transform = `translateX(${drag.offset}%)`;
    }

    endDrag(event, canceled = false) {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.id) return;
      this.suppressClick = drag.moved;
      const direction = drag.offset * drag.flow < 0 ? 1 : -1;
      if (!canceled && drag.moved && Math.abs(drag.offset * drag.width / 100) >= Math.min(72, drag.width * 0.18)) {
        this.go(this.index + direction, direction, false, drag.offset);
        return;
      }
      this.clearDrag();
      if (drag.moved) this.present(this.index);
      this.schedule();
    }

    clearDrag() {
      if (!this.drag) return;
      const { id, neighbor, listeners } = this.drag;
      listeners.abort();
      this.drag = null;
      if (this.viewport.hasPointerCapture(id)) this.viewport.releasePointerCapture(id);
      this.slides[this.index].style.transform = '';
      if (neighbor) {
        neighbor.hidden = true;
        neighbor.style.transform = '';
      }
    }
  }

  customElements.define('divin-aura-hero', DivinAuraHero);
})();
