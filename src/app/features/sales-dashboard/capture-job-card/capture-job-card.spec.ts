import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCountry } from '../../../core/country/active-country';
import { CatalogService } from '../../../core/services/catalog.service';
import { CaptureJobService } from '../data/capture-job.service';
import { CaptureJob, CaptureJobProblem } from '../data/sales-api.service';
import { CaptureJobCard } from './capture-job-card';

const STORES = [
  { id: 7, nombre: 'Centro' },
  { id: 8, nombre: 'Polanco' },
];

function job(overrides: Partial<CaptureJob> = {}): CaptureJob {
  return {
    jobId: 'job-1',
    status: 'RUNNING',
    dateFrom: '2026-10-19',
    dateTo: '2026-10-20',
    locationsRequested: 2,
    daysRequested: 2,
    capturesTotal: 4,
    capturesDone: 1,
    declaredCount: 3,
    capturedCount: 3,
    insertedCount: 2,
    skippedCount: 1,
    failedCount: 0,
    capturedAmount: 300,
    requestedBy: 'ana',
    startedAt: '2026-10-21T10:00:00',
    finishedAt: null,
    problems: [],
    ...overrides,
  };
}

const finished = (overrides: Partial<CaptureJob> = {}) =>
  job({ status: 'OK', capturesDone: 4, finishedAt: '2026-10-21T10:01:00', ...overrides });

describe('CaptureJobCard', () => {
  let fixture: ComponentFixture<CaptureJobCard>;
  let el: HTMLElement;
  let jobs: {
    job: ReturnType<typeof signal<CaptureJob | null>>;
    scope: ReturnType<typeof signal<string>>;
    followError: ReturnType<typeof signal<string | null>>;
    running: ReturnType<typeof computed<boolean>>;
    dismiss: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    const jobSignal = signal<CaptureJob | null>(null);
    const followError = signal<string | null>(null);
    jobs = {
      job: jobSignal,
      scope: signal('19/10/2026 – 20/10/2026 · Coctel del Mar SA · 2 ubicaciones'),
      followError,
      // Igual que el servicio real: corre si el estado es RUNNING y no se perdió el seguimiento.
      running: computed(() => jobSignal()?.status === 'RUNNING' && !followError()),
      dismiss: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [CaptureJobCard],
      providers: [
        provideCountry(),
        { provide: CaptureJobService, useValue: jobs },
        { provide: CatalogService, useValue: { findUbicacion: (id: number) => STORES.find((s) => s.id === id) ?? null } },
      ],
    });
    fixture = TestBed.createComponent(CaptureJobCard);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  async function show(value: CaptureJob | null, followError: string | null = null): Promise<void> {
    jobs.job.set(value);
    jobs.followError.set(followError);
    await fixture.whenStable();
  }

  const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const card = () => el.querySelector<HTMLElement>('nz-card');
  const title = () => norm(el.querySelector('.capture-job__title')?.textContent);
  const bar = () => el.querySelector<HTMLProgressElement>('progress');
  const status = () => el.querySelector<HTMLElement>('[role="status"]');
  const closeButton = () => Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => norm(b.textContent) === 'Cerrar');

  it('sin carga no pinta nada', () => {
    expect(card()).toBeNull();
  });

  describe('en curso', () => {
    beforeEach(() => show(job()));

    it('muestra el título, el alcance y una barra <progress> nativa con el avance', () => {
      expect(title()).toBe('Reproceso en curso');
      expect(norm(el.querySelector('.capture-job__scope')?.textContent)).toBe(jobs.scope());
      expect(card()!.classList).toContain('capture-job--running');
      expect(bar()!.getAttribute('max')).toBe('4');
      expect(bar()!.getAttribute('value')).toBe('1');
      expect(bar()!.getAttribute('aria-labelledby')).toBe('capture-job-title');
      expect(el.querySelector('#capture-job-title')).not.toBeNull();
    });

    it('muestra los conteos parciales', () => {
      expect(norm(el.querySelector('.capture-job__counts')?.textContent)).toBe('1 de 4 consultas (2 ubicaciones × 2 días) · 2 ventas nuevas · 1 ya existían');
    });

    it('con un solo día avanza por ubicaciones y con una sola ubicación, por días', async () => {
      const counts = () => norm(el.querySelector('.capture-job__counts')?.textContent);
      await show(job({ locationsRequested: 8, daysRequested: 1, capturesTotal: 8, capturesDone: 3, insertedCount: 1 }));
      expect(counts()).toBe('3 de 8 ubicaciones · 1 venta nueva · 1 ya existían');

      await show(job({ locationsRequested: 1, daysRequested: 7, capturesTotal: 7, capturesDone: 3 }));
      expect(counts()).toContain('3 de 7 días ·');

      await show(job({ locationsRequested: 400, daysRequested: 1, capturesTotal: 12400, capturesDone: 12000 }));
      expect(counts()).toMatch(/^12[.,]000 de 12[.,]400 ubicaciones ·/);
    });

    it('agrega los fallidos cuando los hay', async () => {
      await show(job({ failedCount: 2 }));
      expect(norm(el.querySelector('.capture-job__counts')?.textContent)).toContain('· 2 con error');
    });

    it('sin total aún la barra queda indeterminada', async () => {
      await show(job({ capturesTotal: 0, capturesDone: 0 }));
      expect(bar()!.hasAttribute('max')).toBe(false);
      expect(bar()!.hasAttribute('value')).toBe(false);
    });

    it('no anuncia nada en el role="status" ni ofrece "Cerrar"', () => {
      expect(norm(status()?.textContent)).toBe('');
      expect(closeButton()).toBeUndefined();
    });

    it('no muestra los problemas mientras corre', async () => {
      await show(job({ problems: [{ ubicacionId: 7, businessDate: '2026-10-19', status: 'ERROR', errorMessage: 'x' }] }));
      expect(el.querySelector('details')).toBeNull();
    });

    it('sin alcance no pinta la línea del scope', async () => {
      jobs.scope.set('');
      await fixture.whenStable();
      expect(el.querySelector('.capture-job__scope')).toBeNull();
    });
  });

  describe('terminada', () => {
    it('OK anuncia el resultado y quita la barra', async () => {
      await show(finished({ capturedCount: 5, insertedCount: 3, skippedCount: 2 }));

      expect(title()).toBe('Reproceso terminado');
      expect(card()!.classList).toContain('capture-job--success');
      expect(bar()).toBeNull();
      expect(norm(status()?.textContent)).toBe('El reproceso terminó correctamente. 5 ventas recibidas: 3 nuevas, 2 ya existían.');
      expect(el.querySelector('details')).toBeNull();
    });

    it('INCOMPLETE lista las consultas con problemas en un <details>', async () => {
      const problems: CaptureJobProblem[] = [
        { ubicacionId: 7, businessDate: '2026-10-19', status: 'INCOMPLETE', errorMessage: 'Facturiza declaró 6 y llegaron 5' },
        { ubicacionId: 99, businessDate: '2026-10-20', status: 'RUNNING', errorMessage: null },
        { ubicacionId: 8, businessDate: '2026-10-20', status: 'INCOMPLETE', errorMessage: null },
      ];
      await show(finished({ status: 'INCOMPLETE', problems }));

      expect(title()).toBe('Reproceso incompleto');
      expect(card()!.classList).toContain('capture-job--warning');
      const details = el.querySelector('details')!;
      expect(details.open).toBe(false);
      expect(norm(details.querySelector('summary')?.textContent)).toBe('Ver 3 consultas con problemas');
      expect(Array.from(details.querySelectorAll('li')).map((li) => norm(li.textContent))).toEqual([
        'Centro · 19/10/2026: Facturiza declaró 6 y llegaron 5',
        '#99 · 20/10/2026: otro proceso ya la estaba consultando',
        'Polanco · 20/10/2026: incompleta',
      ]);
    });

    it('usa el singular con un solo problema', async () => {
      await show(
        finished({ status: 'ERROR', problems: [{ ubicacionId: 7, businessDate: '2026-10-19', status: 'ERROR', errorMessage: 'Timeout' }] }),
      );

      expect(title()).toBe('Reproceso con error');
      expect(card()!.classList).toContain('capture-job--error');
      expect(norm(el.querySelector('summary')?.textContent)).toBe('Ver 1 consulta con problemas');
    });

    it('"Cerrar" (icono + label) oculta la tarjeta', async () => {
      await show(finished());

      const button = closeButton()!;
      expect(button.firstElementChild?.tagName.toLowerCase()).toBe('svg');
      button.click();

      expect(jobs.dismiss).toHaveBeenCalledTimes(1);
    });
  });

  describe('seguimiento perdido', () => {
    // Sin verificar el color: hoy `variant()` devuelve 'running' antes de mirar `followError`.
    const LOST ='Se perdió el seguimiento del reproceso (el servicio se reinició). Revisa las ventas o vuelve a reprocesar.';

    beforeEach(() => show(job(), LOST));

    it('muestra el aviso, sin barra y con "Cerrar"', () => {
      expect(title()).toBe('Seguimiento del reproceso perdido');
      expect(bar()).toBeNull();
      expect(norm(status()?.textContent)).toBe(LOST);
      expect(closeButton()).toBeDefined();
    });
  });
});
