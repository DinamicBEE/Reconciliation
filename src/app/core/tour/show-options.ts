import { NzSelectComponent } from 'ng-zorro-antd/select';
import { TourStep } from './tour.model';

/** `onEnter` y `onLeave` de un paso. */
export type TourStepHooks = Pick<TourStep, 'onEnter' | 'onLeave'>;

/**
 * Despliega los selectores del paso para que se vean sus opciones y los cierra al salir.
 *
 * @remarks Los bloqueados (`nzDisabled`) no se abren. Regla en `docs/codigo/guias.md#estructura-de-pasos`.
 */
export function showOptions(...selects: (() => NzSelectComponent | undefined)[]): TourStepHooks {
  const setOpen = (open: boolean) =>
    selects.forEach((select) => {
      const target = select();
      if (target && !(open && target.nzDisabled)) target.setOpenState(open);
    });
  return { onEnter: () => setOpen(true), onLeave: () => setOpen(false) };
}
