import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DEFAULT_PALETTE_HEX, PALETTE_OPTIONS, PaletteService } from './palette.service';
import { ThemeMode, ThemeService } from './theme.service';

const KEY = 'conciliation-palette';
const VIOLETA = '#7c3aed';

describe('PaletteService', () => {
  let mode: ReturnType<typeof signal<ThemeMode>>;

  // El servicio lee localStorage al construirse: cada prueba prepara antes de inyectarlo.
  function create(saved?: string): PaletteService {
    if (saved !== undefined) localStorage.setItem(KEY, saved);
    mode = signal<ThemeMode>('light');
    TestBed.configureTestingModule({ providers: [{ provide: ThemeService, useValue: { mode } }] });
    const service = TestBed.inject(PaletteService);
    TestBed.tick();
    return service;
  }

  const token = (name: string) => document.documentElement.style.getPropertyValue(name);

  beforeEach(() => localStorage.clear());

  afterEach(() => {
    document.documentElement.removeAttribute('style');
    localStorage.clear();
  });

  it('el acento por defecto es Azul', () => {
    expect(DEFAULT_PALETTE_HEX).toBe('#2563eb');
    expect(PALETTE_OPTIONS.find((o) => o.hex === DEFAULT_PALETTE_HEX)?.name).toBe('Azul');
  });

  describe('acento inicial', () => {
    it('sin nada guardado arranca en Azul', () => {
      expect(create().selected()).toBe(DEFAULT_PALETTE_HEX);
    });

    it('usa el acento guardado si sigue en el catálogo', () => {
      expect(create(VIOLETA).selected()).toBe(VIOLETA);
    });

    it('un valor guardado fuera del catálogo cae a Azul', () => {
      expect(create('#123456').selected()).toBe(DEFAULT_PALETTE_HEX);
      expect(localStorage.getItem(KEY)).toBe(DEFAULT_PALETTE_HEX);
    });
  });

  describe('select', () => {
    it('cambia el acento y lo guarda', () => {
      const service = create();
      service.select(VIOLETA);
      TestBed.tick();

      expect(service.selected()).toBe(VIOLETA);
      expect(localStorage.getItem(KEY)).toBe(VIOLETA);
    });

    it('ignora un color fuera del catálogo', () => {
      const service = create(VIOLETA);
      service.select('#000000');
      TestBed.tick();

      expect(service.selected()).toBe(VIOLETA);
      expect(localStorage.getItem(KEY)).toBe(VIOLETA);
    });

    it('elegir el acento activo lo mantiene (no hay "sin acento")', () => {
      const service = create(VIOLETA);
      service.select(VIOLETA);

      expect(service.selected()).toBe(VIOLETA);
      expect('reset' in service).toBe(false);
    });
  });

  describe('tokens en <html>', () => {
    it('al arrancar aplica la paleta del acento por defecto', () => {
      create();

      expect(token('--color-primary')).not.toBe('');
      expect(token('--color-on-primary')).toBe('#ffffff');
      expect(localStorage.getItem(KEY)).toBe(DEFAULT_PALETTE_HEX);
    });

    it('cambiar de acento recalcula los tokens', () => {
      const service = create();
      const azul = token('--color-primary');
      service.select(VIOLETA);
      TestBed.tick();

      expect(token('--color-primary')).not.toBe(azul);
    });

    it('cambiar a modo oscuro recalcula los tokens con el mismo acento', () => {
      const service = create(VIOLETA);
      const light = token('--color-background');
      mode.set('dark');
      TestBed.tick();

      expect(token('--color-background')).not.toBe(light);
      expect(token('--color-on-primary')).not.toBe('#ffffff');
      expect(service.selected()).toBe(VIOLETA);
    });
  });
});
