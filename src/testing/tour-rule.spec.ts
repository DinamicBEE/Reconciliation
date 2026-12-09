import { TourDefinition, TourStep } from '../app/core/tour/tour.model';
import { SCREEN_REPLAY, tourRuleViolations } from './tour-rule';

const intro: TourStep = { title: 'Intro', description: 'Intro' };
const step = (n: number): TourStep => ({ element: `[data-tour="paso-${n}"]`, title: `Paso ${n}`, description: '' });
const replay = (element = SCREEN_REPLAY): TourStep => ({ element, title: 'Ver guía', description: '' });
const tour = (steps: TourStep[]): TourDefinition => ({ id: 'prueba', label: 'Prueba', steps });
const middle = (count: number) => Array.from({ length: count }, (_, i) => step(i + 1));

describe('tourRuleViolations', () => {
  it('acepta intro + 6 a 8 pasos + "Ver guía"', () => {
    expect(tourRuleViolations(tour([intro, ...middle(6), replay()]))).toEqual([]);
    expect(tourRuleViolations(tour([intro, ...middle(8), replay()]))).toEqual([]);
  });

  it('en un modal acepta su propio botón como último paso', () => {
    const modalReplay = '[data-tour="modal-replay"]';

    expect(tourRuleViolations(tour([intro, ...middle(6), replay(modalReplay)]), modalReplay)).toEqual([]);
    expect(tourRuleViolations(tour([intro, ...middle(6), replay()]), modalReplay)).toHaveLength(1);
  });

  it('detecta intro con elemento, último paso equivocado y pasos intermedios sin elemento', () => {
    const steps = [step(0), ...middle(5), intro, step(9)];

    expect(tourRuleViolations(tour(steps))).toHaveLength(3);
  });

  it('detecta pocos o demasiados pasos intermedios', () => {
    expect(tourRuleViolations(tour([intro, ...middle(5), replay()]))).toHaveLength(1);
    expect(tourRuleViolations(tour([intro, ...middle(9), replay()]))).toHaveLength(2);
  });
});
