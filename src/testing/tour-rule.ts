import { TourDefinition } from '../app/core/tour/tour.model';

/** "Ver guía" del menú lateral: último paso de toda guía de pantalla. */
export const SCREEN_REPLAY = '[data-tour="tour-replay"]';

/**
 * Incumplimientos de la regla de guías: intro sin `element`, 6 a 8 pasos con `element`,
 * "Ver guía" al final (`replay`: el del menú o el botón propio del modal) y máximo 10 pasos.
 */
export function tourRuleViolations(tour: TourDefinition, replay = SCREEN_REPLAY): string[] {
  const { steps } = tour;
  const middle = steps.slice(1, -1);
  const violations: string[] = [];
  if (steps[0]?.element) violations.push(`el primer paso debe ser una intro sin element (${steps[0].element})`);
  if (steps.at(-1)?.element !== replay) violations.push(`el último paso debe ser ${replay} (${steps.at(-1)?.element})`);
  if (middle.length < 6 || middle.length > 8) violations.push(`debe tener de 6 a 8 pasos intermedios (${middle.length})`);
  if (steps.length > 10) violations.push(`máximo 10 pasos (${steps.length})`);
  middle.forEach((step, i) => {
    if (!step.element) violations.push(`el paso intermedio ${i + 2} ("${step.title}") no tiene element`);
  });
  return violations;
}
