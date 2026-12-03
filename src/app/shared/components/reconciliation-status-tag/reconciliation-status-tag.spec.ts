import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReconciliationStatusTag, isSaleReconciliationStatusCode } from './reconciliation-status-tag';

describe('isSaleReconciliationStatusCode', () => {
  it.each(['conciliado', 'desconciliado', 'por_conciliar', 'diferencia', 'sin_coincidencia'])('reconoce "%s"', (code) => {
    expect(isSaleReconciliationStatusCode(code)).toBe(true);
  });

  it.each(['NUEVO', '', 'Conciliado', 'toString', 'constructor', '__proto__'])('no reconoce "%s"', (code) => {
    expect(isSaleReconciliationStatusCode(code)).toBe(false);
  });
});

describe('ReconciliationStatusTag', () => {
  let fixture: ComponentFixture<ReconciliationStatusTag>;

  async function render(status: string, fallbackLabel?: string | null): Promise<HTMLElement> {
    fixture = TestBed.createComponent(ReconciliationStatusTag);
    fixture.componentRef.setInput('status', status);
    if (fallbackLabel !== undefined) fixture.componentRef.setInput('fallbackLabel', fallbackLabel);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('nz-tag')!;
  }

  it.each([
    ['conciliado', 'Conciliado', 'success'],
    ['desconciliado', 'Desconciliado', 'error'],
    ['por_conciliar', 'Por conciliar', 'warning'],
    ['diferencia', 'Con diferencia', 'orange'],
    ['sin_coincidencia', 'Sin coincidencia', 'volcano'],
  ])('"%s" se pinta como "%s" en color %s', async (code, label, color) => {
    const tag = await render(code);
    expect(tag.textContent?.trim()).toBe(label);
    expect(tag.classList).toContain(`ant-tag-${color}`);
  });

  it('un código conocido ignora el fallbackLabel', async () => {
    const tag = await render('diferencia', 'Otra descripción');
    expect(tag.textContent?.trim()).toBe('Con diferencia');
  });

  it('un código desconocido muestra el fallbackLabel en color default', async () => {
    const tag = await render('NUEVO', 'Estado nuevo del backend');
    expect(tag.textContent?.trim()).toBe('Estado nuevo del backend');
    expect(tag.classList).toContain('ant-tag-default');
  });

  it('un código desconocido sin fallbackLabel muestra el propio código', async () => {
    const tag = await render('NUEVO');
    expect(tag.textContent?.trim()).toBe('NUEVO');
    expect(tag.classList).toContain('ant-tag-default');
  });

  it('cambia la etiqueta y el color cuando cambia el estado', async () => {
    const tag = await render('por_conciliar');
    fixture.componentRef.setInput('status', 'sin_coincidencia');
    await fixture.whenStable();
    expect(tag.textContent?.trim()).toBe('Sin coincidencia');
    expect(tag.classList).toContain('ant-tag-volcano');
    expect(tag.classList).not.toContain('ant-tag-warning');
  });
});
