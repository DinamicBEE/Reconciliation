import { Injectable, computed, inject, signal } from '@angular/core';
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
    try {
      const { driver } = await import('driver.js');
      if (this.pendingId !== tour.id) {
        this.runningState.set(false);
        return;
      }
      this.pendingId = null;
      this.runningId = tour.id;
      this.driver = driver({
        steps: steps.map((step) => ({
          element: step.element,
          popover: { title: step.title, description: step.description, side: step.side, align: 'start' },
        })),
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
        onPopoverRender: () => layer.lift(),
        onDestroyed: () => {
          layer.close();
          this.markSeen(tour.id);
          this.driver = null;
          this.runningId = null;
          this.runningState.set(false);
          if (returnFocus?.isConnected) returnFocus.focus();
        },
      });
      this.driver.drive();
    } catch {
      this.pendingId = null;
      this.runningId = null;
      this.driver = null;
      this.runningState.set(false);
    }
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

// Los modales de la CDK viven en la top layer (API Popover) y tapan cualquier z-index: si hay uno
// abierto, el fondo y el globo de driver.js pasan a una capa popover abierta encima.
class TopLayer {
  private layer: HTMLElement | null = null;
  // driver.js vuelve a colgarlos de <body> en cada paso: se mueven en cuanto aparecen ahí.
  private observer: MutationObserver | null = null;

  lift(): void {
    if (!this.layer) {
      if (!document.querySelector('[popover]:popover-open:not(.app-tour-layer)')) return;
      this.layer = document.createElement('div');
      // Clase propia: driver.js borra las `.driver-layer` que quedan vacías al cambiar de paso.
      this.layer.className = 'app-tour-layer';
      this.layer.setAttribute('popover', 'manual');
      document.body.append(this.layer);
      this.observer = new MutationObserver(() => this.adopt());
      this.observer.observe(document.body, { childList: true });
    }
    if (!this.layer.isConnected) document.body.append(this.layer);
    if (!this.layer.matches(':popover-open')) this.layer.showPopover();
    this.adopt();
  }

  close(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.layer?.matches(':popover-open')) this.layer.hidePopover();
    this.layer?.remove();
    this.layer = null;
  }

  private adopt(): void {
    const loose = document.querySelectorAll('body > .driver-overlay, body > .driver-popover');
    if (!this.layer || !loose.length) return;
    this.layer.append(...loose);
  }
}
