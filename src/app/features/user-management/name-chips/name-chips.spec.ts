import { TestBed } from '@angular/core/testing';
import { NameChips } from './name-chips';

async function mount(names: string[]) {
  TestBed.configureTestingModule({ imports: [NameChips] });
  const fixture = TestBed.createComponent(NameChips);
  fixture.componentRef.setInput('names', names);
  fixture.componentRef.setInput('label', 'Ubicaciones');
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  return { fixture, host, more: () => host.querySelector<HTMLButtonElement>('.name-chips__more') };
}

describe('NameChips', () => {
  it('con dos nombres los muestra todos, sin "+N más"', async () => {
    const { host, more } = await mount(['Centro', 'Norte']);

    expect([...host.querySelectorAll('.chip')].map((c) => c.textContent!.trim())).toEqual(['Centro', 'Norte']);
    expect(more()).toBeNull();
  });

  it('con más de dos el botón dice cuántos faltan y cuáles, y abre la lista completa', async () => {
    const { fixture, more } = await mount(['Centro', 'Norte', 'Sur', 'Usaquén']);

    expect(more()!.textContent!.trim()).toBe('+2 más');
    expect(more()!.getAttribute('aria-label')).toBe('+2 más: Sur, Usaquén');
    expect(more()!.getAttribute('aria-expanded')).toBe('false');

    more()!.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(document.querySelectorAll('.name-chips__list li')).toHaveLength(4);
    });
    expect(more()!.getAttribute('aria-expanded')).toBe('true');
  });
});
