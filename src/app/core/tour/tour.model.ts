/** Lado del elemento resaltado donde se abre el globo de un paso. */
export type TourSide = 'top' | 'right' | 'bottom' | 'left';

/**
 * Un paso de una guía: sin `element` se muestra centrado como introducción.
 *
 * @remarks `element` es un selector CSS; si no existe al arrancar, el paso se omite.
 */
export interface TourStep {
  element?: string;
  title: string;
  description: string;
  side?: TourSide;
  /** Alineación del globo sobre ese lado; por defecto `start`. */
  align?: 'start' | 'center' | 'end';
  /** Al mostrarse el paso (p. ej. desplegar un selector para que se vean sus opciones). */
  onEnter?: () => void;
  /** Al dejar el paso o cerrar la guía; debe deshacer lo de `onEnter`. */
  onLeave?: () => void;
}

/**
 * Guía de un módulo: `id` estable (se guarda como "vista" por usuario), nombre y pasos.
 *
 * @see docs/codigo/guias.md#definir-una-guia
 */
export interface TourDefinition {
  id: string;
  label: string;
  steps: readonly TourStep[];
}
