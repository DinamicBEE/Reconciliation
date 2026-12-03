import { DebugElement, getDebugNode } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { es_ES, provideNzI18n } from 'ng-zorro-antd/i18n';
import { NzOptionComponent, NzSelectComponent } from 'ng-zorro-antd/select';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ACTIVE_COUNTRY, provideCountry } from '../../../core/country/active-country';
import { MoneyPipe } from '../../../core/country/money.pipe';
import { CatalogService } from '../../../core/services/catalog.service';
import { CaptureRun, FolioRange, SalesApiService } from '../data/sales-api.service';
import { CaptureHistory } from './capture-history';

const STORES = [
  { id: 7, nombre: 'Centro' },
  { id: 8, nombre: 'Polanco' },
];

function folioRange(overrides: Partial<FolioRange> = {}): FolioRange {
  return {
    prefix: 'FE',
    docType: 1,
    folioMin: 100,
    folioMax: 110,
    receivedCount: 11,
    missingCount: 0,
    missingRanges: null,
    ...overrides,
  };
}

function run(id: number, overrides: Partial<CaptureRun> = {}): CaptureRun {
  return {
    id,
    ubicacionId: 7,
    businessDate: '2026-10-20',
    status: 'OK',
    declaredCount: 11,
    capturedCount: 11,
    insertedCount: 4,
    skippedCount: 7,
    failedCount: 0,
    capturedAmount: 1100,
    pages: 1,
    errorMessage: null,
    startedAt: '2026-10-21T02:00:00',
    finishedAt: '2026-10-21T02:01:00',
    createdBy: 'SERVICIO:captura-nocturna',
    folioRanges: [folioRange()],
    ...overrides,
  };
}

describe('CaptureHistory', () => {
  let fixture: ComponentFixture<CaptureHistory>;
  let api: { captures: ReturnType<typeof vi.fn<(store: number, date: string) => Observable<CaptureRun[]>>> };

  const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const money = (value: number) => norm(TestBed.runInInjectionContext(() => new MoneyPipe().transform(value)));
  // El drawer se pinta en el overlay del documento, fuera del host.
  const drawer = () => document.querySelector<HTMLElement>('.capture-history');
  const runRows = () => Array.from(drawer()!.querySelectorAll<HTMLTableRowElement>('tbody tr.ant-table-row'));
  const expandedRows = () => Array.from(drawer()!.querySelectorAll<HTMLTableRowElement>('tbody tr.ant-table-expanded-row'));
  const cellTexts = (row: HTMLTableRowElement) => Array.from(row.querySelectorAll('td')).map((td) => norm(td.textContent));
  const buttonByText = (text: string) =>
    Array.from(drawer()!.querySelectorAll<HTMLButtonElement>('button')).find((b) => norm(b.textContent) === text);

  async function setup(
    options: { open?: boolean; storeId?: number | null; date?: Date | null; runs?: () => Observable<CaptureRun[]>; stable?: boolean } = {},
  ): Promise<void> {
    api = { captures: vi.fn(options.runs ?? (() => of([run(2, { createdBy: 'MANUAL:usuario 15' }), run(1)]))) };
    TestBed.configureTestingModule({
      imports: [CaptureHistory],
      providers: [
        provideCountry(ACTIVE_COUNTRY),
        provideNzI18n(es_ES),
        provideNzDateFnsAdapter(),
        { provide: CatalogService, useValue: { ubicaciones: () => STORES } },
        { provide: SalesApiService, useValue: api },
      ],
    });
    fixture = TestBed.createComponent(CaptureHistory);
    fixture.componentRef.setInput('initialStoreId', options.storeId === undefined ? 8 : options.storeId);
    fixture.componentRef.setInput('initialDate', options.date === undefined ? new Date(2026, 9, 20) : options.date);
    fixture.componentRef.setInput('open', options.open ?? true);
    // Con la petición en vuelo la app no queda estable: solo se pinta.
    if (options.stable === false) {
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();
    } else {
      await fixture.whenStable();
    }
  }

  afterEach(() => {
    fixture?.destroy();
  });

  describe('carga', () => {
    it('cerrado no consulta nada', async () => {
      await setup({ open: false });
      expect(api.captures).not.toHaveBeenCalled();
    });

    it('al abrir consulta las corridas de la tienda y el día recibidos', async () => {
      await setup();
      expect(api.captures).toHaveBeenCalledExactlyOnceWith(8, '2026-10-20');
      expect(runRows()).toHaveLength(2);
    });

    it('sin tienda inicial usa la primera de la sesión', async () => {
      await setup({ storeId: null });
      expect(api.captures).toHaveBeenCalledExactlyOnceWith(7, '2026-10-20');
    });

    it('sin día no consulta y pide elegirlo', async () => {
      await setup({ date: null });
      expect(api.captures).not.toHaveBeenCalled();
      expect(drawer()!.textContent).toContain('Elige la tienda y el día.');
    });

    it('sin corridas ese día lo avisa', async () => {
      await setup({ runs: () => of([]) });
      expect(runRows()).toHaveLength(0);
      expect(drawer()!.textContent).toContain('No hay capturas el día 20/10/2026');
      expect(drawer()!.querySelector('[role="status"]')!.textContent!.trim()).toBe('No hay capturas el día 20/10/2026');
    });

    it('mientras responde el back muestra el loading y no la leyenda de vacío', async () => {
      const pending = new Subject<CaptureRun[]>();
      await setup({ runs: () => pending, stable: false });
      const spin = drawer()!.querySelector('nz-spin')!;
      expect(spin.querySelector('.ant-spin-spinning')).not.toBeNull();
      expect(spin.getAttribute('aria-busy')).toBe('true');
      expect(drawer()!.querySelector('[role="status"]')!.textContent!.trim()).toBe('Consultando capturas…');
      expect(drawer()!.textContent).not.toContain('No hay capturas el día');

      pending.next([]);
      pending.complete();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(spin.querySelector('.ant-spin-spinning')).toBeNull();
      expect(spin.getAttribute('aria-busy')).toBe('false');
      expect(drawer()!.textContent).toContain('No hay capturas el día 20/10/2026');
    });

    it('cambiar la tienda o el día en el drawer vuelve a consultar', async () => {
      await setup();
      const select = getDebugNode(drawer()!.querySelector('nz-select')) as DebugElement;
      const options = (select.componentInstance as NzSelectComponent).listOfNzOptionComponent
        .toArray()
        .map((opt: NzOptionComponent) => ({ value: opt.nzValue, label: opt.nzLabel }));
      expect(options).toEqual([
        { value: 7, label: 'Centro' },
        { value: 8, label: 'Polanco' },
      ]);

      select.triggerEventHandler('ngModelChange', 7);
      await fixture.whenStable();
      expect(api.captures).toHaveBeenLastCalledWith(7, '2026-10-20');

      (getDebugNode(drawer()!.querySelector('nz-date-picker')) as DebugElement).triggerEventHandler('ngModelChange', new Date(2026, 9, 19));
      await fixture.whenStable();
      expect(api.captures).toHaveBeenLastCalledWith(7, '2026-10-19');
    });
  });

  describe('corridas', () => {
    it('pinta inicio, origen, resultado y conteos de cada corrida', async () => {
      await setup();
      const [latest, older] = runRows().map(cellTexts);

      expect(latest.slice(1, 9)).toEqual(['21/10/2026 02:00', 'Manual (usuario 15)', 'Completa', '11', '11', '4', '0', money(1100)]);
      expect(older[2]).toBe('Captura nocturna');
    });

    it('sin respuesta de Facturiza los declarados van como "—" y el estado con su color', async () => {
      await setup({ runs: () => of([run(1, { declaredCount: null, status: 'ERROR' })]) });
      const row = runRows()[0];

      expect(cellTexts(row)[4]).toBe('—');
      expect(row.querySelector('nz-tag')!.classList).toContain('ant-tag-error');
      expect(norm(row.querySelector('nz-tag')!.textContent)).toBe('Con error');
    });

    it('la corrida más reciente abre expandida con sus series de folios y las demás cerradas', async () => {
      await setup();
      const [latest, older] = expandedRows();

      expect(latest.hidden).toBe(false);
      expect(latest.querySelector('app-folio-ranges')).not.toBeNull();
      expect(older.hidden).toBe(true);
    });

    it('el botón de expandir abre y cierra el detalle de una corrida', async () => {
      await setup();
      runRows()[1].querySelector<HTMLButtonElement>('button[nz-row-expand-button]')!.click();
      await fixture.whenStable();
      expect(expandedRows()[1].hidden).toBe(false);

      runRows()[0].querySelector<HTMLButtonElement>('button[nz-row-expand-button]')!.click();
      await fixture.whenStable();
      expect(expandedRows()[0].hidden).toBe(true);
    });

    it('el detalle muestra el mensaje de error y avisa si la corrida no recibió documentos', async () => {
      await setup({ runs: () => of([run(1, { status: 'ERROR', errorMessage: 'Facturiza no respondió', folioRanges: [] })]) });
      const detail = expandedRows()[0];

      expect(norm(detail.querySelector('.capture-history__message')?.textContent)).toBe('Facturiza no respondió');
      expect(detail.querySelector('app-folio-ranges')).toBeNull();
      expect(norm(detail.querySelector('.capture-history__empty')?.textContent)).toBe('La corrida no recibió documentos.');
    });
  });

  describe('folios no recibidos', () => {
    it('avisa que la aclaración corresponde a SoftLogic', async () => {
      await setup();
      const notice = drawer()!.querySelector('[role="note"]');
      expect(norm(notice?.textContent)).toContain('su aclaración corresponde a SoftLogic');
    });

    it('el chip suma los no recibidos y se marca como aviso solo si hay alguno', async () => {
      await setup({
        runs: () =>
          of([
            run(3, { folioRanges: [folioRange({ missingCount: 5 }), folioRange({ prefix: 'NC', docType: 2, missingCount: 2 })] }),
            run(2, { folioRanges: [folioRange({ missingCount: 0 })] }),
            run(1, { folioRanges: [folioRange({ missingCount: null })] }),
          ]),
      });
      const chips = runRows().map((row) => row.querySelector('.chip')!);

      expect(chips.map((chip) => norm(chip.textContent))).toEqual(['7', '0', '—']);
      expect(chips.map((chip) => chip.classList.contains('chip--warning'))).toEqual([true, false, false]);
    });
  });

  describe('errores', () => {
    it('si falla muestra el aviso y "Reintentar" (icono + label) vuelve a consultar', async () => {
      await setup({ runs: () => throwError(() => new Error('500')) });
      expect(drawer()!.textContent).toContain('No se pudieron cargar las capturas.');
      const retry = buttonByText('Reintentar')!;
      expect(retry.firstElementChild?.tagName.toLowerCase()).toBe('svg');

      api.captures.mockReturnValue(of([run(1)]));
      retry.click();
      await fixture.whenStable();

      expect(api.captures).toHaveBeenCalledTimes(2);
      expect(drawer()!.textContent).not.toContain('No se pudieron cargar las capturas.');
      expect(runRows()).toHaveLength(1);
    });
  });

  it('cerrar el drawer actualiza el modelo open', async () => {
    await setup();
    const opened: boolean[] = [];
    fixture.componentInstance.open.subscribe((value) => opened.push(value));

    document.querySelector<HTMLButtonElement>('.ant-drawer-close')!.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.open()).toBe(false);
    expect(opened).toEqual([false]);
  });
});
