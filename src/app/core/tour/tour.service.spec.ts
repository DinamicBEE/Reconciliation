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

  afterEach(() => host.remove());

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
});
