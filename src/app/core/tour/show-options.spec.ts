import { NzSelectComponent } from 'ng-zorro-antd/select';
import { showOptions } from './show-options';

// Doble mínimo de `NzSelectComponent`: solo lo que usa `showOptions`.
function select(disabled = false) {
  return { nzDisabled: disabled, setOpenState: vi.fn<(open: boolean) => void>() };
}
const ref = (target: ReturnType<typeof select> | undefined) => () => target as NzSelectComponent | undefined;

describe('showOptions', () => {
  it('onEnter despliega cada selector y onLeave los cierra', () => {
    const roles = select();
    const status = select();
    const hooks = showOptions(ref(roles), ref(status));

    hooks.onEnter!();
    expect(roles.setOpenState).toHaveBeenCalledExactlyOnceWith(true);
    expect(status.setOpenState).toHaveBeenCalledExactlyOnceWith(true);

    hooks.onLeave!();
    expect(roles.setOpenState).toHaveBeenLastCalledWith(false);
    expect(status.setOpenState).toHaveBeenLastCalledWith(false);
  });

  it('no abre un selector bloqueado, pero sí lo cierra al salir', () => {
    const blocked = select(true);
    const hooks = showOptions(ref(blocked));

    hooks.onEnter!();
    expect(blocked.setOpenState).not.toHaveBeenCalled();

    hooks.onLeave!();
    expect(blocked.setOpenState).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('ignora los selectores que aún no existen', () => {
    const roles = select();
    const hooks = showOptions(ref(undefined), ref(roles));

    expect(() => hooks.onEnter!()).not.toThrow();
    expect(() => hooks.onLeave!()).not.toThrow();
    expect(roles.setOpenState.mock.calls).toEqual([[true], [false]]);
  });

  it('lee el selector en cada llamada (p. ej. la primera fila tras recargar)', () => {
    let current = select();
    const first = current;
    const hooks = showOptions(() => current as unknown as NzSelectComponent);

    hooks.onEnter!();
    current = select();
    hooks.onLeave!();

    expect(first.setOpenState).toHaveBeenCalledExactlyOnceWith(true);
    expect(current.setOpenState).toHaveBeenCalledExactlyOnceWith(false);
  });
});
