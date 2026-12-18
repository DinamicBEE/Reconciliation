import { ChangeDetectionStrategy, Component, computed, inject, signal, TemplateRef, viewChild, viewChildren } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzSelectComponent, NzSelectModule } from 'ng-zorro-antd/select';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzAvatarModule } from 'ng-zorro-antd/avatar';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { HttpErrorResponse } from '@angular/common/http';
import { AppUser, LAST_ADMIN_MESSAGE, RoleId, STATUS_META, STATUS_OPTIONS, UserStatus, fullName } from '../data/user-management.model';
import { AccessCatalogService } from '../../../core/auth/access-catalog.service';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { RoleFilter, StatusFilter, UserManagementService } from '../data/user-management.service';
import { avatarTokensFor, initialsFor } from '../../../shared/utils/avatar-color.util';
import { StatusChip } from '../status-chip/status-chip';
import { UserCreateModal } from '../user-create-modal/user-create-modal';
import { PageHeaderService } from '../../../core/layout/header/page-header.service';
import { registerTour } from '../../../core/tour/register-tour';
import { showOptions } from '../../../core/tour/show-options';
import { userListTour } from './user-list.tour';

@Component({
  selector: 'app-user-list',
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    NzButtonModule,
    NzCardModule,
    NzTableModule,
    NzSelectModule,
    NzInputModule,
    NzAvatarModule,
    NzCheckboxModule,
    NzTooltipModule,
    NzModalModule,
    StatusChip,
    UserCreateModal,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './user-list.html',
  styleUrl: './user-list.scss',
})
export class UserList {
  private readonly pageHeader = inject(PageHeaderService);
  private readonly headerActions = viewChild<TemplateRef<unknown>>('headerActions');
  // Selectores que la guía despliega para mostrar sus opciones.
  private readonly roleFilter = viewChild('roleFilter', { read: NzSelectComponent });
  private readonly statusFilter = viewChild('statusFilter', { read: NzSelectComponent });
  private readonly rowRoles = viewChildren('rowRoles', { read: NzSelectComponent });
  // Menú de estado de la primera fila, abierto por la guía.
  protected readonly statusMenuOpen = signal(false);
  protected readonly service = inject(UserManagementService);
  private readonly message = inject(NzMessageService);
  private readonly modal = inject(NzModalService);
  private readonly router = inject(Router);
  private readonly accessCatalog = inject(AccessCatalogService);
  private readonly access = inject(AccessControlService);

  protected readonly fullName = fullName;
  protected readonly statusMeta = STATUS_META;
  protected readonly createModalOpen = signal(false);
  // Roles de `GET /roles`: filtro y selector de la fila.
  protected readonly roleOptions = this.accessCatalog.roleOptions;
  protected readonly rolesLoading = this.accessCatalog.loading;
  // Cambiar roles exige `manage_roles` (403 ROLE_ASSIGNMENT_FORBIDDEN si falta).
  protected readonly canChangeRoles = computed(() => this.access.hasPermission('manage_roles'));

  protected readonly roleFilterOptions = computed<{ value: RoleFilter; label: string }[]>(() => [
    { value: 'all', label: 'Todos los roles' },
    ...this.accessCatalog.roleOptions(),
  ]);

  protected readonly statusFilterOptions: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: 'Todos los estados' },
    ...STATUS_OPTIONS,
  ];

  constructor() {
    this.pageHeader.bind(() => ({ actions: this.headerActions() ?? null }));
    // Sincroniza la lista con `GET /users` al entrar (best-effort).
    this.service.syncFromBackend();
    // Se abre sola la primera vez, con los roles y al menos una fila cargados.
    registerTour(
      userListTour({
        filters: showOptions(this.roleFilter, this.statusFilter),
        status: {
          onEnter: () => this.statusMenuOpen.set(true),
          onLeave: () => this.statusMenuOpen.set(false),
        },
        roles: showOptions(() => this.rowRoles()[0]),
      }),
      { ready: () => !this.rolesLoading() && this.service.filteredUsers().length > 0 },
    );
  }

  protected onSearchChange(value: string): void {
    this.service.setSearch(value);
  }

  protected onRoleFilterChange(value: RoleFilter): void {
    this.service.setRoleFilter(value);
  }

  protected onStatusFilterChange(value: StatusFilter): void {
    this.service.setStatusFilter(value);
  }

  protected avatarStyle(user: AppUser): Record<string, string> {
    return avatarTokensFor(user.id);
  }

  protected initials(user: AppUser): string {
    return initialsFor(fullName(user));
  }

  protected onRowClick(user: AppUser): void {
    this.router.navigate(['/usuarios', user.id]);
  }

  // --- Rol: selector en la fila, sin confirmación ---
  protected onRoleQuickChange(user: AppUser, roleIds: RoleId[]): void {
    if (roleIds.length === 0) {
      this.message.error('Selecciona al menos un rol.');
      return;
    }
    // `PATCH /users/{id}/roles` con los permisos por defecto de los nuevos roles.
    // Ver docs/codigo/usuarios-pantallas.md#lista-de-usuarios
    this.service.changeRoles(user.id, roleIds, this.accessCatalog.defaultPermissionsForRoles(roleIds)).subscribe({
      next: () => this.message.success(`Roles de ${fullName(user)} actualizados.`),
      error: (err: unknown) => this.showMutationError(err),
    });
  }

  // Solo red caída (status 0) y errores locales; el resto lo avisa el interceptor.
  private showMutationError(err: unknown): void {
    if (err instanceof HttpErrorResponse) {
      if (err.status === 0) this.message.error('No se pudo conectar con el servidor. Intenta de nuevo.');
      return;
    }
    this.message.error(err instanceof Error ? err.message : 'No se pudo completar la acción.');
  }

  // --- Estado: `PATCH /users/{id}/status` tras confirmar; el modal gira hasta la respuesta ---
  protected onStatusChangeRequest(user: AppUser, next: UserStatus): void {
    if (this.service.leavesNoActiveAdmin(user.id, { status: next })) {
      this.message.warning(LAST_ADMIN_MESSAGE, { nzDuration: 6000 });
      return;
    }
    const label = STATUS_META[next].label;
    this.modal.confirm({
      nzTitle: 'Cambiar estado',
      nzContent: `¿Cambiar el estado de <b>${fullName(user)}</b> a <b>${label}</b>?`,
      nzOkText: 'Cambiar',
      nzOnOk: () =>
        new Promise<void>((resolve, reject) => {
          this.service.setStatus(user.id, next).subscribe({
            next: () => {
              this.message.success(`Estado de ${fullName(user)} actualizado a ${label}.`);
              resolve();
            },
            error: (err: unknown) => {
              // Solo red caída y errores locales; el resto lo avisa el interceptor.
              if (err instanceof HttpErrorResponse) {
                if (err.status === 0) this.message.error('No se pudo conectar con el servidor. Intenta de nuevo.');
              } else {
                this.message.error(err instanceof Error ? err.message : 'No se pudo completar la acción.');
              }
              reject();
            },
          });
        }),
    });
  }

  // `POST /users/{id}/reset-password`: nueva temporal y cierre de todas las sesiones.
  protected onResetPasswordClick(user: AppUser): void {
    this.modal.confirm({
      nzTitle: 'Restablecer contraseña',
      nzContent: `¿Restablecer la contraseña de <b>${fullName(user)}</b>? Se generará una nueva contraseña temporal, deberá cambiarla al iniciar sesión y se cerrarán todas sus sesiones activas.`,
      nzOkText: 'Restablecer',
      nzOnOk: () =>
        new Promise<void>((resolve, reject) => {
          this.service.resetPassword(user.id).subscribe({
            next: (tempPassword) => {
              this.message.success(`Contraseña de ${fullName(user)} restablecida. Temporal: ${tempPassword}`, { nzDuration: 8000 });
              resolve();
            },
            error: (err: unknown) => {
              this.showMutationError(err);
              reject();
            },
          });
        }),
    });
  }

  // Sin baja propia (409 CANNOT_DELETE_SELF) ni del último administrador (409 LAST_ADMIN_REQUIRED).
  protected isSelf(user: AppUser): boolean {
    return this.service.currentAppUser()?.id === user.id;
  }

  protected isLastAdmin(user: AppUser): boolean {
    return this.service.leavesNoActiveAdmin(user.id, null);
  }

  protected deleteHint(user: AppUser): string {
    if (this.isSelf(user)) return 'No puedes eliminar tu propia cuenta';
    if (this.isLastAdmin(user)) return 'Es el último administrador activo; no se puede eliminar';
    return 'Eliminar';
  }

  // `DELETE /users/{id}`: baja lógica (conserva historial, libera el correo).
  protected onDeleteClick(user: AppUser): void {
    this.modal.confirm({
      nzTitle: 'Eliminar usuario',
      nzContent: `¿Eliminar a <b>${fullName(user)}</b>? Dejará de poder iniciar sesión y se cerrarán sus sesiones. Su historial se conserva y su correo quedará libre.`,
      nzOkText: 'Eliminar',
      nzOkDanger: true,
      nzOnOk: () =>
        new Promise<void>((resolve, reject) => {
          this.service.deleteUser(user.id).subscribe({
            next: () => {
              this.message.success(`${fullName(user)} fue eliminado.`);
              resolve();
            },
            error: (err: unknown) => {
              this.showMutationError(err);
              reject();
            },
          });
        }),
    });
  }
}
