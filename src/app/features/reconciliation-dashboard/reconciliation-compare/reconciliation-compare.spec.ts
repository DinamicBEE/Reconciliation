import { formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { NzMessageService } from 'ng-zorro-antd/message';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ACTIVE_COUNTRY, provideCountry } from '../../../core/country/active-country';
import { MoneyPipe } from '../../../core/country/money.pipe';
import { PageHeaderService } from '../../../core/layout/header/page-header.service';
import { BankCatalogService, BankOption } from '../data/bank-catalog.service';
import {
  BankMatchAllResults,
  BankMatchCandidates,
  BankMatchItem,
  BankMatchSummary,
  BankReportApiService,
  ManualRelation,
  NetsuiteRequest,
  ReconciliationHeader,
  ResultsFilter,
} from '../data/bank-report-api.service';
import { MOCK_RECONCILIATION_RUNS } from '../../../../testing/fixtures/reconciliation-runs.fixture';
import { ReconciliationRunsStore } from '../data/reconciliation-runs.store';
import { UnreconcileService } from '../data/unreconcile.service';
import { LineDetail } from '../reconciliation-process/line-detail/line-detail';
import { ReconciliationCompare } from './reconciliation-compare';

// `localStorage` en memoria: aísla el store (en Node 26 el global puede no funcionar).
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    setItem: (key: string, value: string) => void data.set(key, String(value)),
  };
}

const BANCOLOMBIA: BankOption = { id: 1, code: 'BANCOLOMBIA', name: 'Bancolombia' };
const OTHER_BANK: BankOption = { id: 2, code: 'OTRO', name: 'Otro Banco' };

const SUMMARY: BankMatchSummary = {
  total: 1243,
  matches: { count: 1120, percent: 90.1 },
  differences: { count: 62, percent: 5 },
  unmatched: { count: 61, percent: 4.9 },
  toManage: { count: 123, percent: 9.9 },
};

function matchItem(
  id: number,
  reference: string,
  pos: number | null,
  bank: number | null,
  status: BankMatchItem['status'],
  description: string | null,
  rule: string | null = null,
): BankMatchItem {
  return { id, date: '2026-09-10', reference, description, pos, bank, difference: null, status, rule };
}

// Coincidencia, diferencia, solo POS (sin franquicia) y solo banco.
const ITEMS: BankMatchItem[] = [
  matchItem(1, 'AUT-1', 2000, 2000, 'MATCH', 'VISA', 'AUTH_DATE_AMOUNT'),
  matchItem(2, 'AUT-2', 1234.5, 1200, 'DIFFERENCE', 'MASTERCARD'),
  matchItem(3, 'AUT-3', 350, null, 'UNMATCHED', null),
  matchItem(4, 'AUT-4', null, 99.9, 'UNMATCHED', 'AMEX'),
];

const HEADER_7: ReconciliationHeader = {
  id: 7,
  code: 'CON-0007',
  store: { id: 10, name: 'Cóctel del Mar Chapinero' },
  periodStart: '2026-09-01',
  periodEnd: '2026-09-15',
  status: { code: 'por_conciliar', description: 'Por conciliar' },
  files: [{ fileId: 77, bank: 'BANCOLOMBIA', fileName: 'reporte.xlsx' }],
};

// Conciliación que la sesión no tiene (p. ej. tras recargar).
const HEADER_11: ReconciliationHeader = {
  ...HEADER_7,
  id: 11,
  code: 'CON-0011',
  store: { id: 20, name: 'Hipermar Fish H23E' },
  periodStart: '2026-10-01',
  periodEnd: '2026-10-15',
};

function results(items: BankMatchItem[] = ITEMS, header: ReconciliationHeader = HEADER_7): BankMatchAllResults {
  return { reconciliation: header, summary: SUMMARY, items };
}

// AUT-3 (solo POS) y AUT-4 (solo banco) relacionadas a mano en MANUAL-1.
const manual = (item: BankMatchItem): BankMatchItem => ({
  ...item,
  status: 'MATCH',
  group: 'MANUAL-1',
  action: 'RECONCILE',
  note: 'Pago agrupado del día',
});
const RELATED_ITEMS = [ITEMS[0], ITEMS[1], manual(ITEMS[2]), manual(ITEMS[3])];
const RELATION: ManualRelation = { group: 'MANUAL-1', difference: 250.1, items: [manual(ITEMS[2]), manual(ITEMS[3])], summary: SUMMARY };
const UNDONE: ManualRelation = { group: null, difference: null, items: [ITEMS[2], ITEMS[3]], summary: SUMMARY };

function httpError(status: number): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: null });
}

const PARENT = { label: 'Conciliación bancaria', path: '/conciliacion' };
const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

describe('ReconciliationCompare', () => {
  let fixture: ComponentFixture<ReconciliationCompare>;
  let el: HTMLElement;
  let banks: WritableSignal<readonly BankOption[]>;
  let ensureBanks: Mock<() => void>;
  let allResults: Mock<(id: string, filter?: ResultsFilter) => Observable<BankMatchAllResults>>;
  // Relaciones manuales que pide el detalle de la línea (modo back).
  let relationApi: {
    candidates: Mock<(id: string, itemId: string, search?: string, page?: number, pageSize?: number) => Observable<BankMatchCandidates>>;
    relate: Mock<(id: string, itemIds: readonly string[], note: string) => Observable<ManualRelation>>;
    undoRelation: Mock<(id: string, group: string) => Observable<ManualRelation>>;
  };
  let hasPermission: Mock<(key: string) => boolean>;
  let navigate: ReturnType<typeof vi.spyOn>;
  let unreconcile: { request: Mock<(id: string, reason: string) => void>; retry: Mock<(id: string) => void> };
  let message: { success: Mock<(text: string) => void>; info: Mock<(text: string) => void> };
  let store: ReconciliationRunsStore;

  beforeEach(async () => {
    // El store persiste en localStorage: uno en memoria por prueba.
    vi.stubGlobal('localStorage', memoryStorage());
    unreconcile = { request: vi.fn(), retry: vi.fn() };
    message = { success: vi.fn(), info: vi.fn() };
    banks = signal<readonly BankOption[]>([BANCOLOMBIA, OTHER_BANK]);
    ensureBanks = vi.fn();
    allResults = vi.fn(() => of(results()));
    relationApi = {
      candidates: vi.fn(() => of({ item: ITEMS[2], candidates: [ITEMS[3]], total: 1, page: 1, pageSize: 10 })),
      relate: vi.fn(() => of(RELATION)),
      undoRelation: vi.fn(() => of(UNDONE)),
    };
    hasPermission = vi.fn(() => true);

    await TestBed.configureTestingModule({
      imports: [ReconciliationCompare],
      providers: [
        provideRouter([{ path: 'detalle', children: [], data: { title: 'Comparativa POS vs. banco', parent: PARENT } }]),
        provideCountry(ACTIVE_COUNTRY),
        { provide: BankReportApiService, useValue: { allResults, ...relationApi } },
        {
          provide: BankCatalogService,
          useValue: {
            banks: banks.asReadonly(),
            ensureLoaded: ensureBanks,
            find: (code: string | null | undefined) => banks().find((bank) => bank.code === code) ?? null,
          },
        },
        { provide: AccessControlService, useValue: { hasPermission } },
        { provide: UnreconcileService, useValue: unreconcile },
        { provide: NzMessageService, useValue: message },
        { provide: AuthService, useValue: { currentUser: signal({ displayName: 'Ana López', username: 'ana' }) } },
      ],
    }).compileComponents();
    store = TestBed.inject(ReconciliationRunsStore);
    store.upsert(MOCK_RECONCILIATION_RUNS);

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/detalle');
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(ReconciliationCompare);
    el = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => vi.unstubAllGlobals());

  async function render(runId?: string): Promise<void> {
    if (runId !== undefined) fixture.componentRef.setInput('runId', runId);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const money = (value: number) => norm(TestBed.runInInjectionContext(() => new MoneyPipe().transform(value)));
  const pageHeader = () => TestBed.inject(PageHeaderService).header();
  const strip = () =>
    Array.from(el.querySelectorAll<HTMLElement>('.summary-strip__item')).map((item) => ({
      label: norm(item.querySelector('.summary-strip__label')?.textContent),
      value: norm(item.textContent).replace(norm(item.querySelector('.summary-strip__label')?.textContent), '').trim(),
    }));
  const filesLine = () => norm(el.querySelector('.compare-files')?.textContent);
  const shownRun = () => (fixture.componentInstance as unknown as { selectedRun(): { status: string } | null }).selectedRun();
  const kpiCards = () => Array.from(el.querySelectorAll<HTMLElement>('.result-kpis .status-card'));
  const kpi = (label: string) => kpiCards().find((card) => norm(card.querySelector('.status-card__label')?.textContent) === label)!;
  const bodyRows = () => Array.from(el.querySelectorAll<HTMLElement>('.table-card tbody tr:not(.ant-table-placeholder)'));
  const references = () => bodyRows().map((row) => norm(row.querySelector('.cell-title')?.textContent));
  // La celda de referencias se lee como "título subtítulo".
  const cellText = (td: HTMLElement) =>
    td.querySelector('.cell-title')
      ? `${norm(td.querySelector('.cell-title')!.textContent)} ${norm(td.querySelector('.cell-subtitle')?.textContent)}`
      : norm(td.textContent);
  const cells = (row: HTMLElement) => Array.from(row.querySelectorAll<HTMLElement>('td')).map(cellText);
  const buttonsLabeled = (label: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).filter((b) => norm(b.textContent) === label);
  const emptyState = () => el.querySelector<HTMLElement>('.compare-empty');

  describe('conciliación de la sesión con resultado', () => {
    beforeEach(() => render('CON-0007'));

    it('pide todo el resultado del cruce por el id y el catálogo de bancos', () => {
      expect(allResults).toHaveBeenCalledExactlyOnceWith('CON-0007');
      expect(ensureBanks).toHaveBeenCalledTimes(1);
    });

    it('no pinta la franja de datos generales: código, restaurante y periodo van en el encabezado', () => {
      expect(strip()).toEqual([]);
      expect(el.querySelector('.summary-card')).toBeNull();
      expect(pageHeader()!.subtitle).toBe('CON-0007 · Cóctel del Mar Chapinero · 01/09/2026 – 15/09/2026');
    });

    it('no lista los reportes del banco aparte', () => {
      expect(el.querySelector('.compare-files')).toBeNull();
      expect(filesLine()).toBe('');
    });

    it('le entrega al header "código · restaurante · periodo" como subtítulo, con el título de la ruta', () => {
      expect(pageHeader()).toEqual({
        title: 'Comparativa POS vs. banco',
        subtitle: 'CON-0007 · Cóctel del Mar Chapinero · 01/09/2026 – 15/09/2026',
        parent: PARENT,
        actions: null,
      });
    });

    it('al destruirse quita su subtítulo del header', () => {
      fixture.destroy();

      expect(pageHeader()).toMatchObject({ title: 'Comparativa POS vs. banco', subtitle: null });
    });

    it('muestra los 3 KPI con el conteo y el porcentaje del back', () => {
      expect(kpiCards().map((card) => norm(card.querySelector('.status-card__label')?.textContent))).toEqual([
        'Coincidencias',
        'Diferencias',
        'Sin coincidencias',
      ]);
      expect(norm(kpi('Coincidencias').querySelector('.status-card__value')?.textContent)).toBe(
        `${formatNumber(1120, ACTIVE_COUNTRY.locale)} (${formatNumber(90.1, ACTIVE_COUNTRY.locale, '1.1-1')}%)`,
      );
      expect(norm(kpi('Diferencias').querySelector('.status-card__percentage')?.textContent)).toBe(
        `(${formatNumber(5, ACTIVE_COUNTRY.locale, '1.1-1')}%)`,
      );
      for (const card of kpiCards()) {
        expect(card.getAttribute('role')).toBe('button');
        expect(card.getAttribute('aria-pressed')).toBe('false');
      }
    });

    it('pinta la tabla del cruce con referencia, canal, montos, estado y notas', () => {
      expect(references()).toEqual(['AUT-1', 'AUT-2', 'AUT-3', 'AUT-4']);

      const [match, , onlyPos, onlyBank] = bodyRows();
      expect(cells(match)).toEqual([
        '10/09/2026',
        'AUT-1 VISA',
        money(2000),
        money(2000),
        'Coincide',
        'Coincide por autorización, fecha e importe.',
      ]);
      // Sin franquicia el canal es el banco de los reportes.
      expect(cells(onlyPos)[1]).toBe('AUT-3 Bancolombia');
      expect(cells(onlyPos)[3]).toBe('—');
      expect(cells(onlyBank)[2]).toBe('—');
      expect(cells(onlyBank)[4]).toBe('Sin coincidencia');
    });

    it('la tabla es de solo lectura: sin checkboxes ni acciones por línea', () => {
      expect(el.querySelector('.table-card input[type="checkbox"]')).toBeNull();
      expect(el.querySelector('.table-card label[nz-checkbox]')).toBeNull();
      expect(el.querySelector('.table-card tbody button')).toBeNull();
    });

    it('un KPI pone sus líneas primero y lo marca como activo', () => {
      kpi('Sin coincidencias').click();
      fixture.detectChanges();

      expect(references()).toEqual(['AUT-3', 'AUT-4', 'AUT-1', 'AUT-2']);
      expect(kpi('Sin coincidencias').getAttribute('aria-pressed')).toBe('true');
      expect(kpi('Sin coincidencias').classList.contains('status-card--active')).toBe(true);
    });

    it('volver a pulsar el KPI activo quita el orden', () => {
      kpi('Diferencias').click();
      fixture.detectChanges();
      expect(references()[0]).toBe('AUT-2');

      kpi('Diferencias').click();
      fixture.detectChanges();

      expect(references()).toEqual(['AUT-1', 'AUT-2', 'AUT-3', 'AUT-4']);
      expect(kpi('Diferencias').getAttribute('aria-pressed')).toBe('false');
    });

    it('el KPI también responde a Enter y a Espacio', () => {
      kpi('Diferencias').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();
      expect(references()[0]).toBe('AUT-2');

      kpi('Sin coincidencias').dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
      fixture.detectChanges();
      expect(references().slice(0, 2)).toEqual(['AUT-3', 'AUT-4']);
    });

    it('con resultado muestra "Continuar conciliación" en el pie y navega al proceso', () => {
      const [button] = buttonsLabeled('Continuar conciliación');
      expect(el.querySelector('.compare-footer')).not.toBeNull();
      expect(button.firstElementChild?.tagName.toLowerCase()).toBe('svg');

      button.click();

      expect(hasPermission).toHaveBeenCalledWith('import_settlements');
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/conciliacion', 'CON-0007', 'proceso']);
    });

    it('no muestra el estado vacío', () => {
      expect(emptyState()).toBeNull();
    });
  });

  describe('paginación', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      matchItem(100 + i, `R-${String(i + 1).padStart(2, '0')}`, 10, i === 11 ? null : 10, i === 11 ? 'UNMATCHED' : 'MATCH', 'VISA'),
    );

    beforeEach(async () => {
      allResults.mockReturnValue(of(results(many)));
      await render('CON-0007');
    });

    it('muestra 10 líneas por página', () => {
      expect(bodyRows()).toHaveLength(10);
    });

    it('al pulsar un KPI regresa a la página 1 con sus líneas primero', () => {
      el.querySelectorAll<HTMLElement>('.ant-pagination-item')[1].click();
      fixture.detectChanges();
      expect(references()).toEqual(['R-11', 'R-12']);

      kpi('Sin coincidencias').click();
      fixture.detectChanges();

      expect(bodyRows()).toHaveLength(10);
      expect(references()[0]).toBe('R-12');
    });
  });

  describe('varios reportes del banco', () => {
    it('une los bancos (sin repetir) con " / " en las filas sin franquicia', async () => {
      allResults.mockReturnValue(
        of(
          results(ITEMS, {
            ...HEADER_7,
            files: [
              { fileId: 77, bank: 'BANCOLOMBIA', fileName: 'a.xlsx' },
              { fileId: 78, bank: 'OTRO', fileName: 'b.xlsx' },
              { fileId: 79, bank: 'BANCOLOMBIA', fileName: 'c.xlsx' },
            ],
          }),
        ),
      );
      await render('CON-0007');

      expect(el.querySelector('.compare-files')).toBeNull();
      expect(cells(bodyRows()[2])[1]).toBe('AUT-3 Bancolombia / Otro Banco');
    });

    it('un banco fuera del catálogo se muestra con su código en las filas sin franquicia', async () => {
      allResults.mockReturnValue(of(results(ITEMS, { ...HEADER_7, files: [{ fileId: 1, bank: 'NUEVO', fileName: 'x.xlsx' }] })));
      await render('CON-0007');

      expect(cells(bodyRows()[2])[1]).toBe('AUT-3 NUEVO');
    });

    it('con filas pero sin reportes, el canal de las filas sin franquicia es "Banco"', async () => {
      allResults.mockReturnValue(of(results(ITEMS, { ...HEADER_7, files: [] })));
      await render('CON-0007');

      expect(el.querySelector('.compare-files')).toBeNull();
      expect(cells(bodyRows()[2])[1]).toBe('AUT-3 Banco');
    });
  });

  describe('"Continuar conciliación"', () => {
    it('una conciliación conciliada no lo ofrece', async () => {
      allResults.mockReturnValue(of(results(ITEMS, { ...HEADER_7, status: { code: 'conciliado', description: '' } })));
      await render('CON-0001');

      expect(bodyRows()).toHaveLength(4);
      expect(buttonsLabeled('Continuar conciliación')).toHaveLength(0);
      // El pie solo ofrece "Desconciliar".
      expect(norm(el.querySelector('.compare-footer')?.textContent)).toBe('Desconciliar');
    });

    it('sin el permiso import_settlements no lo ofrece', async () => {
      hasPermission.mockReturnValue(false);
      await render('CON-0007');

      expect(buttonsLabeled('Continuar conciliación')).toHaveLength(0);
    });

    it('con import_settlements pero sin match_reconciliation no lo ofrece', async () => {
      hasPermission.mockImplementation((key) => key !== 'match_reconciliation');
      await render('CON-0007');

      expect(buttonsLabeled('Continuar conciliación')).toHaveLength(0);
    });

    it('una conciliada sin undo_reconciliation no ofrece "Desconciliar"', async () => {
      hasPermission.mockImplementation((key) => key !== 'undo_reconciliation');
      allResults.mockReturnValue(of(results(ITEMS, { ...HEADER_7, status: { code: 'conciliado', description: '' } })));
      await render('CON-0001');

      expect(buttonsLabeled('Desconciliar')).toHaveLength(0);
    });

    it('una desconciliada (solo en la sesión) no lo ofrece', async () => {
      await render('CON-0003');

      expect(buttonsLabeled('Continuar conciliación')).toHaveLength(0);
    });
  });

  describe('sin filas del cruce', () => {
    it('sin reportes dice que aún no tiene reportes del banco y ofrece continuar', async () => {
      allResults.mockReturnValue(of(results([], { ...HEADER_7, files: [] })));
      await render('CON-0007');

      expect(norm(emptyState()?.textContent)).toContain('Esta conciliación aún no tiene reportes del banco.');
      expect(el.querySelector('.result-kpis')).toBeNull();
      expect(el.querySelector('nz-table')).toBeNull();
      expect(el.querySelector('.compare-footer')).toBeNull();

      buttonsLabeled('Continuar conciliación')[0].click();
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/conciliacion', 'CON-0007', 'proceso']);
    });

    it('con reportes dice que aún no se cruzan', async () => {
      allResults.mockReturnValue(of(results([])));
      await render('CON-0007');

      expect(norm(emptyState()?.textContent)).toContain('Los reportes aún no se cruzan contra las ventas.');
    });

    it('conciliada y sin filas no ofrece continuar', async () => {
      allResults.mockReturnValue(of(results([], { ...HEADER_7, status: { code: 'conciliado', description: 'Conciliado' } })));
      await render('CON-0001');

      expect(emptyState()).not.toBeNull();
      expect(buttonsLabeled('Continuar conciliación')).toHaveLength(0);
    });
  });

  describe('conciliación que no está en la sesión', () => {
    it('arma la corrida con el encabezado del resultado; sin fecha de creación ni empresa', async () => {
      allResults.mockReturnValue(of(results(ITEMS, HEADER_11)));
      await render('11');

      expect(allResults).toHaveBeenCalledExactlyOnceWith('11');
      expect(shownRun()?.status).toBe('pendiente');
      expect(pageHeader()!.subtitle).toBe('CON-0011 · Hipermar Fish H23E · 01/10/2026 – 15/10/2026');

      buttonsLabeled('Continuar conciliación')[0].click();
      expect(navigate).toHaveBeenCalledWith(['/conciliacion', '11', 'proceso']);
    });

    it('mientras llega el resultado muestra "Cargando la conciliación…"', async () => {
      const pending = new Subject<BankMatchAllResults>();
      allResults.mockReturnValue(pending);
      fixture.componentRef.setInput('runId', '11');
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();

      expect(norm(el.textContent)).toBe('Cargando la conciliación…');

      pending.next(results(ITEMS, HEADER_11));
      pending.complete();
      await render();

      expect(el.textContent).not.toContain('Cargando la conciliación…');
      expect(bodyRows()).toHaveLength(4);
    });

    it('si el back no la encuentra muestra el aviso con el enlace a conciliación', async () => {
      allResults.mockReturnValue(throwError(() => httpError(404)));
      await render('11');

      expect(el.textContent).toContain('Esta conciliación no existe.');
      expect(el.querySelector('a[href="/conciliacion"]')?.textContent?.trim()).toBe('Volver a conciliación');
      expect(pageHeader()!.subtitle).toBeNull();
    });

    it('sin runId no pide nada y muestra el aviso de inexistente', async () => {
      await render();

      expect(allResults).not.toHaveBeenCalled();
      expect(el.textContent).toContain('Esta conciliación no existe.');
    });
  });

  describe('carga y error del resultado de una conciliación de la sesión', () => {
    it('mientras llega muestra el encabezado y "Cargando el resultado del cruce…"', async () => {
      allResults.mockReturnValue(new Subject<BankMatchAllResults>());
      fixture.componentRef.setInput('runId', 'CON-0007');
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();

      expect(pageHeader()!.subtitle).toContain('CON-0007');
      expect(norm(emptyState()?.textContent)).toBe('Cargando el resultado del cruce…');
      expect(buttonsLabeled('Continuar conciliación')).toHaveLength(0);
    });

    it('si falla muestra el error y "Reintentar" vuelve a pedirlo', async () => {
      allResults.mockReturnValueOnce(throwError(() => httpError(500)));
      await render('CON-0007');

      expect(norm(emptyState()?.querySelector('strong')?.textContent)).toBe('No se pudo cargar el resultado del cruce.');
      expect(el.querySelector('.result-kpis')).toBeNull();
      expect(el.querySelector('.compare-files')).toBeNull();
      const [retry] = buttonsLabeled('Reintentar');
      expect(retry.firstElementChild?.tagName.toLowerCase()).toBe('svg');

      retry.click();
      await render();

      expect(allResults).toHaveBeenCalledTimes(2);
      expect(emptyState()).toBeNull();
      expect(bodyRows()).toHaveLength(4);
    });
  });

  describe('detalle de línea y desconciliación', () => {
    const CONCILIADO = results(ITEMS, { ...HEADER_7, id: 1, code: 'CON-0001', status: { code: 'conciliado', description: '' } });
    const REASON = 'Depósito duplicado en el banco';

    const drawerTitle = () => norm(document.body.querySelector('.ant-drawer-title')?.textContent) || undefined;
    const lineDetail = () => document.body.querySelector<HTMLElement>('app-line-detail');
    // Sin "Marcar pendiente" en el drawer, la acción se emite desde el propio detalle.
    const detail = () => fixture.debugElement.query(By.directive(LineDetail)).componentInstance as LineDetail;
    const RECONCILED = { rowId: '2', type: 'reconciliacion' as const, comment: 'Pago verificado en el banco' };
    const drawerButton = (label: string) =>
      Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ant-drawer button')).find((b) => norm(b.textContent) === label);
    const alertOf = (title: string) =>
      Array.from(el.querySelectorAll<HTMLElement>('nz-alert')).find((a) => norm(a.querySelector('.ant-alert-message')?.textContent) === title);
    const historyRows = () =>
      Array.from(el.querySelectorAll<HTMLElement>('.table-card'))
        .find((card) => norm(card.querySelector('.ant-card-head-title')?.textContent) === 'Historial')
        ?.querySelectorAll<HTMLElement>('tbody tr:not(.ant-table-placeholder)') ?? [];
    const historyCells = () =>
      Array.from(historyRows()).map((tr) => Array.from(tr.querySelectorAll('td')).slice(1).map((td) => norm(td.textContent)));

    async function openRow(index: number, how: 'click' | 'enter' = 'click'): Promise<void> {
      const row = bodyRows()[index];
      if (how === 'click') row.click();
      else row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await render();
    }

    it('click en una línea abre el drawer con su detalle', async () => {
      await render('CON-0007');
      expect(lineDetail()).toBeNull();

      await openRow(1);

      expect(drawerTitle()).toBe('Detalle de la línea — AUT-2');
      expect(norm(lineDetail()?.textContent)).toContain('Banco (Movimientos)');
    });

    it('Enter sobre una línea también abre el detalle', async () => {
      await render('CON-0007');

      await openRow(2, 'enter');

      expect(drawerTitle()).toBe('Detalle de la línea — AUT-3');
    });

    it('conciliada: el detalle es de solo lectura (sin acciones)', async () => {
      allResults.mockReturnValue(of(CONCILIADO));
      await render('CON-0001');

      await openRow(1);

      expect(lineDetail()).not.toBeNull();
      expect(drawerButton('Marcar pendiente')).toBeUndefined();
      expect(norm(lineDetail()!.querySelector('.line-resolution')?.textContent)).toBe(
        'Sin acción registrada. La conciliación no admite cambios en este estado.',
      );
    });

    it('pendiente: el detalle ofrece "Ajustar monto" y "Reconciliar", sin "Marcar pendiente"', async () => {
      await render('CON-0007');
      await openRow(1);

      expect(drawerButton('Marcar pendiente')).toBeUndefined();
      expect(drawerButton('Ajustar monto')).toBeDefined();
      expect(drawerButton('Reconciliar')!.disabled).toBe(false);
    });

    it('pendiente: la acción del detalle se guarda sin anotarla en el historial', async () => {
      await render('CON-0007');
      await openRow(1);

      detail().resolved.emit(RECONCILED);
      await render();

      expect(store.resolutionsOf('CON-0007').get('2')).toEqual(RECONCILED);
      expect(store.historyOf('CON-0007')).toEqual([]);
      expect(message.success).toHaveBeenCalledWith('Reconciliada con archivo.');
      expect(lineDetail()).toBeNull();
    });

    describe('desconciliada', () => {
      beforeEach(async () => {
        store.requestUnreconcile('CON-0001', REASON, 'Ana López');
        store.completeUnreconcile('CON-0001');
        allResults.mockReturnValue(of(CONCILIADO));
        await render('CON-0001');
      });

      it('muestra el aviso con el motivo y no ofrece "Desconciliar"', () => {
        expect(norm(alertOf('Conciliación desconciliada')?.textContent)).toContain(`Motivo: ${REASON}`);
        expect(el.querySelector('.compare-footer')).toBeNull();
      });

      it('el detalle es editable y la acción queda en el historial con la referencia', async () => {
        await openRow(1);
        expect(drawerButton('Reconciliar')!.disabled).toBe(false);

        detail().resolved.emit(RECONCILED);
        await render();

        expect(store.resolutionsOf('CON-0001').get('2')?.type).toBe('reconciliacion');
        expect(store.historyOf('CON-0001')[0]).toMatchObject({
          type: 'linea_resuelta',
          user: 'Ana López',
          detail: 'AUT-2 · Reconciliada con archivo',
        });
        expect(historyCells()[0].slice(0, 2)).toEqual(['Línea gestionada', 'Ana López']);
        expect(bodyRows()[1].textContent).toContain('Reconciliada con archivo');
      });

      it('"Volver a ajustar" quita la acción de una línea resuelta y vuelve a ofrecer las acciones', async () => {
        store.saveResolution('CON-0001', { rowId: '2', type: 'pendiente', comment: '' });
        await openRow(1);
        expect(drawerButton('Reconciliar')).toBeUndefined();

        drawerButton('Volver a ajustar')!.click();
        await render();

        expect(store.resolutionsOf('CON-0001').has('2')).toBe(false);
        expect(drawerButton('Volver a ajustar')).toBeUndefined();
        expect(drawerButton('Reconciliar')).toBeDefined();
        expect(drawerButton('Marcar pendiente')).toBeUndefined();
      });

      it('"Volver a ajustar" no aparece en líneas sin acción', async () => {
        await openRow(1);

        expect(drawerButton('Volver a ajustar')).toBeUndefined();
      });
    });

    describe('relaciones manuales en el back', () => {
      interface Internals {
        backRelationsId(): string | null;
        onRelated(relation: ManualRelation): void;
      }
      const internals = () => fixture.componentInstance as unknown as Internals;
      const statusCell = (index: number) => norm(bodyRows()[index].querySelectorAll('td')[4]?.textContent);

      it('pendiente: entrega el id al detalle, cuyo "Ajustar monto" relaciona con candidatas del back', async () => {
        await render('CON-0007');

        expect(internals().backRelationsId()).toBe('CON-0007');
        await openRow(2);
        expect(drawerButton('Ajustar monto')!.disabled).toBe(false);
        expect(drawerButton('Reconciliar')!.disabled).toBe(false);

        drawerButton('Ajustar monto')!.click();
        await render();

        expect(document.body.querySelector('.ant-drawer app-relation-candidates')).not.toBeNull();
        expect(relationApi.candidates).toHaveBeenCalledWith('CON-0007', '3', '', 1, 10);
      });

      it('conciliada: no hay relaciones en el back', async () => {
        allResults.mockReturnValue(of(CONCILIADO));
        await render('CON-0001');

        expect(internals().backRelationsId()).toBeNull();
      });

      it('desconciliada: tampoco, y el detalle conserva "Ajustar monto"', async () => {
        store.requestUnreconcile('CON-0001', REASON, 'Ana López');
        store.completeUnreconcile('CON-0001');
        allResults.mockReturnValue(of(CONCILIADO));
        await render('CON-0001');

        expect(internals().backRelationsId()).toBeNull();
        await openRow(2);
        expect(drawerButton('Ajustar monto')).toBeDefined();
      });

      it('confirmar una relación en el detalle cierra el drawer, avisa y vuelve a pedir el resultado', async () => {
        await render('CON-0007');
        await openRow(2);
        drawerButton('Ajustar monto')!.click();
        await render();
        document.body.querySelector<HTMLInputElement>('app-relation-candidates tbody input[type="checkbox"]')!.click();
        await render();
        const note = document.body.querySelector<HTMLInputElement>('.ant-drawer input#line-notes')!;
        note.value = 'Pago agrupado del día';
        note.dispatchEvent(new Event('input', { bubbles: true }));
        await render();
        allResults.mockReturnValue(of(results(RELATED_ITEMS)));

        drawerButton('Confirmar ajuste')!.click();
        await render();

        expect(relationApi.relate).toHaveBeenCalledExactlyOnceWith('CON-0007', ['3', '4'], 'Pago agrupado del día');
        expect(lineDetail()).toBeNull();
        expect(message.success).toHaveBeenCalledWith('Relación guardada.');
        expect(allResults).toHaveBeenCalledTimes(2);
        expect(statusCell(2)).toContain('Relación manual');
        expect(statusCell(3)).toContain('Relación manual');
        expect(statusCell(1)).not.toContain('Relación manual');
      });

      it('al deshacer avisa "Relación deshecha." y recarga', async () => {
        allResults.mockReturnValue(of(results(RELATED_ITEMS)));
        await render('CON-0007');
        allResults.mockReturnValue(of(results()));

        internals().onRelated(UNDONE);
        await render();

        expect(message.success).toHaveBeenCalledWith('Relación deshecha.');
        expect(allResults).toHaveBeenCalledTimes(2);
        expect(statusCell(2)).not.toContain('Relación manual');
      });

      it('en una fila manual "Relación manual" va en lugar de la acción local', async () => {
        store.saveResolution('CON-0007', { rowId: '3', type: 'pendiente', comment: '' });
        allResults.mockReturnValue(of(results(RELATED_ITEMS)));
        await render('CON-0007');

        expect(statusCell(2)).toContain('Relación manual');
        expect(statusCell(2)).not.toContain('Marcada como pendiente');
      });
    });

    describe('"Desconciliar" desde el pie', () => {
      beforeEach(async () => {
        allResults.mockReturnValue(of(CONCILIADO));
        await render('CON-0001');
      });

      const modalButton = (label: string) =>
        Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ant-modal-footer button')).find((b) => norm(b.textContent) === label);

      it('abre el modal de motivo y al confirmar pide la reversión', async () => {
        buttonsLabeled('Desconciliar')[0].click();
        await render();
        expect(norm(document.body.querySelector('.unreconcile__intro')?.textContent)).toContain('CON-0001');

        const field = document.body.querySelector<HTMLTextAreaElement>('#unreconcile-reason')!;
        field.value = `  ${REASON}  `;
        field.dispatchEvent(new Event('input'));
        modalButton('Desconciliar')!.click();
        await render();

        expect(unreconcile.request).toHaveBeenCalledExactlyOnceWith('CON-0001', REASON);
        expect(message.info).toHaveBeenCalledWith('Se solicitó desconciliar CON-0001.');
      });

      it('"Cancelar" cierra el modal sin pedir nada', async () => {
        buttonsLabeled('Desconciliar')[0].click();
        await render();

        modalButton('Cancelar')!.click();
        await render();

        expect(unreconcile.request).not.toHaveBeenCalled();
        expect(document.body.querySelector('.unreconcile__intro')).toBeNull();
      });
    });

    describe('estado de la reversión e historial', () => {
      beforeEach(() => allResults.mockReturnValue(of(CONCILIADO)));

      it('pendiente: aviso con el motivo, sin "Desconciliar" y el historial con la solicitud', async () => {
        store.requestUnreconcile('CON-0001', REASON, 'Ana López');
        await render('CON-0001');

        expect(norm(alertOf('Desconciliación pendiente')?.textContent)).toContain(`Motivo: ${REASON}`);
        expect(shownRun()?.status).toBe('desconciliacion_pendiente');
        expect(buttonsLabeled('Desconciliar')).toHaveLength(0);
        expect(historyCells()).toEqual([['Desconciliación solicitada', 'Ana López', REASON]]);
      });

      it('error: aviso con el detalle y "Reintentar reversión" llama al servicio', async () => {
        store.requestUnreconcile('CON-0001', REASON, 'Ana López');
        store.failUnreconcile('CON-0001', 'NetSuite no respondió');
        await render('CON-0001');

        const alert = alertOf('Error de reversión')!;
        expect(norm(alert.textContent)).toContain('NetSuite no respondió');
        expect(norm(alert.textContent)).toContain(`Motivo: ${REASON}`);

        buttonsLabeled('Reintentar reversión')[0].click();

        expect(unreconcile.retry).toHaveBeenCalledExactlyOnceWith('CON-0001');
      });

      it('el historial va del más reciente al más antiguo', async () => {
        store.requestUnreconcile('CON-0001', REASON, 'Ana López');
        store.failUnreconcile('CON-0001', 'Timeout');
        await render('CON-0001');

        expect(historyCells()).toEqual([
          ['Error de reversión', 'Sistema', 'Timeout'],
          ['Desconciliación solicitada', 'Ana López', REASON],
        ]);
      });

      it('sin eventos no muestra el historial', async () => {
        await render('CON-0001');

        expect(historyRows()).toHaveLength(0);
      });
    });
  });

  describe('búsqueda por referencia', () => {
    const searchInput = () => el.querySelector<HTMLInputElement>('input.result-search__input')!;
    const searchStatus = () => el.querySelector<HTMLElement>('.result-search__status[role="status"]');

    // El back responde a la búsqueda con las filas que la cumplen.
    function searchAnswers(found: BankMatchItem[] | Observable<BankMatchAllResults>): void {
      allResults.mockImplementation((_id, filter) =>
        filter?.search ? (Array.isArray(found) ? of(results(found)) : found) : of(results()),
      );
    }

    function type(term: string, how: 'enter' | 'search' = 'enter'): void {
      searchInput().value = term;
      searchInput().dispatchEvent(how === 'enter' ? new KeyboardEvent('keydown', { key: 'Enter' }) : new Event('search'));
    }

    beforeEach(() => render('CON-0007'));

    it('tiene un campo de búsqueda con etiqueta accesible y sin estado al inicio', () => {
      expect(searchInput().getAttribute('aria-label')).toBe('Buscar líneas por referencia');
      expect(searchStatus()).toBeNull();
      expect(references()).toEqual(['AUT-1', 'AUT-2', 'AUT-3', 'AUT-4']);
    });

    it('con Enter busca en el back (recortado) y la tabla solo muestra lo encontrado', async () => {
      searchAnswers([ITEMS[2]]);

      type(' AUT-3  ');
      await render();

      expect(allResults).toHaveBeenLastCalledWith('CON-0007', { search: 'AUT-3' });
      expect(references()).toEqual(['AUT-3']);
      expect(norm(searchStatus()?.textContent)).toBe('1 línea con "AUT-3"');
    });

    it('el evento search también busca; plural con varias líneas', async () => {
      searchAnswers([ITEMS[0], ITEMS[3]]);

      type('AUT', 'search');
      await render();

      expect(references()).toEqual(['AUT-1', 'AUT-4']);
      expect(norm(searchStatus()?.textContent)).toBe('2 líneas con "AUT"');
    });

    it('mientras busca dice "Buscando…" y no filtra todavía', async () => {
      const pending = new Subject<BankMatchAllResults>();
      searchAnswers(pending);

      // Sin whenStable: esperaría a la búsqueda pendiente.
      type('AUT-3');
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();

      expect(norm(searchStatus()?.textContent)).toBe('Buscando…');
      expect(references()).toHaveLength(4);

      pending.next(results([ITEMS[2]]));
      pending.complete();
      await render();

      expect(references()).toEqual(['AUT-3']);
    });

    it('si la búsqueda falla lo avisa y conserva todas las filas', async () => {
      searchAnswers(throwError(() => httpError(500)));

      type('AUT-3');
      await render();

      expect(norm(searchStatus()?.textContent)).toBe('No se pudo buscar.');
      expect(references()).toHaveLength(4);
    });

    it('vaciar el campo quita el filtro y el estado', async () => {
      searchAnswers([ITEMS[2]]);
      type('AUT-3');
      await render();

      type('');
      await render();

      expect(searchStatus()).toBeNull();
      expect(references()).toHaveLength(4);
    });
  });

  describe('estado "Conciliado"', () => {
    const statusTags = () => bodyRows().map((row) => norm(row.querySelector('app-result-status-tag')?.textContent));

    it('una coincidencia de una conciliación confirmada dice "Conciliado"', async () => {
      allResults.mockReturnValue(of(results([{ ...ITEMS[0], reconciled: true }, ITEMS[1]])));
      await render('CON-0007');

      expect(statusTags()).toEqual(['Conciliado', 'Diferencia']);
    });

    it('sin la marca del back sigue diciendo "Coincide"', async () => {
      await render('CON-0007');

      expect(statusTags()[0]).toBe('Coincide');
    });
  });

  describe('solicitud de asiento a NetSuite', () => {
    const NETSUITE: NetsuiteRequest = { status: 'SENT', requestedAt: '2026-09-16T10:00:00', residualThreshold: 5000, lines: [] };
    const card = () => el.querySelector<HTMLElement>('app-netsuite-request');

    it('sin solicitud guardada no pinta la tarjeta', async () => {
      await render('CON-0007');

      expect(card()).toBeNull();
    });

    it('con la solicitud guardada al confirmar la muestra con su estado', async () => {
      store.saveNetsuite('CON-0007', NETSUITE);
      await render('CON-0007');

      expect(card()).not.toBeNull();
      expect(norm(card()!.querySelector('nz-tag')?.textContent)).toBe('Asiento registrado');
    });

    it('es por conciliación: la de otra no se muestra', async () => {
      store.saveNetsuite('CON-0001', NETSUITE);
      await render('CON-0007');

      expect(card()).toBeNull();
    });
  });

  describe('utilidades de formato', () => {
    it('formatDate pasa de AAAA-MM-DD a DD/MM/AAAA', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const cmp = fixture.componentInstance as any;
      expect(cmp.formatDate('2026-12-31')).toBe('31/12/2026');
    });
  });
});
