import { SaleDetail, SaleIntegration } from './sales-api.service';
import {
  cardLabel,
  customerDocumentLabel,
  dianCodesLabel,
  effectiveIntegrationStatus,
  integrationIssue,
  resultTypeLabel,
  taxLabel,
} from './sale-detail.util';

type Customer = NonNullable<SaleDetail['customer']>;

function customer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: 1,
    documentType: { code: '31', description: 'NIT' },
    document: '900123456',
    checkDigit: '7',
    name: 'Mariscos S.A.S.',
    email: null,
    phone: null,
    mobilePhone: null,
    address: null,
    personType: null,
    taxRegime: null,
    finalConsumer: false,
    ...overrides,
  };
}

describe('customerDocumentLabel', () => {
  it('une tipo de documento, número y dígito de verificación', () => {
    expect(customerDocumentLabel(customer())).toBe('NIT 900123456-7');
  });

  it('sin dígito de verificación muestra solo el número', () => {
    expect(customerDocumentLabel(customer({ documentType: { code: '13', description: 'Cédula de ciudadanía' }, checkDigit: null }))).toBe(
      'Cédula de ciudadanía 900123456',
    );
  });

  it('un dígito de verificación vacío se trata como ausente', () => {
    expect(customerDocumentLabel(customer({ checkDigit: '' }))).toBe('NIT 900123456');
  });

  it('sin tipo de documento muestra el número (con dígito si lo hay)', () => {
    expect(customerDocumentLabel(customer({ documentType: null }))).toBe('900123456-7');
    expect(customerDocumentLabel(customer({ documentType: null, checkDigit: null }))).toBe('900123456');
  });
});

describe('dianCodesLabel', () => {
  it('lista los códigos como "código descripción" separados por coma', () => {
    expect(
      dianCodesLabel([
        { code: '10', description: 'Efectivo' },
        { code: '48', description: 'Tarjeta Crédito' },
      ]),
    ).toBe('10 Efectivo, 48 Tarjeta Crédito');
  });

  it('con un solo código no agrega separador', () => {
    expect(dianCodesLabel([{ code: '10', description: 'Efectivo' }])).toBe('10 Efectivo');
  });

  it('sin códigos devuelve "—"', () => {
    expect(dianCodesLabel([])).toBe('—');
  });
});

describe('cardLabel', () => {
  it('une franquicia y adquirente con " · "', () => {
    expect(cardLabel('VISA', 'Credibanco')).toBe('VISA · Credibanco');
  });

  it('con solo uno de los dos muestra ese', () => {
    expect(cardLabel('MASTERCARD', null)).toBe('MASTERCARD');
    expect(cardLabel(null, 'Redeban')).toBe('Redeban');
  });

  it('sin franquicia ni adquirente (no es tarjeta) devuelve "—"', () => {
    expect(cardLabel(null, null)).toBe('—');
    expect(cardLabel('', '')).toBe('—');
  });
});

describe('taxLabel', () => {
  it.each([
    ['01', 'IVA (01)'],
    ['02', 'IC (02)'],
    ['03', 'ICA (03)'],
    ['04', 'INC (04)'],
    ['22', 'Impuesto a las bolsas (22)'],
  ])('el código %s se muestra como "%s"', (code, expected) => {
    expect(taxLabel(code)).toBe(expected);
  });

  it('un código que no está en el catálogo se muestra tal cual', () => {
    expect(taxLabel('ZZ')).toBe('ZZ');
  });
});

describe('resultTypeLabel', () => {
  it.each([
    ['recoverable', 'Recuperable (se reintenta solo)'],
    ['functional', 'Funcional (requiere acción del administrador)'],
    ['support', 'De soporte (requiere atención de soporte)'],
    ['warning', 'Advertencia'],
    ['skipped', 'Omitida'],
    ['excluded', 'Excluida'],
  ])('traduce %s', (type, label) => {
    expect(resultTypeLabel(type)).toBe(label);
  });

  it('un tipo desconocido sale tal cual', () => {
    expect(resultTypeLabel('nuevo_tipo')).toBe('nuevo_tipo');
  });

  it('sin tipo (null o vacío) devuelve null', () => {
    expect(resultTypeLabel(null)).toBeNull();
    expect(resultTypeLabel('')).toBeNull();
  });
});

describe('integrationIssue', () => {
  function integration(overrides: Partial<SaleIntegration> = {}): SaleIntegration {
    return {
      status: { code: 'PENDING', description: 'Pendiente' },
      netsuiteTransaction: null,
      postedAt: null,
      resultCode: null,
      resultType: null,
      message: null,
      ...overrides,
    };
  }

  // Venta de ayer: aún dentro del plazo de reintento.
  const issueOf = (value: SaleIntegration | null, date: string | null = '2026-12-21') =>
    integrationIssue(value, date, new Date(2026, 11, 22, 23, 30));

  it('sin integración, sin código o contabilizada no hay error', () => {
    expect(issueOf(null)).toBeNull();
    expect(issueOf(integration())).toBeNull();
    expect(issueOf(integration({ status: { code: 'POSTED', description: 'Contabilizada' }, resultCode: 'ITEM_NOT_FOUND' }))).toBeNull();
  });

  it('un código conocido trae el dato que falta y la acción del back', () => {
    expect(issueOf(integration({ resultCode: 'STORE_NOT_MAPPED' }))).toEqual({
      severity: 'error',
      title: 'Requiere acción del administrador',
      missingData: 'Homologación de la tienda (storeId) a una ubicación activa de NetSuite',
      action: 'Homologar la tienda en NetSuite y reprocesar el día',
      code: 'STORE_NOT_MAPPED',
    });
  });

  it('un código nuevo usa el tipo; sin tipo, soporte', () => {
    expect(issueOf(integration({ resultCode: 'NETSUITE_SAVE_ERROR', resultType: 'recoverable' }))?.severity).toBe('warning');
    expect(issueOf(integration({ resultCode: 'NUEVO', resultType: 'functional' }))?.action).toBe(
      'Corregir el dato que indica el motivo y reprocesar el día',
    );
    expect(issueOf(integration({ resultCode: 'NUEVO' }))?.title).toBe('Requiere atención de soporte');
  });

  it('una advertencia u omitida no pide acción; un FAILED sin código sí', () => {
    expect(issueOf(integration({ resultCode: 'X', resultType: 'warning' }))).toBeNull();
    expect(issueOf(integration({ resultType: 'skipped' }))).toBeNull();
    expect(issueOf(integration({ status: { code: 'FAILED', description: 'Con error' } }))?.title).toBe('Requiere atención de soporte');
  });

  it('una venta reenviada no muestra el error anterior, aunque conserve su código', () => {
    const sent = { code: 'SENT', description: 'Enviada a NetSuite' };
    expect(issueOf(integration({ status: sent, resultCode: 'STORE_NOT_MAPPED', resultType: 'functional' }))).toBeNull();
  });

  it('lo recuperable pasa a soporte con más de un día de negocio', () => {
    const retry = integration({ resultCode: 'USAGE_LIMIT_REACHED', resultType: 'recoverable' });
    expect(issueOf(retry, '2026-12-22')?.title).toBe('Se reintentará solo');
    expect(issueOf(retry, '2026-12-21')?.title).toBe('Se reintentará solo');
    expect(issueOf(retry, null)?.title).toBe('Se reintentará solo');
    expect(issueOf(retry, '2026-12-20')).toMatchObject({
      severity: 'error',
      title: 'Requiere atención de soporte',
      action: 'Lleva más de un día de negocio sin resolverse; avisar a soporte',
    });
  });
});

describe('effectiveIntegrationStatus', () => {
  const failed = integrationIssue({
    status: { code: 'PENDING', description: 'Pendiente' },
    netsuiteTransaction: null,
    postedAt: null,
    resultCode: 'ITEM_NOT_FOUND',
    resultType: 'functional',
    message: null,
  }, '2026-12-21');

  it('un error que pide acción pasa "Pendiente" a "Con error"', () => {
    expect(effectiveIntegrationStatus({ code: 'PENDING', description: 'Pendiente' }, failed)).toEqual({ code: 'FAILED', description: 'Con error' });
  });

  it('sin error, o ya FAILED, deja el estado del back', () => {
    const pending = { code: 'PENDING', description: 'Pendiente' };
    expect(effectiveIntegrationStatus(pending, null)).toBe(pending);
    const back = { code: 'FAILED', description: 'Fallida' };
    expect(effectiveIntegrationStatus(back, failed)).toBe(back);
  });
});
