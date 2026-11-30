import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReconciliationResultStatus } from '../../data/reconciliation-result.model';
import { ResultStatusTag } from './result-status-tag';

describe('ResultStatusTag', () => {
  let fixture: ComponentFixture<ResultStatusTag>;

  async function render(status: ReconciliationResultStatus, reconciled?: boolean): Promise<HTMLElement> {
    fixture = TestBed.createComponent(ResultStatusTag);
    fixture.componentRef.setInput('status', status);
    if (reconciled !== undefined) fixture.componentRef.setInput('reconciled', reconciled);
    await fixture.whenStable();
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('nz-tag')!;
  }

  it.each([
    ['coincide', 'Coincide', 'success'],
    ['diferencia', 'Diferencia', 'warning'],
    ['sin_coincidencia', 'Sin coincidencia', 'error'],
  ] as const)('%s se muestra como "%s" con el color %s', async (status, label, color) => {
    const tag = await render(status);

    expect(tag.textContent!.trim()).toBe(label);
    expect(tag.classList.contains(`ant-tag-${color}`)).toBe(true);
  });

  it('cada estado usa un color distinto', async () => {
    const colors = new Set<string>();
    for (const status of ['coincide', 'diferencia', 'sin_coincidencia'] as const) {
      const tag = await render(status);
      colors.add(Array.from(tag.classList).find((c) => /^ant-tag-(success|warning|error)$/.test(c))!);
    }
    expect(colors.size).toBe(3);
  });

  it('al cambiar el estado actualiza etiqueta y color', async () => {
    const tag = await render('coincide');
    fixture.componentRef.setInput('status', 'sin_coincidencia');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(tag.textContent!.trim()).toBe('Sin coincidencia');
    expect(tag.classList.contains('ant-tag-error')).toBe(true);
    expect(tag.classList.contains('ant-tag-success')).toBe(false);
  });

  describe('conciliación confirmada (reconciled)', () => {
    it('una coincidencia dice "Conciliado" y conserva el color success', async () => {
      const tag = await render('coincide', true);

      expect(tag.textContent!.trim()).toBe('Conciliado');
      expect(tag.classList.contains('ant-tag-success')).toBe(true);
    });

    it.each([
      ['diferencia', 'Diferencia'],
      ['sin_coincidencia', 'Sin coincidencia'],
    ] as const)('no cambia la etiqueta de %s', async (status, label) => {
      expect((await render(status, true)).textContent!.trim()).toBe(label);
    });

    it('con reconciled en false sigue diciendo "Coincide"', async () => {
      expect((await render('coincide', false)).textContent!.trim()).toBe('Coincide');
    });
  });
});
