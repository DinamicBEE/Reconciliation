import { DestroyRef, Injector, afterNextRender, effect, inject, untracked } from '@angular/core';
import { TourDefinition } from './tour.model';
import { TourService } from './tour.service';

/**
 * Declara la guía de la pantalla (llamar en el constructor del componente de la ruta).
 *
 * @remarks La guía queda disponible en "Ver guía" mientras la pantalla esté montada y se abre sola
 * la primera vez, cuando `ready()` es verdadero (p. ej. al terminar de cargar la tabla).
 * @see docs/codigo/guias.md#definir-una-guia
 */
export function registerTour(tour: TourDefinition, options: { ready?: () => boolean } = {}): void {
  const tours = inject(TourService);
  const injector = inject(Injector);
  const ready = options.ready ?? (() => true);
  let launched = false;

  tours.setActive(tour);
  inject(DestroyRef).onDestroy(() => tours.clearActive(tour.id));

  const watcher = effect(() => {
    if (launched || !ready()) return;
    launched = true;
    untracked(() => afterNextRender(() => void tours.startIfFirstTime(tour), { injector }));
    watcher.destroy();
  });
}
