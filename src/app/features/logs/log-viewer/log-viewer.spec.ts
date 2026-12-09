import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzSelectComponent } from 'ng-zorro-antd/select';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { ACTIVE_COUNTRY, provideCountry } from '../../../core/country/active-country';
import { PermissionKey } from '../../../shared/models/access.model';
import { AttemptLog } from '../attempt-log/attempt-log';
import { CaptureLog } from '../capture-log/capture-log';
import { LogKind } from '../data/logs.model';
import { LOG_STORES, MOCK_REPLICATION_LOG } from '../data/logs-mock.data';
import { PostingLog } from '../posting-log/posting-log';
import { LogViewer } from './log-viewer';

// Las bitácoras del back tienen su propio spec: aquí solo importa cuál pinta el host.
@Component({ selector: 'app-capture-log', template: 'captura' })
class CaptureLogStub {}
@Component({ selector: 'app-posting-log', template: 'contabilizacion' })
class PostingLogStub {}
@Component({ selector: 'app-attempt-log', template: 'intentos' })
class AttemptLogStub {}

describe('LogViewer', () => {
  let fixture: ComponentFixture<LogViewer>;
  let el: HTMLElement;
  let message: { info: ReturnType<typeof vi.fn> };

  async function mount(kind: LogKind, permissions: PermissionKey[] = ['view_logs']) {
    message = { info: vi.fn() };
    TestBed.configureTestingModule({
      imports: [LogViewer],
      providers: [
        provideCountry(ACTIVE_COUNTRY),
        provideNzDateFnsAdapter(),
        { provide: NzMessageService, useValue: message },
        { provide: AccessControlService, useValue: { hasPermission: (key: PermissionKey) => permissions.includes(key) } },
      ],
    });
    TestBed.overrideComponent(LogViewer, {
      remove: { imports: [CaptureLog, PostingLog, AttemptLog] },
      add: { imports: [CaptureLogStub, PostingLogStub, AttemptLogStub] },
    });
    fixture = TestBed.createComponent(LogViewer);
    fixture.componentRef.setInput('kind', kind);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const count = () => norm(el.querySelector('[role="status"]')?.textContent);
  const searchInput = () => el.querySelector<HTMLInputElement>('input[type="search"]')!;
  const selects = () => fixture.debugElement.queryAll(By.directive(NzSelectComponent));
  const dataRows = () => Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr.ant-table-row'));
  const retryButtons = () =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('tbody button')).filter((b) => b.textContent?.includes('Reintentar'));
  const children = () => ['app-capture-log', 'app-posting-log', 'app-attempt-log'].filter((tag) => el.querySelector(tag));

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

  describe('bitácoras del back', () => {
    it.each([
      ['captura', 'app-capture-log'],
      ['contabilizacion', 'app-posting-log'],
      ['intentos', 'app-attempt-log'],
    ] as const)('%s pinta solo %s, sin la maqueta', async (kind, tag) => {
      await mount(kind);

      expect(children()).toEqual([tag]);
      expect(el.textContent).not.toContain('Maqueta');
      expect(el.querySelector('[aria-label="Réplica de artículos"]')).toBeNull();
    });

    it('al cambiar kind cambia la bitácora pintada', async () => {
      await mount('captura');

      fixture.componentRef.setInput('kind', 'intentos');
      await fixture.whenStable();

      expect(children()).toEqual(['app-attempt-log']);
    });
  });

  describe('réplica de artículos (maqueta)', () => {
    const errorCount = MOCK_REPLICATION_LOG.filter((r) => r.status === 'error').length;

    it('avisa que es maqueta y anuncia el total de registros', async () => {
      await mount('replica');

      expect(children()).toEqual([]);
      expect(el.textContent).toContain('Maqueta: datos de ejemplo mientras el back no expone esta bitácora.');
      expect(count()).toBe(`${MOCK_REPLICATION_LOG.length} registros`);
    });

    it('ofrece las tiendas de la maqueta y los estados de réplica', async () => {
      await mount('replica');

      const labels = (index: number) =>
        (selects()[index].componentInstance as NzSelectComponent).listOfNzOptionComponent.map((o) => o.nzLabel);
      expect(labels(0)).toEqual(['Todas las ubicaciones', ...LOG_STORES]);
      expect(labels(1)).toEqual(['Todos los estados', 'Publicado', 'Pendiente', 'Con error']);
    });

    it('la búsqueda alcanza el código y el nombre sin distinguir mayúsculas', async () => {
      await mount('replica');

      await search('  CEVICHE ');
      expect(count()).toBe('3 registros');

      await search('20107');
      expect(count()).toBe('3 registros');

      await search('no-existe');
      expect(count()).toBe('0 registros');
      expect(el.textContent).toContain('Ningún registro coincide con los filtros.');
    });

    it('filtra por ubicación y por estado', async () => {
      await mount('replica');

      await choose(0, 'Coctel del Mar Norte');
      expect(count()).toBe('5 registros');

      await choose(0, 'all');
      await choose(1, 'error');
      expect(count()).toBe(`${errorCount} registros`);
    });

    it('filtra por el día de actualización, inclusive', async () => {
      await mount('replica');
      const onDay = (day: string) => MOCK_REPLICATION_LOG.filter((r) => r.updatedAt.startsWith(day)).length;

      await pickRange(new Date(2026, 11, 1), new Date(2026, 11, 1));
      expect(count()).toBe(`${onDay('2026-12-01')} registros`);

      await pickRange(new Date(2026, 11, 1), new Date(2026, 11, 2));
      expect(count()).toBe(`${MOCK_REPLICATION_LOG.length} registros`);
    });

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
    it('limpia los filtros de la maqueta al cambiar kind', async () => {
      await mount('replica');
      await search('ceviche');
      await choose(1, 'error');
      expect(count()).toBe('1 registro');

      fixture.componentRef.setInput('kind', 'captura');
      await fixture.whenStable();
      expect(children()).toEqual(['app-capture-log']);

      fixture.componentRef.setInput('kind', 'replica');
      await fixture.whenStable();

      expect(searchInput().value).toBe('');
      expect(count()).toBe(`${MOCK_REPLICATION_LOG.length} registros`);
    });
  });
});
