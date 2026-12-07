import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { registerTour } from './register-tour';
import { TourDefinition } from './tour.model';
import { TourService } from './tour.service';

const TOUR: TourDefinition = { id: 'demo', label: 'Demo', steps: [{ title: 'Demo', description: 'Demo' }] };

// Estado de carga que controla cada prueba; `null` = sin opción `ready`.
const ready = signal<boolean | null>(false);

@Component({ selector: 'app-tour-host', template: '<p>pantalla</p>' })
class TourHost {
  constructor() {
    const isReady = ready();
    registerTour(TOUR, isReady === null ? {} : { ready: () => ready() === true });
  }
}

describe('registerTour', () => {
  let fixture: ComponentFixture<TourHost>;
  let tours: {
    setActive: ReturnType<typeof vi.fn>;
    clearActive: ReturnType<typeof vi.fn>;
    startIfFirstTime: ReturnType<typeof vi.fn>;
  };

  async function mount(initial: boolean | null) {
    ready.set(initial);
    tours = { setActive: vi.fn(), clearActive: vi.fn(), startIfFirstTime: vi.fn(() => Promise.resolve()) };
    TestBed.configureTestingModule({ providers: [{ provide: TourService, useValue: tours }] });
    fixture = TestBed.createComponent(TourHost);
    await fixture.whenStable();
  }

  it('al crear la pantalla publica su guía como activa', async () => {
    await mount(false);

    expect(tours.setActive).toHaveBeenCalledExactlyOnceWith(TOUR);
  });

  it('al destruir la pantalla quita su guía', async () => {
    await mount(false);
    fixture.destroy();

    expect(tours.clearActive).toHaveBeenCalledExactlyOnceWith(TOUR.id);
  });

  it('no arranca mientras ready() sea falso', async () => {
    await mount(false);

    expect(tours.startIfFirstTime).not.toHaveBeenCalled();
  });

  it('arranca después del render cuando ready() pasa a verdadero', async () => {
    await mount(false);
    ready.set(true);
    await fixture.whenStable();

    expect(tours.startIfFirstTime).toHaveBeenCalledExactlyOnceWith(TOUR);
  });

  it('arranca una sola vez aunque ready() vuelva a cambiar', async () => {
    await mount(true);
    ready.set(false);
    await fixture.whenStable();
    ready.set(true);
    await fixture.whenStable();

    expect(tours.startIfFirstTime).toHaveBeenCalledTimes(1);
  });

  it('sin opción ready arranca en el primer render', async () => {
    await mount(null);

    expect(tours.startIfFirstTime).toHaveBeenCalledExactlyOnceWith(TOUR);
  });
});
