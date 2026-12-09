import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UserStatus } from '../data/user-management.model';
import { StatusChip } from './status-chip';

// Host con `[(open)]`, como lo usa la lista de usuarios para la guía.
@Component({
  imports: [StatusChip],
  template: '<app-status-chip [status]="status()" [(open)]="open" (statusChange)="changes.push($event)" />',
})
class Host {
  readonly status = signal<UserStatus>('active');
  readonly open = signal(false);
  readonly changes: UserStatus[] = [];
}

describe('StatusChip', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    await fixture.whenStable();
  });

  afterEach(async () => {
    host.open.set(false);
    await fixture.whenStable();
  });

  const chip = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.status-chip')!;
  const menuItems = () => Array.from(document.querySelectorAll<HTMLElement>('.ant-dropdown-menu-item'));
  const labels = () => menuItems().map((li) => li.textContent?.trim());
  // nz-dropdown pinta el menú en un overlay de forma asíncrona.
  async function openMenu() {
    host.open.set(true);
    await fixture.whenStable();
    await vi.waitFor(() => expect(menuItems()).toHaveLength(3));
  }

  it('muestra el estado actual y su nombre accesible', () => {
    expect(chip().textContent).toContain('Activo');
    expect(chip().getAttribute('aria-label')).toBe('Cambiar estado, actual: Activo');
  });

  it('cerrado no muestra el menú', () => {
    expect(menuItems()).toEqual([]);
  });

  it('con open=true despliega el menú con los tres estados', async () => {
    await openMenu();

    expect(labels()).toEqual(['Activo', 'Inactivo', 'Bloqueado']);
  });

  it('al volver open a false cierra el menú', async () => {
    await openMenu();
    host.open.set(false);
    await fixture.whenStable();

    await vi.waitFor(() => expect(document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden)')).toBeNull());
  });

  it('al abrirlo con un clic propaga open=true al consumidor', async () => {
    chip().click();
    await vi.waitFor(() => expect(host.open()).toBe(true));
    await fixture.whenStable();

    await vi.waitFor(() => expect(labels()).toContain('Bloqueado'));
  });

  it('elegir otro estado emite statusChange; el actual no emite', async () => {
    await openMenu();
    menuItems()[0].click();
    menuItems()[2].click();

    expect(host.changes).toEqual(['blocked']);
  });
});
