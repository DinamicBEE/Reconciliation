import { formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { ACTIVE_COUNTRY, provideCountry } from '../../../core/country/active-country';
import { MoneyPipe } from '../../../core/country/money.pipe';
import { PageHeaderService } from '../../../core/layout/header/page-header.service';
import { BankCatalogService, BankOption } from '../data/bank-catalog.service';
import {
  BankMatchAllResults,
  BankMatchItem,
  BankMatchSummary,
  BankReportApiService,
  ReconciliationHeader,
} from '../data/bank-report-api.service';
import { MOCK_RECONCILIATION_RUNS } from '../data/reconciliation-runs.mock-data';
import { ReconciliationRunsStore } from '../data/reconciliation-runs.store';
import { ReconciliationCompare } from './reconciliation-compare';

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
  let allResults: Mock<(id: string) => Observable<BankMatchAllResults>>;
  let hasPermission: Mock<(key: string) => boolean>;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    banks = signal<readonly BankOption[]>([BANCOLOMBIA, OTHER_BANK]);
    ensureBanks = vi.fn();
    allResults = vi.fn(() => of(results()));
    hasPermission = vi.fn(() => true);

    await TestBed.configureTestingModule({
      imports: [ReconciliationCompare],
      providers: [
        provideRouter([{ path: 'detalle', children: [], data: { title: 'Comparativa POS vs. banco', parent: PARENT } }]),
        provideCountry(ACTIVE_COUNTRY),
        { provide: BankReportApiService, useValue: { allResults } },
        {
          provide: BankCatalogService,
          useValue: {
            banks: banks.asReadonly(),
            ensureLoaded: ensureBanks,
            find: (code: string | null | undefined) => banks().find((bank) => bank.code === code) ?? null,
          },
        },
        { provide: AccessControlService, useValue: { hasPermission } },
      ],
    }).compileComponents();
    TestBed.inject(ReconciliationRunsStore).upsert(MOCK_RECONCILIATION_RUNS);

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/detalle');
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(ReconciliationCompare);
    el = fixture.nativeElement as HTMLElement;
  });

  async function render(runId?: string): Promise<void> {
    if (runId !== undefined) fixture.componentRef.setInput('runId', runId);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const money = (value: number) => TestBed.runInInjectionContext(() => new MoneyPipe().transform(value))!;
  const pageHeader = () => TestBed.inject(PageHeaderService).header();
  const strip = () =>
    Array.from(el.querySelectorAll<HTMLElement>('.summary-strip__item')).map((item) => ({
      label: norm(item.querySelector('.summary-strip__label')?.textContent),
      value: norm(item.textContent).replace(norm(item.querySelector('.summary-strip__label')?.textContent), '').trim(),
    }));
  const filesLine = () => norm(el.querySelector('.compare-files')?.textContent);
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

    it('muestra la franja de datos generales con los datos de la corrida', () => {
      expect(strip()).toEqual([
        { label: 'Conciliación', value: 'CON-0007' },
        { label: 'Fecha de creación', value: '01/10/2026' },
        { label: 'Estatus', value: 'Pendiente' },
        { label: 'Empresa', value: 'Coctel del Mar' },
        { label: 'Restaurante', value: 'Cóctel del Mar Chapinero' },
        { label: 'Periodo', value: '01/09/2026 – 15/09/2026' },
      ]);
      expect(el.querySelector('app-run-status-tag nz-tag')).not.toBeNull();
    });

    it('lista los reportes del banco con el nombre del catálogo', () => {
      expect(filesLine()).toBe('Reportes del banco: Bancolombia · reporte.xlsx');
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
    it('separa los reportes con ";" y une los bancos con " / " en las filas sin franquicia', async () => {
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

      expect(filesLine()).toBe('Reportes del banco: Bancolombia · a.xlsx; Otro Banco · b.xlsx; Bancolombia · c.xlsx');
      expect(cells(bodyRows()[2])[1]).toBe('AUT-3 Bancolombia / Otro Banco');
    });

    it('un banco fuera del catálogo se muestra con su código', async () => {
      allResults.mockReturnValue(of(results(ITEMS, { ...HEADER_7, files: [{ fileId: 1, bank: 'NUEVO', fileName: 'x.xlsx' }] })));
      await render('CON-0007');

      expect(filesLine()).toBe('Reportes del banco: NUEVO · x.xlsx');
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
      expect(el.querySelector('.compare-footer')).toBeNull();
    });

    it('sin el permiso import_settlements no lo ofrece', async () => {
      hasPermission.mockReturnValue(false);
      await render('CON-0007');

      expect(buttonsLabeled('Continuar conciliación')).toHaveLength(0);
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
      expect(filesLine()).toBe('Reportes del banco: Bancolombia · reporte.xlsx');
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
      expect(strip()).toEqual([
        { label: 'Conciliación', value: 'CON-0011' },
        { label: 'Fecha de creación', value: '—' },
        { label: 'Estatus', value: 'Pendiente' },
        { label: 'Empresa', value: '—' },
        { label: 'Restaurante', value: 'Hipermar Fish H23E' },
        { label: 'Periodo', value: '01/10/2026 – 15/10/2026' },
      ]);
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
    it('mientras llega muestra la franja y "Cargando el resultado del cruce…"', async () => {
      allResults.mockReturnValue(new Subject<BankMatchAllResults>());
      fixture.componentRef.setInput('runId', 'CON-0007');
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();

      expect(strip()[0]).toEqual({ label: 'Conciliación', value: 'CON-0007' });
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

  describe('utilidades de formato', () => {
    it('formatDate pasa de AAAA-MM-DD a DD/MM/AAAA', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const cmp = fixture.componentInstance as any;
      expect(cmp.formatDate('2026-12-31')).toBe('31/12/2026');
    });
  });
});
