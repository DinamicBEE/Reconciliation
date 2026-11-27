import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReconciliationRun } from '../../data/reconciliation-run.model';
import { UnreconcileModal } from './unreconcile-modal';

const RUN: ReconciliationRun = {
  id: '3',
  code: 'CON-0003',
  createdAt: '2026-10-01',
  companyName: 'Cóctel del Mar',
  storeName: 'Centro',
  periodStart: '2026-09-01',
  periodEnd: '2026-09-15',
  status: 'conciliado',
  comments: '',
  salesCount: 0,
};

const EMPTY_ERROR = 'Escribe el motivo de la acción.';
const WEAK_ERROR = 'Describe el motivo con palabras completas (mínimo 10 caracteres y dos palabras).';
const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

describe('UnreconcileModal', () => {
  let fixture: ComponentFixture<UnreconcileModal>;
  let confirmed: string[];
  let cancelled: number;

  // El modal se pinta en el overlay (document.body), no dentro del host.
  const field = () => document.body.querySelector<HTMLTextAreaElement>('#unreconcile-reason');
  const errorBox = () => document.body.querySelector<HTMLElement>('#unreconcile-reason-error');
  const button = (label: string) =>
    Array.from(document.body.querySelectorAll<HTMLButtonElement>('.ant-modal-footer button')).find((b) => norm(b.textContent) === label)!;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function open(run: ReconciliationRun | null = RUN): Promise<void> {
    fixture.componentRef.setInput('run', run);
    await settle();
  }

  async function type(text: string): Promise<void> {
    field()!.value = text;
    field()!.dispatchEvent(new Event('input'));
    await settle();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [UnreconcileModal] });
    fixture = TestBed.createComponent(UnreconcileModal);
    confirmed = [];
    cancelled = 0;
    fixture.componentInstance.confirmed.subscribe((reason) => confirmed.push(reason));
    fixture.componentInstance.cancelled.subscribe(() => cancelled++);
  });

  afterEach(() => fixture.destroy());

  it('cerrado mientras no recibe una corrida', async () => {
    await open(null);

    expect(field()).toBeNull();
  });

  it('abierto muestra la conciliación, su tienda y su periodo', async () => {
    await open();

    expect(norm(document.body.querySelector('.unreconcile__intro')?.textContent)).toContain(
      'Se pedirá revertir la conciliación CON-0003 de Centro (01/09/2026 – 15/09/2026).',
    );
    expect(field()!.required).toBe(true);
  });

  it('no muestra el error antes de interactuar', async () => {
    await open();

    expect(errorBox()!.hidden).toBe(true);
    expect(field()!.getAttribute('aria-invalid')).toBe('false');
  });

  it('sin motivo no emite y al intentar muestra el error y enfoca el campo', async () => {
    await open();

    button('Desconciliar').click();
    await settle();

    expect(confirmed).toEqual([]);
    expect(errorBox()!.hidden).toBe(false);
    expect(norm(errorBox()!.textContent)).toBe(EMPTY_ERROR);
    expect(field()!.getAttribute('aria-invalid')).toBe('true');
    expect(field()!.getAttribute('aria-describedby')).toBe('unreconcile-reason-error');
    expect(document.activeElement).toBe(field());
  });

  it('con un motivo de relleno no emite y explica la regla', async () => {
    await open();
    await type('asdf');

    button('Desconciliar').click();
    await settle();

    expect(confirmed).toEqual([]);
    expect(norm(errorBox()!.textContent)).toBe(WEAK_ERROR);
  });

  it('con un motivo válido emite el texto recortado', async () => {
    await open();
    await type('   Depósito duplicado en el banco   ');

    button('Desconciliar').click();
    await settle();

    expect(confirmed).toEqual(['Depósito duplicado en el banco']);
    expect(errorBox()!.hidden).toBe(true);
  });

  it('Enter en el formulario (submit) también confirma', async () => {
    await open();
    await type('Depósito duplicado en el banco');

    document.body.querySelector('form.unreconcile')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();

    expect(confirmed).toEqual(['Depósito duplicado en el banco']);
  });

  it('"Cancelar" emite cancelled sin confirmar', async () => {
    await open();

    button('Cancelar').click();

    expect(cancelled).toBe(1);
    expect(confirmed).toEqual([]);
  });

  it('al abrir otra corrida limpia el motivo y el error', async () => {
    await open();
    button('Desconciliar').click();
    await type('Algo escrito');

    await open({ ...RUN, id: '4', code: 'CON-0004' });

    expect(field()!.value).toBe('');
    expect(errorBox()!.hidden).toBe(true);
  });
});
