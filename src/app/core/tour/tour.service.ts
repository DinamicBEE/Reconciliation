import { DestroyRef, Injectable, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import type { Driver } from 'driver.js';
import { AuthService } from '../auth/auth.service';
import { TourDefinition } from './tour.model';

const STORAGE_PREFIX = 'conciliation-tour-seen:';

/**
 * Guías por módulo con driver.js: la pantalla activa registra la suya, el menú la vuelve a abrir.
 *
 * @remarks "Vista" se guarda por usuario en `localStorage`; driver.js se carga solo al abrir una guía.
 * @see docs/codigo/guias.md
 */
@Injectable({ providedIn: 'root' })
export class TourService {
  private readonly auth = inject(AuthService);
  private readonly injector = inject(Injector);

  constructor() {
    // Sin esto, el listener de Esc de una guía abierta sobreviviría en `window`.
    inject(DestroyRef).onDestroy(() => this.driver?.destroy());
  }

  // Escritura solo por métodos (ADR-0002, punto 4).
  // Pila: un modal abierto pone su guía encima de la de su pantalla y al cerrarse vuelve la de abajo.
  private readonly stack = signal<readonly TourDefinition[]>([]);
  private readonly runningState = signal(false);
  /** Guía de lo que está en primer plano (pantalla o modal); `null` si no tiene. */
  readonly active = computed(() => this.stack().at(-1) ?? null);
  readonly running = this.runningState.asReadonly();
  readonly hasActive = computed(() => this.active() !== null);

  private driver: Driver | null = null;
  // Guía que espera la carga de driver.js; salir de la pantalla la cancela antes de abrirse.
  private pendingId: string | null = null;
  private runningId: string | null = null;

  /** La pantalla (o el modal) que aparece declara su guía (ver `registerTour`). */
  setActive(tour: TourDefinition): void {
    this.stack.update((tours) => [...tours.filter((t) => t.id !== tour.id), tour]);
  }

  /** Al salir de la pantalla o cerrar el modal: quita su guía y la cierra si estaba abierta. */
  clearActive(id: string): void {
    if (!this.stack().some((t) => t.id === id)) return;
    this.stack.update((tours) => tours.filter((t) => t.id !== id));
    if (this.pendingId === id) this.pendingId = null;
    if (this.runningId === id) this.driver?.destroy();
  }

  hasSeen(id: string): boolean {
    return this.seenIds().includes(id);
  }

  /** Abre la guía solo si este usuario aún no la ha visto en este navegador. */
  async startIfFirstTime(tour: TourDefinition): Promise<void> {
    if (!this.hasSeen(tour.id)) await this.start(tour);
  }

  /** Abre la guía indicada o la de la pantalla actual; cerrarla (o terminarla) la marca como vista. */
  async start(tour: TourDefinition | null = this.active()): Promise<void> {
    if (!tour || this.runningState()) return;
    // Pasos cuyo elemento no está en pantalla (tabla vacía, sin permiso) se omiten.
    const steps = tour.steps.filter((step) => !step.element || document.querySelector(step.element));
    if (steps.length === 0) return;

    this.runningState.set(true);
    this.pendingId = tour.id;
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const layer = new TopLayer();
    const leaves: (() => void)[] = [];
    const keys = new AbortController();
    try {
      const { driver } = await import('driver.js');
      if (this.pendingId !== tour.id) {
        this.runningState.set(false);
        return;
      }
      this.pendingId = null;
      this.runningId = tour.id;
      this.driver = driver({
        steps: steps.map((step) => {
          // Diferido: el clic en "Siguiente" aún se propaga y la CDK cerraría lo recién abierto.
          let pending: ReturnType<typeof setTimeout> | undefined;
          let live = false;
          const leave = () => {
            live = false;
            clearTimeout(pending);
            step.onLeave?.();
          };
          leaves.push(leave);
          return {
            element: step.element,
            popover: { title: step.title, description: step.description, side: step.side, align: step.align ?? 'start' },
            onHighlighted:
              step.onEnter &&
              (() => {
                live = true;
                pending = setTimeout(() => this.enter(step.onEnter!, () => live));
              }),
            onDeselected: leave,
          };
        }),
        showProgress: true,
        progressText: '{{current}} de {{total}}',
        nextBtnText: 'Siguiente',
        prevBtnText: 'Anterior',
        doneBtnText: 'Terminar',
        closeBtnLabel: 'Cerrar guía',
        popoverClass: 'app-tour',
        animate: !reduceMotion,
        smoothScroll: !reduceMotion,
        focus: 'popover',
        stagePadding: 6,
        stageRadius: 8,
        overlayColor: '#020617',
        overlayOpacity: 0.55,
        onPopoverRender: (_popover, opts) => layer.lift(opts.state.activeElement),
        onDestroyed: () => {
          keys.abort();
          layer.close();
          // Cerrar a media guía no siempre pasa por `onDeselected`: se deshace todo lo de `onEnter`.
          leaves.forEach((leave) => leave());
          this.markSeen(tour.id);
          this.driver = null;
          this.runningId = null;
          this.runningState.set(false);
          if (returnFocus?.isConnected) returnFocus.focus();
        },
      });
      // La CDK se queda el Esc para cerrar sus desplegables (y driver.js lo cede): desde el globo,
      // Esc cierra la guía directamente.
      window.addEventListener(
        'keydown',
        (event) => {
          if (event.key !== 'Escape' || !(event.target instanceof Element) || !event.target.closest('.driver-popover')) return;
          event.stopPropagation();
          this.driver?.destroy();
        },
        { capture: true, signal: keys.signal },
      );
      this.driver.drive();
    } catch {
      keys.abort();
      this.pendingId = null;
      this.runningId = null;
      this.driver = null;
      this.runningState.set(false);
    }
  }

  // Abrir un selector le quita el foco al globo (el de búsqueda, en el siguiente render): vuelve a
  // él (o a "Siguiente") mientras siga el paso, para que Esc y Tab sigan en la guía.
  private enter(onEnter: () => void, live: () => boolean): void {
    const focused = document.activeElement;
    onEnter();
    const refocus = () => {
      const popover = document.querySelector('.driver-popover');
      if (!live() || !popover || popover.contains(document.activeElement)) return;
      const keep = focused instanceof HTMLElement && focused.isConnected && popover.contains(focused);
      (keep ? focused : popover.querySelector<HTMLElement>('.driver-popover-next-btn'))?.focus();
    };
    setTimeout(refocus);
    afterNextRender(refocus, { injector: this.injector });
  }

    private markSeen(id: string): void {
    const key = this.storageKey();
    if (!key || this.hasSeen(id)) return;
    localStorage.setItem(key, JSON.stringify([...this.seenIds(), id]));
  }

  private seenIds(): string[] {
    const key = this.storageKey();
    if (!key) return [];
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  }

  // Una lista por cuenta: otra persona en el mismo navegador ve la guía su primera vez.
  private storageKey(): string | null {
    const username = this.auth.currentUser()?.username;
    return username ? `${STORAGE_PREFIX}${username.toLowerCase()}` : null;
  }
}

// Los modales de la CDK viven en la top layer (API Popover) y tapan cualquier z-index: si el paso
// está dentro de uno, el fondo y el globo de driver.js pasan a una capa popover abierta encima.
class TopLayer {
  private layer: HTMLElement | null = null;
  // driver.js vuelve a colgarlos de <body> en cada paso: se mueven en cuanto aparecen ahí.
  private observer: MutationObserver | null = null;
  // Mover el globo de nodo le quita el foco: se recuerda el último enfocado dentro para devolverlo.
  private lastFocus: HTMLElement | null = null;
  private readonly onFocusIn = (event: FocusEvent) => {
    if (event.target instanceof HTMLElement && event.target.closest('.driver-popover')) this.lastFocus = event.target;
  };

  lift(element?: Element): void {
    if (!this.layer) {
      if (!needsTopLayer(element)) return;
      this.layer = document.createElement('div');
      // Clase propia: driver.js borra las `.driver-layer` que quedan vacías al cambiar de paso.
      this.layer.className = 'app-tour-layer';
      this.layer.setAttribute('popover', 'manual');
      document.body.append(this.layer);
      this.observer = new MutationObserver(() => this.adopt());
      this.observer.observe(document.body, { childList: true });
      document.addEventListener('focusin', this.onFocusIn, true);
    }
    if (!this.layer.isConnected) document.body.append(this.layer);
    if (!this.layer.matches(':popover-open')) this.layer.showPopover();
    this.adopt();
  }

  close(): void {
    this.observer?.disconnect();
    this.observer = null;
    document.removeEventListener('focusin', this.onFocusIn, true);
    this.lastFocus = null;
    if (this.layer?.matches(':popover-open')) this.layer.hidePopover();
    this.layer?.remove();
    this.layer = null;
  }

  private adopt(): void {
    const loose = document.querySelectorAll('body > .driver-overlay, body > .driver-popover');
    if (!this.layer || !loose.length) return;
    this.layer.append(...loose);
    const lost = !document.activeElement || document.activeElement === document.body;
    if (lost && this.lastFocus?.isConnected && this.layer.contains(this.lastFocus)) this.lastFocus.focus();
  }
}

// Un desplegable abierto por la guía no cuenta: debe verse por encima del fondo oscuro.
function needsTopLayer(element?: Element): boolean {
  if (element && element.id !== 'driver-dummy-element') return !!element.closest('[popover]:popover-open');
  return !!document.querySelector('[popover]:popover-open:not(.app-tour-layer) [role="dialog"]');
}
