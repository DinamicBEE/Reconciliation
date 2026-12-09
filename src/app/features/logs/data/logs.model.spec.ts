import { PostingDaySummary } from './logs-api.service';
import { POSTING_DAY_STATUS_META, SEND_REQUEST_STATUS_META, metaOptions, postingDayStatus } from './logs.model';

function day(overrides: Partial<PostingDaySummary> = {}): PostingDaySummary {
  return {
    locationId: 7,
    locationName: 'Centro',
    businessDate: '2026-10-02',
    pending: 0,
    sent: 0,
    posted: 10,
    postedWithWarning: 0,
    failed: 0,
    excluded: 0,
    total: 10,
    ...overrides,
  };
}

describe('postingDayStatus', () => {
  it('todo contabilizado es "contabilizado"', () => {
    expect(postingDayStatus(day())).toBe('contabilizado');
  });

  it('las fallas mandan sobre todo lo demás', () => {
    expect(postingDayStatus(day({ failed: 1, pending: 3, sent: 2, postedWithWarning: 4 }))).toBe('fallas');
  });

  it('lo pendiente o enviado queda "en_proceso" aunque haya avisos', () => {
    expect(postingDayStatus(day({ pending: 1, postedWithWarning: 2 }))).toBe('en_proceso');
    expect(postingDayStatus(day({ sent: 1 }))).toBe('en_proceso');
  });

  it('solo con avisos queda "avisos"', () => {
    expect(postingDayStatus(day({ postedWithWarning: 1 }))).toBe('avisos');
  });
});

describe('metaOptions', () => {
  it('convierte el mapa de etiquetas en opciones de select, en orden', () => {
    expect(metaOptions(POSTING_DAY_STATUS_META)).toEqual([
      { value: 'fallas', label: 'Con fallas' },
      { value: 'en_proceso', label: 'En proceso' },
      { value: 'avisos', label: 'Con avisos' },
      { value: 'contabilizado', label: 'Contabilizado' },
    ]);
    expect(metaOptions(SEND_REQUEST_STATUS_META).map((o) => o.value)).toEqual(['OPEN', 'DONE', 'SKIPPED', 'ERROR']);
  });
});
