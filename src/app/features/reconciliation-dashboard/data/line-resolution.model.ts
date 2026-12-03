import { ReconciliationBankMovement } from './reconciliation-result.model';

/** Acción con la que se resuelve una línea: marcarla pendiente, ajustar el monto o reconciliar con un archivo. */
export type LineActionType = 'pendiente' | 'ajuste' | 'reconciliacion';

/** Acción registrada sobre una línea: el motivo y, al ajustar, los movimientos del banco elegidos. */
export interface LineResolution {
  rowId: string;
  type: LineActionType;
  comment: string;
  movements?: ReconciliationBankMovement[];
}

/** Etiqueta visible de cada {@link LineActionType}. */
export const LINE_ACTION_LABEL: Record<LineActionType, string> = {
  pendiente: 'Marcada como pendiente',
  ajuste: 'Monto ajustado',
  reconciliacion: 'Reconciliada con archivo',
};
