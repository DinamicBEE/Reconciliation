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
  private readonly activeState = signal<TourDefinition | null>(null);
  private readonly runningState = signal(false);
  /** Guía de la pantalla actual; `null` si la pantalla no tiene. */
  readonly active = this.activeState.asReadonly();
  readonly running = this.runningState.asReadonly();
  readonly hasActive = computed(() => this.activeState() !== null);

  private driver: Driver | null = null;
  // Guía que espera la carga de driver.js; salir de la pantalla la cancela antes de abrirse.
  private pendingId: string | null = null;

  /** La pantalla que se monta declara su guía (ver `registerTour`). */
  setActive(tour: TourDefinition): void {
    this.activeState.set(tour);
  }

  /** Al salir de la pantalla: quita su guía y cierra la que esté abierta. */
  clearActive(id: string): void {
    if (this.activeState()?.id !== id) return;
    this.activeState.set(null);
    this.pendingId = null;
    this.driver?.destroy();
  }

  hasSeen(id: string): boolean {
    return this.seenIds().includes(id);
  }

  /** Abre la guía solo si este usuario aún no la ha visto en este navegador. */
  async startIfFirstTime(tour: TourDefinition): Promise<void> {
    if (!this.hasSeen(tour.id)) await this.start(tour);
  }

  /** Abre la guía indicada o la de la pantalla actual; cerrarla (o terminarla) la marca como vista. */
  async start(tour: TourDefinition | null = this.activeState()): Promise<void> {
    if (!tour || this.runningState()) return;
    // Pasos cuyo elemento no está en pantalla (tabla vacía, sin permiso) se omiten.
    const steps = tour.steps.filter((step) => !step.element || document.querySelector(step.element));
    if (steps.length === 0) return;

    this.runningState.set(true);
    this.pendingId = tour.id;
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    try {
      const { driver } = await import('driver.js');
      if (this.pendingId !== tour.id) {
        this.runningState.set(false);
        return;
      }
      this.pendingId = null;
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
        onDestroyed: () => {
          this.markSeen(tour.id);
          this.driver = null;
          this.runningState.set(false);
          if (returnFocus?.isConnected) returnFocus.focus();
        },
      });
      this.driver.drive();
    } catch {
      this.pendingId = null;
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
