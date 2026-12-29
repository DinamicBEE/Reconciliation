import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { NzPopoverModule } from 'ng-zorro-antd/popover';

const MAX_VISIBLE = 2;

/**
 * Nombres asignados como chips; los que no caben se ven con "+N más".
 *
 * @see docs/codigo/usuarios-pantallas.md#nombres-como-chips
 */
@Component({
  selector: 'app-name-chips',
  imports: [NzPopoverModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './name-chips.scss',
  template: `
    @for (name of visible(); track $index) {
      <span class="chip">{{ name }}</span>
    }
    @if (hidden().length) {
      <button
        type="button"
        class="chip name-chips__more"
        nz-popover
        nzPopoverTrigger="click"
        nzPopoverPlacement="bottomLeft"
        [nzPopoverTitle]="label()"
        [nzPopoverContent]="all"
        (nzPopoverVisibleChange)="open.set($event)"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="'+' + hidden().length + ' más: ' + hidden().join(', ')"
      >
        +{{ hidden().length }} más
      </button>
    }
    <ng-template #all>
      <ul class="name-chips__list">
        @for (name of names(); track $index) {
          <li>{{ name }}</li>
        }
      </ul>
    </ng-template>
  `,
})
export class NameChips {
  readonly names = input.required<readonly string[]>();
  /** Título del popover, p. ej. "Ubicaciones". */
  readonly label = input.required<string>();

  protected readonly visible = computed(() => this.names().slice(0, MAX_VISIBLE));
  protected readonly hidden = computed(() => this.names().slice(MAX_VISIBLE));
  protected readonly open = signal(false);
}
