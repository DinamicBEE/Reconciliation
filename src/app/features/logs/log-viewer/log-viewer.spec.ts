import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzSelectComponent } from 'ng-zorro-antd/select';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { ACTIVE_COUNTRY, provideCountry } from '../../../core/country/active-country';
import { PermissionKey } from '../../../shared/models/access.model';
import { LogKind } from '../data/logs.model';
import { MOCK_ATTEMPT_LOG, MOCK_CAPTURE_LOG, MOCK_POSTING_LOG, MOCK_REPLICATION_LOG } from '../data/logs-mock.data';
import { LogViewer } from './log-viewer';

describe('LogViewer', () => {
  let fixture: ComponentFixture<LogViewer>;
  let el: HTMLElement;
  let message: { info: ReturnType<typeof vi.fn> };

  async function mount(kind: LogKind, permissions: PermissionKey[] = ['view_logs']) {
    message = { info: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [LogViewer],
      providers: [
        provideCountry(ACTIVE_COUNTRY),
        provideNzDateFnsAdapter(),
        { provide: NzMessageService, useValue: message },
        { provide: AccessControlService, useValue: { hasPermission: (key: PermissionKey) => permissions.includes(key) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(LogViewer);
    fixture.componentRef.setInput('kind', kind);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  const count = () => el.querySelector('[role="status"]')!.textContent!.replace(/\s+/g, ' ').trim();
  const searchInput = () => el.querySelector<HTMLInputElement>('input[type="search"]')!;
  const selects = () => fixture.debugElement.queryAll(By.directive(NzSelectComponent));
  const dataRows = () => Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr:not(.ant-table-expanded-row)'));
  const expandedRows = () => Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr.ant-table-expanded-row'));
  const retryButtons = () =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('tbody button')).filter((b) => b.textContent?.includes('Reintentar'));

  async function search(term: string) {
    searchInput().value = term;
    searchInput().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  // Orden de los selects en la barra: 0 = ubicación, 1 = estado.
  async function choose(index: 0 | 1, value: string) {
    selects()[index].triggerEventHandler('ngModelChange', value);
    await fixture.whenStable();
  }

  async function pickRange(from: Date, to: Date) {
    fixture.debugElement.query(By.css('nz-range-picker')).triggerEventHandler('ngModelChange', [from, to]);
    await fixture.whenStable();
  }

  describe('captura', () => {
    beforeEach(() => mount('captura'));

    it('anuncia el total de registros en una región de estado', () => {
      expect(count()).toBe(`${MOCK_CAPTURE_LOG.length} registros`);
    });

    it('la búsqueda filtra por ubicación sin distinguir mayúsculas ni espacios', async () => {
      await search('  CHAPINERO ');

      expect(count()).toBe('3 registros');
      expect(dataRows().every((row) => row.textContent!.includes('Coctel del Mar Chapinero'))).toBe(true);
    });

    it('la búsqueda también encuentra el documento en error', async () => {
      const expected = MOCK_CAPTURE_LOG.filter((r) => r.errors.some((e) => e.document === 'FE-84315')).length;

      await search('fe-84315');

      expect(expected).toBeGreaterThan(0);
      expect(count()).toBe(`${expected} registros`);
    });

    it('filtra por ubicación', async () => {
      await choose(0, 'Hipermar Restaurante');

      expect(count()).toBe('3 registros');
    });

    it('filtra por estado', async () => {
      const expected = MOCK_CAPTURE_LOG.filter((r) => r.status === 'error').length;

      await choose(1, 'error');

      expect(count()).toBe(`${expected} registros`);
    });

    it('filtra por rango de días de negocio, inclusive', async () => {
      await pickRange(new Date(2026, 11, 1), new Date(2026, 11, 1));
      expect(count()).toBe('4 registros');

      await pickRange(new Date(2026, 10, 30), new Date(2026, 11, 1));
      expect(count()).toBe('8 registros');
    });

    it('sin coincidencias muestra el mensaje vacío de la tabla', async () => {
      await search('no-existe');

      expect(count()).toBe('0 registros');
      expect(el.textContent).toContain('Ningún registro coincide con los filtros.');
    });

    it('expande una fila con errores y muestra sus documentos', async () => {
      await choose(1, 'error');
      const expander = el.querySelector<HTMLButtonElement>('button.ant-table-row-expand-icon:not(.ant-table-row-expand-icon-spaced)')!;
      expect(expandedRows()[0].hidden).toBe(true);

      expander.click();
      await fixture.whenStable();

      const detail = expandedRows()[0];
      expect(detail.hidden).toBe(false);
      expect(detail.textContent).toContain('FE-84315');
      expect(detail.textContent).toContain('El facturador no respondió a tiempo');
      expect(detail.textContent).toContain('Acción requerida');
      expect(expandedRows().slice(1).every((row) => row.hidden)).toBe(true);
    });

    it('las filas sin errores no ofrecen expandir', async () => {
      await choose(1, 'completa');

      expect(el.querySelectorAll('button.ant-table-row-expand-icon:not(.ant-table-row-expand-icon-spaced)').length).toBe(0);
    });
  });

  describe('contabilización', () => {
    beforeEach(() => mount('contabilizacion'));

    it('anuncia el total y expande los documentos en error de la fila', async () => {
      expect(count()).toBe(`${MOCK_POSTING_LOG.length} registros`);

      await choose(1, 'error');
      el.querySelector<HTMLButtonElement>('button.ant-table-row-expand-icon:not(.ant-table-row-expand-icon-spaced)')!.click();
      await fixture.whenStable();

      const detail = expandedRows().find((row) => !row.hidden)!;
      expect(detail.textContent).toContain('FE-84291');
      expect(detail.textContent).toContain('Homologación de tributo INC 8 %');
    });
  });

  describe('intentos', () => {
    beforeEach(() => mount('intentos'));

    it('ofrece los estados Éxito y Error y filtra por resultado', async () => {
      const options = (selects()[1].componentInstance as NzSelectComponent).listOfNzOptionComponent.map((o) => o.nzLabel);
      expect(options).toEqual(['Todos los estados', 'Éxito', 'Error']);

      await choose(1, 'exito');

      expect(count()).toBe(`${MOCK_ATTEMPT_LOG.filter((r) => r.result === 'exito').length} registros`);
    });

    it('la búsqueda alcanza el mensaje técnico y usa el singular con un registro', async () => {
      await search('insufficient_stock');

      expect(count()).toBe('1 registro');
      expect(dataRows()[0].textContent).toContain('FE-84322');
    });
  });

  describe('réplica de artículos', () => {
    const errorCount = MOCK_REPLICATION_LOG.filter((r) => r.status === 'error').length;

    it('con retry_item_replication muestra "Reintentar" solo en filas con error', async () => {
      await mount('replica', ['retry_item_replication']);
      await choose(1, 'error');
      expect(retryButtons().length).toBe(errorCount);

      await choose(1, 'publicado');
      expect(count()).not.toBe('0 registros');
      expect(retryButtons().length).toBe(0);
    });

    it('sin retry_item_replication no muestra "Reintentar"', async () => {
      await mount('replica', ['view_logs']);
      await choose(1, 'error');

      expect(count()).toBe(`${errorCount} registros`);
      expect(retryButtons().length).toBe(0);
    });

    it('al reintentar la fila pasa a "Pendiente" y se avisa con un mensaje', async () => {
      await mount('replica', ['retry_item_replication']);
      await search('10518');
      await choose(0, 'Coctel del Mar Centro');
      expect(count()).toBe('1 registro');
      expect(dataRows()[0].textContent).toContain('Con error');

      retryButtons()[0].click();
      await fixture.whenStable();

      expect(message.info).toHaveBeenCalledWith('Reintento en cola: Ceviche clásico en Coctel del Mar Centro.');
      expect(dataRows()[0].textContent).toContain('Pendiente');
      expect(dataRows()[0].textContent).not.toContain('Simphony respondió 409');
      expect(retryButtons().length).toBe(0);
    });
  });

  describe('cambio de bitácora', () => {
    it('limpia los filtros al cambiar kind', async () => {
      await mount('captura');
      await search('chapinero');
      await choose(1, 'error');
      expect(count()).not.toBe(`${MOCK_CAPTURE_LOG.length} registros`);

      fixture.componentRef.setInput('kind', 'contabilizacion');
      await fixture.whenStable();

      expect(searchInput().value).toBe('');
      expect(count()).toBe(`${MOCK_POSTING_LOG.length} registros`);
      expect(searchInput().placeholder).toBe('Buscar por ubicación o documento');

      fixture.componentRef.setInput('kind', 'replica');
      await fixture.whenStable();

      expect(searchInput().placeholder).toBe('Buscar por artículo o código');
      expect(count()).toBe(`${MOCK_REPLICATION_LOG.length} registros`);
    });
  });
});
