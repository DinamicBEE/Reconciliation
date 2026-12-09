import { DestroyRef, Injector, afterNextRender, effect, inject, untracked } from '@angular/core';
import { TourDefinition } from './tour.model';
import { TourService } from './tour.service';

/** Cuándo está disponible la guía (`when`) y cuándo puede abrirse sola (`ready`). */
export interface RegisterTourOptions {
  ready?: () => boolean;
  when?: () => boolean;
}

/**
 * Declara la guía de la pantalla o del modal (llamar en el constructor del componente).
 *
 * @remarks Sin `when`, la guía vale mientras el componente esté montado; con `when` (p. ej. un modal
 * abierto), solo mientras sea verdadero. Se abre sola la primera vez, cuando `ready()` es verdadero.
 * @see docs/codigo/guias.md#definir-una-guia
 */
export function registerTour(tour: TourDefinition, options: RegisterTourOptions = {}): void {
  const tours = inject(TourService);
  const injector = inject(Injector);
  const ready = options.ready ?? (() => true);
  const when = options.when;
  let launched = false;

  inject(DestroyRef).onDestroy(() => tours.clearActive(tour.id));

  if (!when) {
    tours.setActive(tour);
    const watcher = effect(() => {
      if (launched || !ready()) return;
      launched = true;
      untracked(() => afterNextRender(() => void tours.startIfFirstTime(tour), { injector }));
      watcher.destroy();
    });
    return;
  }

  // Cada vez que `when` se cumple la guía vuelve a estar disponible; al dejar de cumplirse se quita.
  let registered = false;
  effect(() => {
    if (!when()) {
      launched = false;
      registered = false;
      untracked(() => tours.clearActive(tour.id));
      return;
    }
    if (!registered) {
      registered = true;
      untracked(() => tours.setActive(tour));
    }
    if (launched || !ready()) return;
    launched = true;
    untracked(() => afterNextRender(() => void tours.startIfFirstTime(tour), { injector }));
  });
}
