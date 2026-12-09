import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LogKind } from '../data/logs.model';
import { CaptureLog } from '../capture-log/capture-log';
import { PostingLog } from '../posting-log/posting-log';
import { AttemptLog } from '../attempt-log/attempt-log';

/**
 * Pantalla de una bitácora del DED: elige captura, contabilización o intentos, que leen el back.
 *
 * @remarks `kind` llega de `data` de la ruta.
 * @see docs/codigo/bitacoras.md#pantalla
 */
@Component({
  selector: 'app-log-viewer',
  imports: [CaptureLog, PostingLog, AttemptLog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './log-viewer.html',
  styleUrl: './log-viewer.scss',
})
export class LogViewer {
  readonly kind = input.required<LogKind>();
}
