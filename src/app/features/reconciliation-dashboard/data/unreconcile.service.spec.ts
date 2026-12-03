import { Injectable, WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, throwError } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { MOCK_RECONCILIATION_RUNS } from '../../../../testing/fixtures/reconciliation-runs.fixture';
import { ReconciliationRunsStore } from './reconciliation-runs.store';
import { REVERSAL_DELAY_MS, UnreconcileService } from './unreconcile.service';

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

interface UserStub {
  displayName?: string;
  username?: string;
}

// Doble con la reversión controlada por la prueba: `outcome` decide cómo termina.
@Injectable()
class ControlledUnreconcileService extends UnreconcileService {
  readonly calls: string[] = [];
  outcome: (runId: string) => Observable<void> = () => new Subject<void>();

  protected override reverse(runId: string): Observable<void> {
    this.calls.push(runId);
    return this.outcome(runId);
  }
}

describe('UnreconcileService', () => {
  let user: WritableSignal<UserStub | null>;
  let store: ReconciliationRunsStore;

  function setup(serviceClass: typeof UnreconcileService = UnreconcileService): UnreconcileService {
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: user } },
        { provide: UnreconcileService, useClass: serviceClass },
      ],
    });
    store = TestBed.inject(ReconciliationRunsStore);
    store.upsert(MOCK_RECONCILIATION_RUNS);
    return TestBed.inject(UnreconcileService);
  }

  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    user = signal<UserStub | null>({ displayName: 'Ana López', username: 'ana' });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe('reversión simulada (éxito)', () => {
    beforeEach(() => vi.useFakeTimers());

    it('request deja la corrida pendiente con el motivo recortado y la desconcilia al terminar la espera', () => {
      const service = setup();

      service.request('CON-0001', '  Depósito duplicado  ');

      expect(store.find('CON-0001')?.status).toBe('desconciliacion_pendiente');
      expect(store.reasonOf('CON-0001')).toBe('Depósito duplicado');
      expect(store.historyOf('CON-0001')[0]).toMatchObject({ type: 'desconciliacion_solicitada', user: 'Ana López' });

      vi.advanceTimersByTime(REVERSAL_DELAY_MS - 1);
      expect(store.find('CON-0001')?.status).toBe('desconciliacion_pendiente');

      vi.advanceTimersByTime(1);
      expect(store.find('CON-0001')?.status).toBe('desconciliado');
      expect(store.historyOf('CON-0001').map((e) => e.type)).toEqual(['desconciliada', 'desconciliacion_solicitada']);
    });

    it('sin displayName usa el username, y sin sesión "Usuario"', () => {
      user.set({ username: 'ana' });
      const service = setup();

      service.request('CON-0001', 'Motivo');
      user.set(null);
      service.request('CON-0002', 'Motivo');

      expect(store.historyOf('CON-0001')[0].user).toBe('ana');
      expect(store.historyOf('CON-0002')[0].user).toBe('Usuario');
    });

    it('retoma al crearse las reversiones que quedaron en curso (p. ej. tras recargar)', () => {
      // Estado previo como lo dejaría la sesión anterior.
      localStorage.setItem(
        'conciliation.runs.local.v1',
        JSON.stringify({ unreconciles: { 'CON-0004': { status: 'desconciliacion_pendiente', reason: 'Motivo' } } }),
      );

      setup();
      expect(store.find('CON-0004')?.status).toBe('desconciliacion_pendiente');

      vi.advanceTimersByTime(REVERSAL_DELAY_MS);

      expect(store.find('CON-0004')?.status).toBe('desconciliado');
    });
  });

  describe('con la reversión controlada', () => {
    let service: ControlledUnreconcileService;

    beforeEach(() => {
      service = setup(ControlledUnreconcileService) as ControlledUnreconcileService;
    });

    it('si la reversión falla pasa a "error_reversion" con el mensaje del error', () => {
      service.outcome = () => throwError(() => new Error('NetSuite no respondió'));

      service.request('CON-0001', 'Motivo');

      expect(store.find('CON-0001')?.status).toBe('error_reversion');
      expect(store.historyOf('CON-0001')[0]).toMatchObject({ type: 'error_reversion', detail: 'NetSuite no respondió' });
    });

    it('un error sin mensaje usa el texto por defecto', () => {
      service.outcome = () => throwError(() => 'boom');

      service.request('CON-0001', 'Motivo');

      expect(store.historyOf('CON-0001')[0].detail).toBe('No se pudo revertir el asiento.');
    });

    it('retry vuelve a pendiente, registra el reintento y desconcilia si ahora va bien', () => {
      service.outcome = () => throwError(() => new Error('Timeout'));
      service.request('CON-0001', 'Motivo');
      const ok = new Subject<void>();
      service.outcome = () => ok;

      service.retry('CON-0001');
      expect(store.find('CON-0001')?.status).toBe('desconciliacion_pendiente');
      expect(store.historyOf('CON-0001')[0]).toMatchObject({ type: 'reintento_reversion', user: 'Ana López' });

      ok.next();

      expect(store.find('CON-0001')?.status).toBe('desconciliado');
      expect(store.reasonOf('CON-0001')).toBe('Motivo');
    });

    it('no lanza una segunda reversión de la misma corrida mientras la primera sigue en curso', () => {
      const pending = new Subject<void>();
      service.outcome = () => pending;

      service.request('CON-0001', 'Motivo');
      service.retry('CON-0001');

      expect(service.calls).toEqual(['CON-0001']);

      pending.next();
      service.retry('CON-0001');
      expect(service.calls).toEqual(['CON-0001', 'CON-0001']);
    });
  });
});
