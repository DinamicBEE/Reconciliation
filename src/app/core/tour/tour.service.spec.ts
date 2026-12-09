import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Config } from 'driver.js';
import { AuthService } from '../auth/auth.service';
import { TourDefinition } from './tour.model';
import { TourService } from './tour.service';

// driver.js simulado: guarda la config de cada apertura para disparar `onDestroyed` a mano.
const driverMock = vi.hoisted(() => {
  const configs: Config[] = [];
  const drive = vi.fn();
  const destroy = vi.fn(() => configs.at(-1)?.onDestroyed?.(undefined, {} as never, {} as never));
  const driver = vi.fn((config: Config) => {
    configs.push(config);
    return { drive, destroy };
  });
  return { configs, drive, destroy, driver };
});
vi.mock('driver.js', () => ({ driver: driverMock.driver }));

const TOUR: TourDefinition = {
  id: 'roles-permisos',
  label: 'Roles y permisos',
  steps: [
    { title: 'Intro', description: 'Sin elemento: centrado' },
    { element: '[data-tour="presente"]', title: 'Presente', description: 'Existe en el DOM', side: 'bottom' },
    { element: '[data-tour="ausente"]', title: 'Ausente', description: 'No existe en el DOM' },
  ],
};

const OTHER: TourDefinition = { id: 'otra', label: 'Otra', steps: [{ title: 'Otra', description: 'Otra' }] };

describe('TourService', () => {
  let service: TourService;
  let username: ReturnType<typeof signal<string | null>>;
  let host: HTMLElement;

  const lastConfig = () => driverMock.configs.at(-1)!;
  const closeTour = () => lastConfig().onDestroyed!(undefined, {} as never, {} as never);

  beforeEach(() => {
    localStorage.clear();
    driverMock.configs.length = 0;
    driverMock.driver.mockClear();
    driverMock.drive.mockClear();
    driverMock.destroy.mockClear();

    host = document.createElement('div');
    host.innerHTML = '<button type="button" data-tour="presente">Presente</button>';
    document.body.appendChild(host);

    username = signal<string | null>('Ana.Perez');
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthService,
          useValue: { currentUser: () => (username() ? { username: username() } : null) },
        },
      ],
    });
    service = TestBed.inject(TourService);
  });

  afterEach(() => {
    // Cierra las guías que quedaron abiertas: quita el listener de Esc que cada una deja en window.
    driverMock.configs.forEach((config) => config.onDestroyed?.(undefined, {} as never, {} as never));
    host.remove();
  });

  describe('guía activa', () => {
    it('sin pantalla registrada no hay guía activa', () => {
      expect(service.active()).toBeNull();
      expect(service.hasActive()).toBe(false);
    });

    it('setActive publica la guía de la pantalla', () => {
      service.setActive(TOUR);

      expect(service.active()).toBe(TOUR);
      expect(service.hasActive()).toBe(true);
    });

    it('clearActive con el id de la guía activa la quita', () => {
      service.setActive(TOUR);
      service.clearActive(TOUR.id);

      expect(service.hasActive()).toBe(false);
    });

    it('clearActive con otro id no toca la guía de la pantalla actual', () => {
      service.setActive(TOUR);
      service.clearActive(OTHER.id);

      expect(service.active()).toBe(TOUR);
    });

    it('un modal pone su guía encima de la de la pantalla y al quitarla vuelve la de abajo', () => {
      service.setActive(TOUR);
      service.setActive(OTHER);
      expect(service.active()).toBe(OTHER);

      service.clearActive(OTHER.id);
      expect(service.active()).toBe(TOUR);
    });

    it('quitar una guía de abajo deja la de arriba como activa', () => {
      service.setActive(TOUR);
      service.setActive(OTHER);
      service.clearActive(TOUR.id);

      expect(service.active()).toBe(OTHER);
      service.clearActive(OTHER.id);
      expect(service.hasActive()).toBe(false);
    });

    it('registrar de nuevo una guía no la duplica: la sube a la cima', () => {
      service.setActive(TOUR);
      service.setActive(OTHER);
      service.setActive(TOUR);
      expect(service.active()).toBe(TOUR);

      service.clearActive(TOUR.id);
      expect(service.active()).toBe(OTHER);
      service.clearActive(OTHER.id);
      expect(service.hasActive()).toBe(false);
    });
  });

  describe('start', () => {
    it('sin guía indicada ni activa no abre nada', async () => {
      await service.start();

      expect(driverMock.driver).not.toHaveBeenCalled();
      expect(service.running()).toBe(false);
    });

    it('sin argumento abre la guía activa', async () => {
      service.setActive(TOUR);
      await service.start();

      expect(driverMock.driver).toHaveBeenCalledTimes(1);
      expect(driverMock.drive).toHaveBeenCalledTimes(1);
      expect(service.running()).toBe(true);
    });

    it('omite los pasos cuyo elemento no está en el DOM y traduce los textos', async () => {
      await service.start(TOUR);

      const config = lastConfig();
      expect(config.steps!.map((s) => s.popover?.title)).toEqual(['Intro', 'Presente']);
      expect(config.steps![1]).toMatchObject({
        element: '[data-tour="presente"]',
        popover: { description: 'Existe en el DOM', side: 'bottom' },
      });
      expect(config).toMatchObject({ nextBtnText: 'Siguiente', prevBtnText: 'Anterior', doneBtnText: 'Terminar' });
    });

    it('sin pasos visibles no abre la guía', async () => {
      await service.start({ id: 'vacia', label: 'Vacía', steps: [{ element: '#no-existe', title: 'x', description: 'x' }] });

      expect(driverMock.driver).not.toHaveBeenCalled();
      expect(service.running()).toBe(false);
    });

    it('no abre una segunda guía mientras otra está corriendo', async () => {
      await service.start(TOUR);
      await service.start(OTHER);

      expect(driverMock.driver).toHaveBeenCalledTimes(1);
    });

    it('al cerrarla la marca como vista por usuario (en minúsculas) y deja de correr', async () => {
      await service.start(TOUR);
      closeTour();

      expect(service.running()).toBe(false);
      expect(service.hasSeen(TOUR.id)).toBe(true);
      expect(JSON.parse(localStorage.getItem('conciliation-tour-seen:ana.perez')!)).toEqual([TOUR.id]);
    });

    it('al cerrarla devuelve el foco al elemento que lo tenía', async () => {
      const trigger = host.querySelector<HTMLButtonElement>('button')!;
      trigger.focus();
      await service.start(TOUR);
      (document.activeElement as HTMLElement | null)?.blur();
      closeTour();

      expect(document.activeElement).toBe(trigger);
    });

    it('tras cerrarla se puede volver a abrir', async () => {
      await service.start(TOUR);
      closeTour();
      await service.start(TOUR);

      expect(driverMock.driver).toHaveBeenCalledTimes(2);
    });

    it('si driver.js falla deja de correr y se puede reintentar', async () => {
      driverMock.driver.mockImplementationOnce(() => {
        throw new Error('fallo');
      });
      await service.start(TOUR);

      expect(service.running()).toBe(false);
      await service.start(TOUR);
      expect(driverMock.drive).toHaveBeenCalledTimes(1);
    });

    it('clearActive cierra la guía abierta de esa pantalla', async () => {
      service.setActive(TOUR);
      await service.start();
      service.clearActive(TOUR.id);

      expect(driverMock.destroy).toHaveBeenCalledTimes(1);
      expect(service.running()).toBe(false);
    });

    it('quitar la guía de la pantalla de abajo no cierra la del modal que está corriendo', async () => {
      service.setActive(TOUR);
      service.setActive(OTHER);
      await service.start();
      service.clearActive(TOUR.id);

      expect(driverMock.destroy).not.toHaveBeenCalled();
      expect(service.running()).toBe(true);
      expect(service.active()).toBe(OTHER);
    });

    it('cerrar el modal cierra su guía abierta y vuelve la de la pantalla', async () => {
      service.setActive(TOUR);
      service.setActive(OTHER);
      await service.start();
      service.clearActive(OTHER.id);

      expect(driverMock.destroy).toHaveBeenCalledTimes(1);
      expect(service.running()).toBe(false);
      expect(service.active()).toBe(TOUR);
    });

    it('si se sale de la pantalla mientras carga driver.js, no abre la guía', async () => {
      service.setActive(TOUR);
      const pending = service.start();
      service.clearActive(TOUR.id);
      await pending;

      expect(driverMock.driver).not.toHaveBeenCalled();
      expect(service.running()).toBe(false);
    });
  });

  describe('vistas por usuario', () => {
    it('startIfFirstTime abre la guía la primera vez y no después de verla', async () => {
      await service.startIfFirstTime(TOUR);
      closeTour();
      await service.startIfFirstTime(TOUR);

      expect(driverMock.driver).toHaveBeenCalledTimes(1);
    });

    it('otra cuenta en el mismo navegador sí ve la guía', async () => {
      await service.start(TOUR);
      closeTour();
      username.set('luis');

      expect(service.hasSeen(TOUR.id)).toBe(false);
      await service.startIfFirstTime(TOUR);
      expect(driverMock.driver).toHaveBeenCalledTimes(2);
    });

    it('conserva las guías ya vistas al marcar una nueva', async () => {
      localStorage.setItem('conciliation-tour-seen:ana.perez', JSON.stringify([OTHER.id]));
      await service.start(TOUR);
      closeTour();

      expect(JSON.parse(localStorage.getItem('conciliation-tour-seen:ana.perez')!)).toEqual([OTHER.id, TOUR.id]);
    });

    it('un valor corrupto en localStorage cuenta como ninguna vista', () => {
      localStorage.setItem('conciliation-tour-seen:ana.perez', '{no es json');
      expect(service.hasSeen(TOUR.id)).toBe(false);

      localStorage.setItem('conciliation-tour-seen:ana.perez', JSON.stringify({ id: TOUR.id }));
      expect(service.hasSeen(TOUR.id)).toBe(false);
    });

    it('sin sesión no guarda nada y la guía se considera no vista', async () => {
      username.set(null);
      await service.start(TOUR);
      closeTour();

      expect(service.hasSeen(TOUR.id)).toBe(false);
      expect(localStorage.length).toBe(0);
    });
  });

  describe('pasos con onEnter / onLeave', () => {
    let onEnter: ReturnType<typeof vi.fn<() => void>>;
    let onLeave: ReturnType<typeof vi.fn<() => void>>;
    const FILTERS: TourDefinition = {
      id: 'filtros',
      label: 'Filtros',
      steps: [
        { title: 'Intro', description: 'Intro' },
        { element: '[data-tour="presente"]', title: 'Filtros', description: 'Abre', side: 'bottom', align: 'end' },
      ],
    };
    const step = (i: number) => lastConfig().steps![i];
    const highlight = (i: number) => step(i).onHighlighted?.(undefined, step(i), {} as never);
    const deselect = (i: number) => step(i).onDeselected?.(undefined, step(i), {} as never);

    beforeEach(async () => {
      onEnter = vi.fn<() => void>();
      onLeave = vi.fn<() => void>();
      await service.start({ ...FILTERS, steps: [FILTERS.steps[0], { ...FILTERS.steps[1], onEnter, onLeave }] });
      vi.useFakeTimers();
    });

    afterEach(() => vi.useRealTimers());

    it('respeta align y usa "start" por defecto', () => {
      expect(step(0).popover?.align).toBe('start');
      expect(step(1).popover?.align).toBe('end');
    });

    it('onEnter se difiere al siguiente ciclo tras resaltar el paso', () => {
      highlight(1);
      expect(onEnter).not.toHaveBeenCalled();

      vi.advanceTimersToNextTimer();
      expect(onEnter).toHaveBeenCalledTimes(1);
    });

    describe('foco tras onEnter', () => {
      let select: HTMLInputElement;
      let prev: HTMLButtonElement;
      let next: HTMLButtonElement;

      // Globo de driver.js simulado y un selector que se roba el foco al abrirse.
      beforeEach(() => {
        const popover = document.createElement('div');
        popover.className = 'driver-popover';
        popover.innerHTML =
          '<button class="driver-popover-prev-btn">Anterior</button><button class="driver-popover-next-btn">Siguiente</button>';
        select = document.createElement('input');
        host.append(popover, select);
        prev = popover.querySelector('.driver-popover-prev-btn')!;
        next = popover.querySelector('.driver-popover-next-btn')!;
        onEnter.mockImplementation(() => select.focus());
      });

      it('lo devuelve al botón del globo que lo tenía', () => {
        prev.focus();
        highlight(1);
        vi.advanceTimersToNextTimer();
        expect(document.activeElement).toBe(select);

        vi.advanceTimersToNextTimer();
        expect(document.activeElement).toBe(prev);
      });

      it('si antes estaba fuera del globo, lo lleva a "Siguiente"', () => {
        host.querySelector<HTMLButtonElement>('[data-tour="presente"]')!.focus();
        highlight(1);
        vi.runAllTimers();

        expect(document.activeElement).toBe(next);
      });

      it('no lo mueve si el paso ya terminó', () => {
        prev.focus();
        highlight(1);
        vi.advanceTimersToNextTimer();
        deselect(1);
        vi.runAllTimers();

        expect(document.activeElement).toBe(select);
      });

      it('no lo mueve si ya está dentro del globo', () => {
        host.querySelector<HTMLButtonElement>('[data-tour="presente"]')!.focus();
        onEnter.mockImplementation(() => prev.focus());
        highlight(1);
        vi.runAllTimers();

        expect(document.activeElement).toBe(prev);
      });
    });

    it('dejar el paso cancela el onEnter pendiente y llama onLeave', () => {
      highlight(1);
      deselect(1);
      vi.runAllTimers();

      expect(onEnter).not.toHaveBeenCalled();
      expect(onLeave).toHaveBeenCalledTimes(1);
    });

    it('un paso sin onEnter no programa nada al resaltarse', () => {
      highlight(0);

      expect(vi.getTimerCount()).toBe(0);
    });

    it('cerrar la guía a media guía deshace lo de onEnter', () => {
      highlight(1);
      vi.runAllTimers();
      closeTour();

      expect(onLeave).toHaveBeenCalledTimes(1);
    });
  });

  describe('Esc desde el globo', () => {
    let popover: HTMLElement;
    let outerKeydown: ReturnType<typeof vi.fn<(event: KeyboardEvent) => void>>;

    const press = (target: Element, key = 'Escape') =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

    beforeEach(() => {
      popover = document.createElement('div');
      popover.className = 'driver-popover';
      popover.innerHTML = '<button type="button">Siguiente</button>';
      host.appendChild(popover);
      outerKeydown = vi.fn<(event: KeyboardEvent) => void>();
      document.addEventListener('keydown', outerKeydown);
    });

    afterEach(() => document.removeEventListener('keydown', outerKeydown));

    it('dentro del globo cierra la guía y no deja pasar la tecla', async () => {
      await service.start(TOUR);
      press(popover.querySelector('button')!);

      expect(driverMock.destroy).toHaveBeenCalledTimes(1);
      expect(service.running()).toBe(false);
      expect(outerKeydown).not.toHaveBeenCalled();
    });

    it('fuera del globo no hace nada', async () => {
      await service.start(TOUR);
      press(host.querySelector('[data-tour="presente"]')!);

      expect(driverMock.destroy).not.toHaveBeenCalled();
      expect(outerKeydown).toHaveBeenCalledTimes(1);
    });

    it('otra tecla dentro del globo no hace nada', async () => {
      await service.start(TOUR);
      press(popover, 'Enter');

      expect(driverMock.destroy).not.toHaveBeenCalled();
      expect(outerKeydown).toHaveBeenCalledTimes(1);
    });

    it('cerrada la guía deja de escuchar', async () => {
      await service.start(TOUR);
      closeTour();
      press(popover);

      expect(driverMock.destroy).not.toHaveBeenCalled();
      expect(outerKeydown).toHaveBeenCalledTimes(1);
    });

    it('si driver.js falla al arrancar no queda escuchando', async () => {
      driverMock.drive.mockImplementationOnce(() => {
        throw new Error('fallo');
      });
      await service.start(TOUR);
      press(popover);

      expect(service.running()).toBe(false);
      expect(driverMock.destroy).not.toHaveBeenCalled();
    });
  });

  describe('capa superior (modales de la CDK)', () => {
    // jsdom no implementa la API Popover: se simula con un atributo y se traduce `:popover-open`.
    const OPEN = 'data-test-popover-open';
    const translate = (selector: string) => selector.replaceAll(':popover-open', `[${OPEN}]`);
    const originals = {
      matches: Element.prototype.matches,
      closest: Element.prototype.closest,
      querySelector: Document.prototype.querySelector,
    };

    beforeEach(() => {
      Element.prototype.matches = function (this: Element, s: string) {
        return originals.matches.call(this, translate(s));
      } as Element['matches'];
      Element.prototype.closest = function (this: Element, s: string) {
        return originals.closest.call(this, translate(s));
      } as Element['closest'];
      Document.prototype.querySelector = function (this: Document, s: string) {
        return originals.querySelector.call(this, translate(s));
      } as Document['querySelector'];
      Object.assign(HTMLElement.prototype, {
        showPopover(this: HTMLElement) {
          this.setAttribute(OPEN, '');
        },
        hidePopover(this: HTMLElement) {
          this.removeAttribute(OPEN);
        },
      });
    });

    afterEach(() => {
      Object.assign(Element.prototype, { matches: originals.matches, closest: originals.closest });
      Document.prototype.querySelector = originals.querySelector;
      const proto = HTMLElement.prototype as Partial<Pick<HTMLElement, 'showPopover' | 'hidePopover'>>;
      delete proto.showPopover;
      delete proto.hidePopover;
      document.querySelectorAll('.app-tour-layer, body > .driver-popover').forEach((n) => n.remove());
    });

    const layer = () => document.querySelector<HTMLElement>('.app-tour-layer');
    const render = (activeElement?: Element) =>
      lastConfig().onPopoverRender!({} as never, { state: { activeElement } } as never);
    const openModal = (withDialog: boolean) => {
      const modal = document.createElement('div');
      modal.setAttribute('popover', 'manual');
      modal.setAttribute(OPEN, '');
      const field = '<input data-tour="en-modal" />';
      modal.innerHTML = withDialog ? `<div role="dialog">${field}</div>` : field;
      host.appendChild(modal);
    };
    const dummy = () => Object.assign(document.createElement('div'), { id: 'driver-dummy-element' });

    it('un paso dentro de un popover abierto sube el globo a una capa propia', async () => {
      openModal(true);
      const loose = document.createElement('div');
      loose.className = 'driver-popover';
      document.body.appendChild(loose);
      await service.start(TOUR);
      render(host.querySelector('[data-tour="en-modal"]')!);

      expect(layer()!.getAttribute('popover')).toBe('manual');
      expect(layer()!.hasAttribute(OPEN)).toBe(true);
      expect(layer()!.contains(loose)).toBe(true);
    });

    it('un paso fuera de cualquier popover no crea la capa', async () => {
      openModal(true);
      await service.start(TOUR);
      render(host.querySelector('[data-tour="presente"]')!);

      expect(layer()).toBeNull();
    });

    it('un paso sin elemento sube la capa solo si hay un diálogo en un popover abierto', async () => {
      await service.start(TOUR);
      render(dummy());
      expect(layer()).toBeNull();

      openModal(false);
      render(dummy());
      expect(layer()).toBeNull();

      openModal(true);
      render(dummy());
      expect(layer()).not.toBeNull();
    });

    it('la propia capa abierta no cuenta como diálogo', async () => {
      const ownLayer = document.createElement('div');
      ownLayer.className = 'app-tour-layer';
      ownLayer.setAttribute('popover', 'manual');
      ownLayer.setAttribute(OPEN, '');
      ownLayer.innerHTML = '<div role="dialog"></div>';
      host.appendChild(ownLayer);
      await service.start(TOUR);
      render(dummy());

      expect(document.querySelectorAll('.app-tour-layer')).toHaveLength(1);
    });

    it('al cerrar la guía quita la capa', async () => {
      openModal(true);
      await service.start(TOUR);
      render(host.querySelector('[data-tour="en-modal"]')!);
      closeTour();

      expect(layer()).toBeNull();
    });

    describe('foco al mover el globo a la capa', () => {
      // Globo suelto en <body>, como lo deja driver.js en cada paso.
      const loosePopover = () => {
        const popover = document.createElement('div');
        popover.className = 'driver-popover';
        popover.innerHTML = '<button class="driver-popover-next-btn">Siguiente</button>';
        document.body.appendChild(popover);
        return popover.querySelector('button')!;
      };
      // Mover un nodo enfocado no lo desenfoca en jsdom: se simula como el navegador.
      const blurOnMove = (button: HTMLButtonElement) => {
        const append = HTMLElement.prototype.append;
        vi.spyOn(HTMLElement.prototype, 'append').mockImplementation(function (this: HTMLElement, ...nodes) {
          if (nodes.some((n) => n instanceof Node && n.contains(button))) button.blur();
          append.apply(this, nodes);
        });
      };

      afterEach(() => vi.restoreAllMocks());

      it('devuelve el foco al último elemento enfocado dentro del globo', async () => {
        openModal(true);
        await service.start(TOUR);
        render(host.querySelector('[data-tour="en-modal"]')!);
        const next = loosePopover();
        next.focus();
        blurOnMove(next);
        render(host.querySelector('[data-tour="en-modal"]')!);

        expect(layer()!.contains(next)).toBe(true);
        expect(document.activeElement).toBe(next);
      });

      it('no roba el foco si otro elemento ya lo tiene', async () => {
        openModal(true);
        await service.start(TOUR);
        render(host.querySelector('[data-tour="en-modal"]')!);
        const next = loosePopover();
        next.focus();
        const field = host.querySelector<HTMLInputElement>('[data-tour="en-modal"]')!;
        field.focus();
        render(field);

        expect(document.activeElement).toBe(field);
      });

      it('al cerrar la guía deja de escuchar el foco', async () => {
        openModal(true);
        await service.start(TOUR);
        const addListener = vi.spyOn(document, 'addEventListener');
        const removeListener = vi.spyOn(document, 'removeEventListener');
        render(host.querySelector('[data-tour="en-modal"]')!);
        const listener = addListener.mock.calls.find(([type]) => type === 'focusin')![1];
        closeTour();

        expect(removeListener).toHaveBeenCalledWith('focusin', listener, true);
      });
    });
  });

  it('al destruirse el servicio cierra la guía abierta', async () => {
    await service.start(TOUR);
    TestBed.resetTestingModule();

    expect(driverMock.destroy).toHaveBeenCalledTimes(1);
    expect(service.running()).toBe(false);
  });
});
