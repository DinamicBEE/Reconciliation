import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { AccessCatalogService } from '../../../core/auth/access-catalog.service';
import { AuditLogEntry } from '../data/user-management.model';

const MAX_NAMES = 3;

/**
 * Detalle de una entrada de la bitácora; los cambios de rol y permisos se resumen y despliegan su antes y después.
 *
 * @see docs/codigo/usuarios-pantallas.md#detalle-de-la-bitacora
 */
@Component({
  selector: 'app-audit-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './audit-detail.html',
  styleUrl: './audit-detail.scss',
})
export class AuditDetail {
  private readonly catalog = inject(AccessCatalogService);
  readonly entry = input.required<AuditLogEntry>();

  protected readonly change = computed(() => {
    const { action, detail, previousValue: before, newValue: after } = this.entry();
    if (!before || !after) return null;
    const added = after.filter((code) => !before.includes(code));
    const removed = before.filter((code) => !after.includes(code));
    if (!added.length && !removed.length) return null;

    const isRole = action === 'role_changed';
    const label = (code: string) => (isRole ? this.catalog.roleLabel(code) : this.catalog.permissionLabel(code));
    const summary = isRole ? roleSummary : permissionSummary;
    const toItems = (codes: string[], changed: string[]) =>
      codes.map((code) => ({ code, label: label(code), changed: changed.includes(code) }));

    return {
      context: this.roleContext(action, detail),
      lines: [summary('added', added.map(label)), summary('removed', removed.map(label))].filter((line) => line !== null),
      before: toItems(before, removed),
      after: toItems(after, added),
    };
  });

  // shortcut: el rol editado solo viene en el texto; leerlo de un campo cuando el back lo envíe.
  private roleContext(action: string, detail: string): string | null {
    const code = /\brol (.+?)\. Agregados:/.exec(detail)?.[1];
    if (!code) return null;
    const role = this.catalog.roleLabel(code);
    return action === 'role_permissions_changed' ? `Rol: ${role}` : `Por edición del rol ${role}`;
  }
}

type Direction = 'added' | 'removed';

function roleSummary(direction: Direction, names: string[]): string | null {
  if (!names.length) return null;
  const word = direction === 'added' ? 'asignado' : 'quitado';
  return `${names.length === 1 ? `Rol ${word}` : `Roles ${word}s`}: ${joinNames(names)}`;
}

function permissionSummary(direction: Direction, names: string[]): string | null {
  if (!names.length) return null;
  const one = names.length === 1;
  const verb = direction === 'added' ? (one ? 'Se agregó' : 'Se agregaron') : one ? 'Se quitó' : 'Se quitaron';
  return `${verb} ${names.length} ${one ? 'permiso' : 'permisos'}: ${joinNames(names)}`;
}

function joinNames(names: string[]): string {
  const rest = names.length - MAX_NAMES;
  return rest > 0 ? `${names.slice(0, MAX_NAMES).join(', ')} y ${rest} más` : names.join(', ');
}
