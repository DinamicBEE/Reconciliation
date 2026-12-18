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

  it('sin integración, sin código o contabilizada no hay error', () => {
    expect(integrationIssue(null)).toBeNull();
    expect(integrationIssue(integration())).toBeNull();
    expect(integrationIssue(integration({ status: { code: 'POSTED', description: 'Contabilizada' }, resultCode: 'ITEM_NOT_FOUND' }))).toBeNull();
  });

  it('un código conocido trae el dato que falta y la acción del back', () => {
    expect(integrationIssue(integration({ resultCode: 'STORE_NOT_MAPPED', message: 'm' }))).toEqual({
      severity: 'error',
      title: 'Requiere acción del administrador',
      missingData: 'Homologación de la tienda (storeId) a una ubicación activa de NetSuite',
      action: 'Homologar la tienda en NetSuite y reprocesar el día',
      code: 'STORE_NOT_MAPPED',
      message: 'm',
    });
  });

  it('un código nuevo usa el tipo; sin tipo, soporte', () => {
    expect(integrationIssue(integration({ resultCode: 'NETSUITE_SAVE_ERROR', resultType: 'recoverable' }))?.severity).toBe('warning');
    expect(integrationIssue(integration({ resultCode: 'NUEVO', resultType: 'functional' }))?.action).toBe(
      'Corregir el dato que indica el motivo y reprocesar el día',
    );
    expect(integrationIssue(integration({ resultCode: 'NUEVO' }))?.title).toBe('Requiere atención de soporte');
  });

  it('una advertencia u omitida no pide acción; un FAILED sin código sí', () => {
    expect(integrationIssue(integration({ resultCode: 'X', resultType: 'warning' }))).toBeNull();
    expect(integrationIssue(integration({ resultType: 'skipped' }))).toBeNull();
    expect(integrationIssue(integration({ status: { code: 'FAILED', description: 'Con error' } }))?.title).toBe('Requiere atención de soporte');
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
  });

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
