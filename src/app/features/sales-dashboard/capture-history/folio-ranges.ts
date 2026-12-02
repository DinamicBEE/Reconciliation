import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FolioRange } from '../data/sales-api.service';
import { folioDocTypeLabel } from '../data/capture-run.util';

/**
 * Series de folios de una corrida (prefijo y tipo), con los folios no recibidos.
 *
 * @remarks Componente aparte: un `<thead>` anidado dentro de `nz-table` se toma como encabezado de esta.
 * @see docs/codigo/ventas.md#historial-de-capturas
 */
@Component({
  selector: 'app-folio-ranges',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <table class="folio-ranges">
      <caption class="visually-hidden">Rangos de folios recibidos</caption>
      <thead>
        <tr>
          <th scope="col">Prefijo</th>
          <th scope="col">Documento</th>
          <th scope="col" class="text-right">Desde</th>
          <th scope="col" class="text-right">Hasta</th>
          <th scope="col" class="text-right">Recibidos</th>
          <th scope="col" class="text-right">No recibidos</th>
          <th scope="col">Folios no recibidos</th>
        </tr>
      </thead>
      <tbody>
        @for (range of ranges(); track range.prefix + range.docType) {
          <tr>
            <td class="font-mono">{{ range.prefix }}</td>
            <td>{{ docTypeLabel(range.docType) }}</td>
            <td class="text-right font-mono">{{ range.folioMin }}</td>
            <td class="text-right font-mono">{{ range.folioMax }}</td>
            <td class="text-right font-mono">{{ range.receivedCount }}</td>
            <td class="text-right font-mono" [class.folio-ranges__missing]="(range.missingCount ?? 0) > 0">
              {{ range.missingCount ?? '—' }}
            </td>
            <td class="font-mono folio-ranges__list">{{ range.missingRanges ?? '—' }}</td>
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    .folio-ranges {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th {
      padding: 6px 8px;
      font-size: 12px;
      font-weight: 600;
      color: var(--color-muted-foreground);
      text-align: start;
      border-bottom: 1px solid var(--color-border);
    }
    td {
      padding: 6px 8px;
      border-bottom: 1px solid var(--color-border);
    }
    .text-right {
      text-align: end;
    }
    .folio-ranges__missing {
      color: var(--color-tag-warning-fg);
      font-weight: 600;
    }
    /* Los rangos no recibidos pueden ser una lista larga separada por comas. */
    .folio-ranges__list {
      overflow-wrap: anywhere;
    }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
      border: 0;
    }
  `,
})
export class FolioRanges {
  readonly ranges = input.required<readonly FolioRange[]>();
  protected readonly docTypeLabel = folioDocTypeLabel;
}
