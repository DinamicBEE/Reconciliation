import { TestBed } from '@angular/core/testing';
import { IntegrationStatusTag } from './integration-status-tag';

describe('IntegrationStatusTag', () => {
  async function render(code: string, description: string): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(IntegrationStatusTag);
    fixture.componentRef.setInput('code', code);
    fixture.componentRef.setInput('description', description);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('nz-tag')!;
  }

  it.each([
    ['PENDING', 'default'],
    ['SENT', 'blue'],
    ['POSTED', 'success'],
    ['POSTED_WITH_WARNING', 'warning'],
    ['FAILED', 'error'],
    ['EXCLUDED', 'purple'],
  ])('"%s" se pinta en color %s', async (code, color) => {
    const tag = await render(code, 'Texto');
    expect(tag.classList).toContain(`ant-tag-${color}`);
  });

  it('el texto siempre es la descripción del backend', async () => {
    const tag = await render('POSTED', 'Contabilizada en NetSuite');
    expect(tag.textContent?.trim()).toBe('Contabilizada en NetSuite');
  });

  it('un código desconocido se pinta en gris con su descripción', async () => {
    const tag = await render('NUEVO', 'Estado nuevo');
    expect(tag.textContent?.trim()).toBe('Estado nuevo');
    expect(tag.classList).toContain('ant-tag-default');
  });
});
