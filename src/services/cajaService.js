// cajaService.js - Gestión de Cajas de la Empresa, Inicio de Caja,
// Gastos Personales/Tarjetas/Servicios, Movimientos Consolidados y Apalancamiento.
import {
  STORAGE_KEY_CAJAS,
  STORAGE_KEY_MOVIMIENTOS_CAJA,
  STORAGE_KEY_CONCILIACIONES,
  STORAGE_KEY_CATEGORIAS_CAJA
} from '../config/storage';
import { construirAgendaPagos, hoyISO, mesDeISO, nuevoId } from './calendarioService';
import { sumarDiasISO, shiftMes } from './ttoService';
import { aplicacionesDesdePagos, recalcularCuotas } from './planCobroService';
import { ventaTotalCotizacion } from './cobroService';

export const TIPOS_CAJA = [
  { id: 'efectivo', label: 'Caja Efectivo' },
  { id: 'banco', label: 'Banco / Cuenta' },
  { id: 'billetera', label: 'Billetera Virtual / MP' },
  { id: 'tarjeta', label: 'Tarjeta Corporativa' }
];

export const CATEGORIAS_GASTO_CAJA = [
  { id: 'alquiler', label: 'Alquiler', tipoDefault: 'egreso', color: '#0ea5e9' },
  { id: 'sueldos', label: 'Sueldos / Honorarios', tipoDefault: 'egreso', color: '#f59e0b' },
  { id: 'servicios', label: 'Servicios (Luz, Internet, Agua)', tipoDefault: 'egreso', color: '#0284c7' },
  { id: 'impuestos', label: 'Impuestos / Tasas', tipoDefault: 'egreso', color: '#ef4444' },
  { id: 'comisiones', label: 'Comisiones Bancarias', tipoDefault: 'egreso', color: '#a855f7' },
  { id: 'administrativos', label: 'Gastos Administrativos', tipoDefault: 'egreso', color: '#6366f1' },
  { id: 'marketing', label: 'Marketing / Publicidad', tipoDefault: 'egreso', color: '#06b6d4' },
  { id: 'viaticos', label: 'Viáticos', tipoDefault: 'egreso', color: '#14b8a6' },
  { id: 'tarjeta', label: 'Tarjeta de Crédito', tipoDefault: 'egreso', color: '#8b5cf6' },
  { id: 'personales', label: 'Gastos Personales', tipoDefault: 'egreso', color: '#ec4899' },
  { id: 'apalancamiento', label: 'Apalancamiento / Adelanto cliente', tipoDefault: 'egreso', color: '#f59e0b' },
  { id: 'aporte', label: 'Ingresos Extraordinarios / Aportes', tipoDefault: 'ingreso', color: '#10b981' },
  { id: 'recupero', label: 'Recuperación de Gastos', tipoDefault: 'ingreso', color: '#22c55e' },
  { id: 'otros', label: 'Otros Gastos Operativos', tipoDefault: 'egreso', color: '#64748b' }
];

export function cargarCategoriasCaja() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY_CATEGORIAS_CAJA);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const tieneApal = parsed.some((c) => c?.id === 'apalancamiento');
          return tieneApal
            ? parsed
            : [...parsed, { id: 'apalancamiento', label: 'Apalancamiento / Adelanto cliente', tipoDefault: 'egreso', color: '#f59e0b' }];
        }
      }
    }
  } catch (e) {
    console.error('Error loading categorias caja', e);
  }
  return CATEGORIAS_GASTO_CAJA;
}

export function guardarCategoriasCaja(lista = []) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_CATEGORIAS_CAJA, JSON.stringify(lista));
    }
  } catch (e) {
    console.error('Error saving categorias caja', e);
  }
}

export function cargarConciliaciones() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY_CONCILIACIONES);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    }
  } catch (e) {
    console.error('Error loading conciliaciones', e);
  }
  return [];
}

export function guardarConciliaciones(lista = []) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_CONCILIACIONES, JSON.stringify(lista));
    }
  } catch (e) {
    console.error('Error saving conciliaciones', e);
  }
}

export function crearCajasDefault(hoy = hoyISO()) {
  return [
    {
      id: 'CAJA-USD-EFECTIVO',
      nombre: 'Caja Principal USD',
      tipo: 'efectivo',
      moneda: 'USD',
      saldoInicial: 0,
      fechaInicio: hoy,
      notas: 'Caja única operativa de la agencia en USD',
      activa: true
    }
  ];
}

export function normalizarCaja(c) {
  if (!c || typeof c !== 'object') return null;
  return {
    id: c.id || nuevoId('CAJA'),
    nombre: (c.nombre || 'Caja sin nombre').trim(),
    tipo: c.tipo || 'efectivo',
    moneda: (c.moneda || 'USD').toUpperCase(),
    saldoInicial: Number(c.saldoInicial) || 0,
    fechaInicio: c.fechaInicio || hoyISO(),
    notas: c.notas || '',
    activa: c.activa !== false
  };
}

export function cargarCajas() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY_CAJAS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map(normalizarCaja).filter(Boolean);
        }
      }
    }
  } catch (e) {
    console.error('Error loading cajas', e);
  }
  return [];
}

export function guardarCajas(cajas = []) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_CAJAS, JSON.stringify(cajas));
    }
  } catch (e) {
    console.error('Error saving cajas', e);
  }
}

export function normalizarMovimientoCaja(m) {
  if (!m || typeof m !== 'object') return null;
  return {
    id: m.id || nuevoId('MOV'),
    fecha: m.fecha || hoyISO(),
    cajaId: m.cajaId || 'CAJA-USD-EFECTIVO',
    tipo: m.tipo === 'ingreso' ? 'ingreso' : 'egreso',
    subtipo: m.subtipo || 'manual', // manual | transferencia_salida | transferencia_entrada | ajuste_apertura | ajuste_conciliacion | reversion
    transferenciaId: m.transferenciaId || '',
    reversaDeId: m.reversaDeId || '',
    revertido: Boolean(m.revertido),
    categoria: m.categoria || 'otros',
    concepto: (m.concepto || '').trim(),
    monto: Math.max(0, Number(m.monto) || 0),
    moneda: (m.moneda || 'USD').toUpperCase(),
    medioPago: m.medioPago || 'Efectivo',
    comprobante: m.comprobante || '',
    cotizacionId: m.cotizacionId || '',
    cliente: m.cliente || '',
    esApalancamiento: Boolean(m.esApalancamiento),
    notas: m.notas || '',
    usuario: m.usuario || 'Operador',
    created: m.created || new Date().toISOString()
  };
}

export function crearTransferenciaEntreCajas({
  cajaOrigen,
  cajaDestino,
  monto,
  fecha = hoyISO(),
  observacion = '',
  tipoCambio = 1,
  usuario = 'Operador'
}) {
  const imp = Math.max(0, Number(monto) || 0);
  if (!cajaOrigen || !cajaDestino || cajaOrigen.id === cajaDestino.id || imp <= 0) return [];
  const trId = nuevoId('TRF');
  const mismaMoneda = (cajaOrigen.moneda || 'USD') === (cajaDestino.moneda || 'USD');
  const tc = mismaMoneda ? 1 : Math.max(0.0001, Number(tipoCambio) || 1);
  const montoDestino = Math.round(imp * tc * 100) / 100;
  const descObs = observacion ? ` · ${observacion}` : '';

  const salida = normalizarMovimientoCaja({
    id: `${trId}-OUT`,
    fecha,
    cajaId: cajaOrigen.id,
    tipo: 'egreso',
    subtipo: 'transferencia_salida',
    transferenciaId: trId,
    categoria: 'transferencia',
    concepto: `Transferencia hacia ${cajaDestino.nombre}${descObs}`,
    monto: imp,
    moneda: cajaOrigen.moneda,
    medioPago: 'Transferencia interna',
    comprobante: trId,
    notas: mismaMoneda ? '' : `Tipo de cambio aplicado: ${tc}`,
    usuario
  });

  const entrada = normalizarMovimientoCaja({
    id: `${trId}-IN`,
    fecha,
    cajaId: cajaDestino.id,
    tipo: 'ingreso',
    subtipo: 'transferencia_entrada',
    transferenciaId: trId,
    categoria: 'transferencia',
    concepto: `Transferencia desde ${cajaOrigen.nombre}${descObs}`,
    monto: montoDestino,
    moneda: cajaDestino.moneda,
    medioPago: 'Transferencia interna',
    comprobante: trId,
    notas: mismaMoneda ? '' : `Tipo de cambio aplicado: ${tc}`,
    usuario
  });

  return [salida, entrada];
}

export function crearReversionMovimiento({ movimiento, motivo = '', usuario = 'Operador' }) {
  if (!movimiento) return null;
  return normalizarMovimientoCaja({
    id: nuevoId('REV'),
    fecha: hoyISO(),
    cajaId: movimiento.cajaId,
    tipo: movimiento.tipo === 'ingreso' ? 'egreso' : 'ingreso',
    subtipo: 'reversion',
    reversaDeId: movimiento.origenId || movimiento.id,
    categoria: movimiento.categoria || 'otros',
    concepto: `Reversión de: ${movimiento.concepto}${motivo ? ` (${motivo})` : ''}`,
    monto: Number(movimiento.monto) || 0,
    moneda: movimiento.moneda || 'USD',
    medioPago: movimiento.medioPago || 'Ajuste',
    comprobante: movimiento.comprobante || movimiento.id,
    notas: motivo || 'Reversión auditada de movimiento confirmado',
    usuario
  });
}

export function cargarMovimientosCaja() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY_MOVIMIENTOS_CAJA);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map(normalizarMovimientoCaja).filter(Boolean);
        }
      }
    }
  } catch (e) {
    console.error('Error loading movimientos caja', e);
  }
  return [];
}

export function guardarMovimientosCaja(lista = []) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_MOVIMIENTOS_CAJA, JSON.stringify(lista));
    }
  } catch (e) {
    console.error('Error saving movimientos caja', e);
  }
}

/** Asigna un cobro o pago TTOO a la caja más acorde según moneda y medio. */
function resolverCajaId(cajas = [], moneda = 'USD', medio = '') {
  const m = (moneda || 'USD').toUpperCase();
  const med = (medio || '').toLowerCase();
  const candidatas = (cajas || []).filter((c) => c.activa !== false && c.moneda === m);
  if (candidatas.length === 0) return (cajas[0] && cajas[0].id) || 'CAJA-USD-EFECTIVO';

  if (med.includes('efectivo')) {
    const ef = candidatas.find((c) => c.tipo === 'efectivo');
    if (ef) return ef.id;
  }
  if (med.includes('transfer') || med.includes('dep') || med.includes('cheque')) {
    const bco = candidatas.find((c) => c.tipo === 'banco');
    if (bco) return bco.id;
  }
  if (med.includes('tarjeta')) {
    const tar = candidatas.find((c) => c.tipo === 'tarjeta' || c.tipo === 'banco');
    if (tar) return tar.id;
  }
  if (med.includes('mercado')) {
    const mp = candidatas.find((c) => c.tipo === 'billetera');
    if (mp) return mp.id;
  }
  return candidatas[0].id;
}

/**
 * Construye el libro diario consolidado de caja uniendo:
 * - Cobros de clientes (`pagosClientes`) -> Ingresos (+)
 * - Pagos a proveedores TTOO (`pagosTTOO`) -> Egresos (-)
 * - Gastos e ingresos manuales de caja (`movimientosCaja`) -> Egresos (-) / Ingresos (+)
 */
export function construirMovimientosConsolidados({
  cajas = [],
  pagosClientes = [],
  pagosTTOO = [],
  movimientosCaja = [],
  categorias = CATEGORIAS_GASTO_CAJA
}) {
  const mapaCajas = new Map((cajas || []).map((c) => [c.id, c]));
  const items = [];

  (pagosClientes || []).forEach((p) => {
    const monto = Number(p?.monto) || 0;
    if (monto <= 0) return;
    const moneda = (p.moneda || 'USD').toUpperCase();
    const cajaId = p.cajaId || resolverCajaId(cajas, moneda, p.medio);
    items.push({
      id: `COB-${p.id}`,
      origenId: p.id,
      origen: 'cobro_cliente',
      origenLabel: 'Cobro Cliente',
      subtipo: 'cobro',
      fecha: p.fecha || hoyISO(),
      cajaId,
      cajaNombre: mapaCajas.get(cajaId)?.nombre || cajaId,
      tipo: 'ingreso',
      categoria: 'cobros',
      categoriaLabel: 'Cobro de Viaje',
      concepto: `${p.cliente || 'Cliente'}${p.codigoTicket ? ` (${p.codigoTicket})` : ''}${p.nota ? ` · ${p.nota}` : ''}`,
      cliente: p.cliente || '',
      proveedor: '',
      cotizacionId: p.cotizacionId || p.ventaId || '',
      codigoTicket: p.codigoTicket || '',
      monto,
      moneda,
      medioPago: p.medio || 'Transferencia',
      comprobante: p.comprobante || p.numeroOperacion || p.referencia || '',
      usuario: p.usuario || 'Operador'
    });
  });

  (pagosTTOO || []).forEach((p) => {
    const monto = Number(p?.monto) || 0;
    if (monto <= 0) return;
    const moneda = (p.moneda || 'USD').toUpperCase();
    const cajaId = p.cajaId || resolverCajaId(cajas, moneda, p.medio || p.medioPago);
    items.push({
      id: `TTOO-${p.id}`,
      origenId: p.id,
      origen: 'pago_ttoo',
      origenLabel: 'Pago TTOO',
      subtipo: 'pago_ttoo',
      fecha: p.fecha || hoyISO(),
      cajaId,
      cajaNombre: mapaCajas.get(cajaId)?.nombre || cajaId,
      tipo: 'egreso',
      categoria: 'ttoo',
      categoriaLabel: 'Pago a Proveedor',
      concepto: `${p.proveedor || 'TTOO'}${p.cliente ? ` · ${p.cliente}` : ''}${p.nota ? ` · ${p.nota}` : ''}`,
      cliente: p.cliente || '',
      proveedor: p.proveedor || '',
      cotizacionId: p.cotizacionId || '',
      monto,
      moneda,
      medioPago: p.medio || p.medioPago || 'Transferencia',
      comprobante: p.comprobante || p.referencia || '',
      usuario: p.usuario || 'Operador'
    });
  });

  const catMap = new Map((categorias || CATEGORIAS_GASTO_CAJA).map((c) => [c.id, c.label]));
  (movimientosCaja || []).forEach((m) => {
    const monto = Number(m?.monto) || 0;
    if (monto <= 0) return;
    const moneda = (m.moneda || mapaCajas.get(m.cajaId)?.moneda || 'USD').toUpperCase();
    const esTransf = m.subtipo === 'transferencia_salida' || m.subtipo === 'transferencia_entrada';
    const esAjuste = m.subtipo === 'ajuste_apertura' || m.subtipo === 'ajuste_conciliacion';
    const esRev = m.subtipo === 'reversion';
    const origenLabel = esTransf
      ? 'Transferencia'
      : esRev
        ? 'Reversión'
        : esAjuste
          ? 'Ajuste Caja'
          : m.tipo === 'ingreso'
            ? 'Ingreso Caja'
            : 'Gasto Caja';

    items.push({
      id: `CAJ-${m.id}`,
      origenId: m.id,
      origen: esTransf ? 'transferencia' : esRev ? 'reversion' : esAjuste ? 'ajuste' : 'caja_manual',
      origenLabel,
      subtipo: m.subtipo || 'manual',
      transferenciaId: m.transferenciaId || '',
      reversaDeId: m.reversaDeId || '',
      revertido: Boolean(m.revertido),
      fecha: m.fecha || hoyISO(),
      cajaId: m.cajaId,
      cajaNombre: mapaCajas.get(m.cajaId)?.nombre || m.cajaId,
      tipo: m.tipo === 'ingreso' ? 'ingreso' : 'egreso',
      categoria: m.categoria || 'otros',
      categoriaLabel: esTransf ? 'Transferencia entre cajas' : (catMap.get(m.categoria) || m.categoria || 'Gasto'),
      concepto: m.concepto || 'Movimiento de caja',
      cliente: m.cliente || '',
      proveedor: '',
      cotizacionId: m.cotizacionId || '',
      esApalancamiento: Boolean(m.esApalancamiento),
      monto,
      moneda,
      medioPago: m.medioPago || 'Efectivo',
      comprobante: m.comprobante || '',
      notas: m.notas || '',
      usuario: m.usuario || 'Operador'
    });
  });

  return items.sort((a, b) => {
    const cmp = (b.fecha || '').localeCompare(a.fecha || '');
    if (cmp !== 0) return cmp;
    return (b.id || '').localeCompare(a.id || '');
  });
}

export function rangoFechasFiltro(periodo = 'mes_actual', customDesde = '', customHasta = '', hoy = hoyISO()) {
  const mesAct = mesDeISO(hoy);
  switch (periodo) {
    case 'hoy':
      return { desde: hoy, hasta: hoy };
    case 'ultimos_7':
      return { desde: sumarDiasISO(hoy, -6), hasta: hoy };
    case 'mes_anterior': {
      const mAnt = shiftMes(mesAct, -1);
      const [a, m] = mAnt.split('-').map(Number);
      const ult = new Date(a, m, 0).getDate();
      return { desde: `${mAnt}-01`, hasta: `${mAnt}-${String(ult).padStart(2, '0')}` };
    }
    case 'anio_actual':
      return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: `${hoy.slice(0, 4)}-12-31` };
    case 'personalizado':
      return { desde: customDesde || '', hasta: customHasta || '' };
    case 'mes_actual':
    default: {
      const [a, m] = mesAct.split('-').map(Number);
      const ult = new Date(a, m, 0).getDate();
      return { desde: `${mesAct}-01`, hasta: `${mesAct}-${String(ult).padStart(2, '0')}` };
    }
  }
}

export function calcularDashboardTesoreria({
  cajas = [],
  movimientos = [],
  cotizaciones = [],
  pagosClientes = [],
  configMensual = [],
  pagosTTOO = [],
  pagosTTOOManuales = [],
  moneda = 'USD',
  cajaId = 'todas',
  desde = '',
  hasta = ''
}) {
  const mon = (moneda || 'USD').toUpperCase();
  const cajasFiltradas = (cajas || []).filter(
    (c) => (c.moneda || 'USD').toUpperCase() === mon && (cajaId === 'todas' || c.id === cajaId)
  );
  const cajaIdsSet = new Set(cajasFiltradas.map((c) => c.id));
  const saldoInicialBase = cajasFiltradas.reduce((s, c) => s + (Number(c.saldoInicial) || 0), 0);

  const movsMoneda = (movimientos || []).filter(
    (m) => (m.moneda || 'USD').toUpperCase() === mon && cajaIdsSet.has(m.cajaId)
  );
  const movsPeriodo = movsMoneda.filter((m) => {
    if (desde && m.fecha < desde) return false;
    if (hasta && m.fecha > hasta) return false;
    return true;
  });

  // Excluir transferencias internas cuando se ve el consolidado ("todas las cajas")
  const esConsolidado = cajaId === 'todas';
  let cobradoClientes = 0;
  let pagadoProveedores = 0;
  let otrosIngresos = 0;
  let otrosGastos = 0;
  const gastosPorCatMap = new Map();
  const ingresosPorOrigenMap = new Map();

  movsPeriodo.forEach((m) => {
    const esTransf = m.origen === 'transferencia';
    if (esConsolidado && esTransf) return;

    if (m.tipo === 'ingreso') {
      if (m.origen === 'cobro_cliente') {
        cobradoClientes += m.monto;
        ingresosPorOrigenMap.set('Cobros de Clientes', (ingresosPorOrigenMap.get('Cobros de Clientes') || 0) + m.monto);
      } else {
        otrosIngresos += m.monto;
        const lbl = m.categoriaLabel || 'Otros Ingresos';
        ingresosPorOrigenMap.set(lbl, (ingresosPorOrigenMap.get(lbl) || 0) + m.monto);
      }
    } else if (m.origen === 'pago_ttoo') {
      pagadoProveedores += m.monto;
    } else {
      otrosGastos += m.monto;
      const lbl = m.categoriaLabel || 'Otros Gastos';
      gastosPorCatMap.set(lbl, (gastosPorCatMap.get(lbl) || 0) + m.monto);
    }
  });

  // Evolución cronológica del saldo real
  const movsOrdenAsc = [...movsMoneda].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  const porFechaMap = new Map();
  movsOrdenAsc.forEach((m) => {
    if (esConsolidado && m.origen === 'transferencia') return;
    if (!porFechaMap.has(m.fecha)) porFechaMap.set(m.fecha, { fecha: m.fecha, ingresos: 0, egresos: 0 });
    const f = porFechaMap.get(m.fecha);
    if (m.tipo === 'ingreso') f.ingresos += m.monto;
    else f.egresos += m.monto;
  });

  let running = saldoInicialBase;
  const evolucionSaldo = [];
  Array.from(porFechaMap.values())
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .forEach((f) => {
      running = Math.round((running + f.ingresos - f.egresos) * 100) / 100;
      if ((!desde || f.fecha >= desde) && (!hasta || f.fecha <= hasta)) {
        evolucionSaldo.push({ fecha: f.fecha, ingresos: f.ingresos, egresos: f.egresos, saldo: running });
      }
    });

  // Dinero por cobrar (compromisos pendientes de clientes en esta moneda)
  const porCobrarTotal = (cotizaciones || [])
    .filter((q) => q && (q.moneda || 'USD').toUpperCase() === mon && q.estado !== 'Anulada')
    .reduce((acc, q) => {
      const venta = ventaTotalCotizacion(q);
      const cobrado = (pagosClientes || [])
        .filter((p) => (p.ventaId || p.cotizacionId) === q.id)
        .reduce((s, p) => s + (Number(p.equivalente) > 0 ? Number(p.equivalente) : Number(p.monto) || 0), 0);
      return acc + Math.max(0, venta - cobrado);
    }, 0);

  // Dinero por pagar (obligaciones pendientes con proveedores en esta moneda)
  let porPagarTotal = 0;
  try {
    const agenda = construirAgendaPagos({ cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO }) || [];
    porPagarTotal = agenda
      .filter((o) => (o.moneda || 'USD').toUpperCase() === mon)
      .reduce((acc, o) => acc + Math.max(0, Number(o.saldo) || 0), 0);
  } catch {
    porPagarTotal = 0;
  }

  return {
    moneda: mon,
    cobradoClientes,
    pagadoProveedores,
    otrosIngresos,
    otrosGastos,
    totalIngresosPeriodo: cobradoClientes + otrosIngresos,
    totalEgresosPeriodo: pagadoProveedores + otrosGastos,
    porCobrarTotal,
    porPagarTotal,
    evolucionSaldo,
    gastosPorCategoria: Array.from(gastosPorCatMap.entries()).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
    ingresosPorOrigen: Array.from(ingresosPorOrigenMap.entries()).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value)
  };
}

/** Calcula saldos actuales por cada caja configurada y resumen por moneda. */
export function calcularSaldosCajas({ cajas = [], movimientos = [] }) {
  const porCaja = (cajas || []).map((caja) => {
    const movsCaja = (movimientos || []).filter((m) => m.cajaId === caja.id);
    let ingresosCobros = 0;
    let ingresosOtros = 0;
    let egresosTTOO = 0;
    let egresosGastos = 0;

    movsCaja.forEach((m) => {
      if (m.tipo === 'ingreso') {
        if (m.origen === 'cobro_cliente') ingresosCobros += m.monto;
        else ingresosOtros += m.monto;
      } else {
        if (m.origen === 'pago_ttoo') egresosTTOO += m.monto;
        else egresosGastos += m.monto;
      }
    });

    const saldoInicial = Number(caja.saldoInicial) || 0;
    const totalIngresos = ingresosCobros + ingresosOtros;
    const totalEgresos = egresosTTOO + egresosGastos;
    const saldoActual = saldoInicial + totalIngresos - totalEgresos;

    return {
      ...caja,
      ingresosCobros,
      ingresosOtros,
      egresosTTOO,
      egresosGastos,
      totalIngresos,
      totalEgresos,
      saldoActual,
      cantidadMovimientos: movsCaja.length
    };
  });

  const monedasMap = new Map();
  porCaja.forEach((c) => {
    if (!monedasMap.has(c.moneda)) {
      monedasMap.set(c.moneda, {
        moneda: c.moneda,
        saldoInicial: 0,
        ingresosCobros: 0,
        ingresosOtros: 0,
        egresosTTOO: 0,
        egresosGastos: 0,
        saldoActual: 0
      });
    }
    const acc = monedasMap.get(c.moneda);
    acc.saldoInicial += Number(c.saldoInicial) || 0;
    acc.ingresosCobros += c.ingresosCobros;
    acc.ingresosOtros += c.ingresosOtros;
    acc.egresosTTOO += c.egresosTTOO;
    acc.egresosGastos += c.egresosGastos;
    acc.saldoActual += c.saldoActual;
  });

  return {
    porCaja,
    porMoneda: Array.from(monedasMap.values())
  };
}

/**
 * Análisis de Apalancamiento:
 * Cruza el saldo actual en caja, las cuotas pendientes de Planes de Cobro de clientes,
 * los saldos de ventas sin plan y las obligaciones pendientes con proveedores TTOO.
 */
export function calcularApalancamiento({
  saldosPorMoneda = [],
  cotizaciones = [],
  pagosClientes = [],
  planesCobro = [],
  configMensual = [],
  pagosTTOO = [],
  pagosTTOOManuales = [],
  hoy = hoyISO()
}) {
  let agendaTTOO = [];
  try {
    agendaTTOO = construirAgendaPagos({
      cotizaciones,
      configMensual,
      pagosTTOOManuales,
      pagosTTOO
    }) || [];
  } catch {
    agendaTTOO = [];
  }

  const cuotasPendientes = [];
  const planesPorVenta = new Map((planesCobro || []).map((pl) => [pl.ventaId, pl]));

  (cotizaciones || []).forEach((q) => {
    if (!q || q.estado === 'Anulada' || q.estado === 'Vencida') return;
    const totalVenta = ventaTotalCotizacion(q);
    if (totalVenta <= 0) return;
    const moneda = (q.moneda || 'USD').toUpperCase();
    const plan = planesPorVenta.get(q.id);

    if (plan && Array.isArray(plan.cuotas) && plan.cuotas.length > 0) {
      const apps = aplicacionesDesdePagos(pagosClientes, q.id);
      const calc = recalcularCuotas(plan.cuotas, apps);
      calc
        .filter((c) => c.estado !== 'dividida' && c.estado !== 'cancelada' && (Number(c.saldoPendiente) || 0) > 0.005)
        .forEach((c) => {
          cuotasPendientes.push({
            id: `CUO-${q.id}-${c.id}`,
            fecha: c.fechaPactada || c.fechaVencimiento || q.fechaViajeInicio || hoy,
            tipo: 'ingreso_cuota',
            moneda,
            monto: Number(c.saldoPendiente) || 0,
            cliente: q.cliente || plan.clienteNombre || 'Cliente',
            cotizacionId: q.id,
            destino: q.destino || '',
            detalle: c.concepto || `Cuota ${c.numero}`,
            estado: c.estado
          });
        });
    } else {
      const cobrado = (pagosClientes || [])
        .filter((p) => (p.ventaId || p.cotizacionId) === q.id)
        .reduce((s, p) => s + (Number(p.monto) || 0), 0);
      const saldo = Math.max(0, totalVenta - cobrado);
      if (saldo > 0.005) {
        cuotasPendientes.push({
          id: `SINPLAN-${q.id}`,
          fecha: q.fechaCobro || q.fechaViajeInicio || hoy,
          tipo: 'ingreso_cuota',
          moneda,
          monto: saldo,
          cliente: q.cliente || 'Cliente',
          cotizacionId: q.id,
          destino: q.destino || '',
          detalle: 'Saldo sin plan de cuotas',
          estado: 'sin_plan'
        });
      }
    }
  });

  const obligacionesPendientes = agendaTTOO
    .filter((o) => (Number(o.saldo) || 0) > 0.005)
    .map((o) => ({
      id: `TTOO-${o.clave || o.id}`,
      fecha: o.fechaVencimiento || hoy,
      tipo: 'egreso_ttoo',
      moneda: (o.moneda || 'USD').toUpperCase(),
      monto: Number(o.saldo) || 0,
      proveedor: o.proveedor || 'TTOO',
      cliente: o.cliente || '',
      cotizacionId: o.cotizacionId || '',
      destino: o.destino || '',
      detalle: o.concepto || 'Pago proveedor'
    }));

  // Proyección por moneda
  const monedas = Array.from(
    new Set([
      ...saldosPorMoneda.map((s) => s.moneda),
      ...cuotasPendientes.map((c) => c.moneda),
      ...obligacionesPendientes.map((o) => o.moneda)
    ])
  );
  if (monedas.length === 0) monedas.push('USD');

  const proyeccionPorMoneda = {};
  const resumenPorMoneda = monedas.map((mon) => {
    const cajaInicial = saldosPorMoneda.find((s) => s.moneda === mon)?.saldoActual || 0;
    const ingresos = cuotasPendientes.filter((c) => c.moneda === mon);
    const egresos = obligacionesPendientes.filter((o) => o.moneda === mon);
    const totalPorCobrar = ingresos.reduce((s, c) => s + c.monto, 0);
    const totalPorPagar = egresos.reduce((s, o) => s + o.monto, 0);

    const eventos = [...ingresos, ...egresos].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
    let acumulado = cajaInicial;
    let minimoSaldo = cajaInicial;
    let fechaMinimo = hoy;

    const timeline = eventos.map((ev) => {
      acumulado = ev.tipo === 'ingreso_cuota' ? acumulado + ev.monto : acumulado - ev.monto;
      if (acumulado < minimoSaldo) {
        minimoSaldo = acumulado;
        fechaMinimo = ev.fecha;
      }
      return {
        ...ev,
        saldoProyectado: acumulado
      };
    });

    const necesidadApalancamiento = minimoSaldo < 0 ? Math.abs(minimoSaldo) : 0;
    proyeccionPorMoneda[mon] = timeline;

    return {
      moneda: mon,
      cajaActual: cajaInicial,
      totalPorCobrar,
      totalPorPagar,
      saldoFinalProyectado: acumulado,
      minimoSaldo,
      fechaMinimo,
      necesidadApalancamiento,
      estado: necesidadApalancamiento > 0.01 ? 'requiere_apalancamiento' : 'cubierto'
    };
  });

  // Análisis por viaje / plan de cobro
  const analisisPorViaje = (cotizaciones || [])
    .filter((q) => q && ventaTotalCotizacion(q) > 0)
    .map((q) => {
      const totalVenta = ventaTotalCotizacion(q);
      const cobradoCliente = (pagosClientes || [])
        .filter((p) => (p.ventaId || p.cotizacionId) === q.id)
        .reduce((s, p) => s + (Number(p.monto) || 0), 0);
      const saldoCliente = Math.max(0, totalVenta - cobradoCliente);

      const obligaciones = agendaTTOO.filter((o) => o.cotizacionId === q.id);
      const costoTotalTTOO = obligaciones.reduce((s, o) => s + (Number(o.montoTotal) || 0), 0);
      const pagadoTTOO = obligaciones.reduce((s, o) => s + (Number(o.pagado) || 0), 0);
      const saldoTTOO = Math.max(0, costoTotalTTOO - pagadoTTOO);

      // Diferencia real de caja en este viaje: lo que la agencia ya desembolsó a TTOO menos lo que cobró del cliente
      const apalancamientoActual = Math.max(0, pagadoTTOO - cobradoCliente);
      const coberturaClientePct = costoTotalTTOO > 0 ? Math.min(100, Math.round((cobradoCliente / costoTotalTTOO) * 100)) : 100;
      const tienePlan = planesPorVenta.has(q.id);

      const cuotasViaje = cuotasPendientes
        .filter((c) => c.cotizacionId === q.id)
        .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));

      let acumuladoRec = 0;
      let fechaRecupero = '';
      let cuotaRecupero = '';
      if (apalancamientoActual > 0.01) {
        for (const c of cuotasViaje) {
          acumuladoRec += c.monto;
          if (acumuladoRec + 0.01 >= apalancamientoActual) {
            fechaRecupero = c.fecha;
            cuotaRecupero = c.detalle;
            break;
          }
        }
      }

      let estado = 'Autofinanciado';
      if (saldoCliente <= 0.01 && saldoTTOO <= 0.01) estado = 'Liquidado';
      else if (apalancamientoActual > 0.01) estado = 'Apalancado por Agencia';
      else if (!tienePlan && saldoCliente > 0.01) estado = 'Sin Plan de Cobro';

      return {
        cotizacionId: q.id,
        cliente: q.cliente || 'Sin cliente',
        destino: q.destino || '',
        moneda: (q.moneda || 'USD').toUpperCase(),
        fechaViaje: q.fechaViajeInicio || '',
        totalVenta,
        cobradoCliente,
        saldoCliente,
        costoTotalTTOO,
        pagadoTTOO,
        saldoTTOO,
        apalancamientoActual,
        fechaRecupero,
        cuotaRecupero,
        proximaCuota: cuotasViaje[0] || null,
        coberturaClientePct,
        tienePlan,
        estado
      };
    });

  const resumenConInmovilizado = resumenPorMoneda.map((r) => ({
    ...r,
    capitalInmovilizadoHoy: analisisPorViaje
      .filter((v) => v.moneda === r.moneda)
      .reduce((s, v) => s + v.apalancamientoActual, 0)
  }));

  return {
    resumenPorMoneda: resumenConInmovilizado,
    proyeccionPorMoneda,
    analisisPorViaje
  };
}

/**
 * Seguimiento analítico de Capital Adelantado (pagos reales a proveedores
 * marcados como `esAdelantoAgencia: true`) y su recuperación mediante cobros
 * a clientes que incluyan `recuperacionesAdelanto: [{ pagoTTOOId, monto }]`.
 * No genera movimientos duplicados de caja.
 */
export function calcularAdelantosYRecuperaciones({
  cotizacionId = '',
  pagosTTOO = [],
  pagosClientes = [],
  cajas = []
}) {
  const mapaCajas = new Map((cajas || []).map((c) => [c.id, c.nombre]));

  const adelantosRaw = (pagosTTOO || []).filter((p) => {
    if (!p || !p.esAdelantoAgencia) return false;
    if (cotizacionId && p.cotizacionId !== cotizacionId) return false;
    return (Number(p.monto) || 0) > 0;
  });

  // Mapear recuperaciones explícitas registradas en cobros a clientes
  const recPorAdelanto = new Map();
  (pagosClientes || []).forEach((pc) => {
    if (!pc || !Array.isArray(pc.recuperacionesAdelanto)) return;
    pc.recuperacionesAdelanto.forEach((rec) => {
      if (!rec?.pagoTTOOId || !(Number(rec.monto) > 0)) return;
      if (!recPorAdelanto.has(rec.pagoTTOOId)) recPorAdelanto.set(rec.pagoTTOOId, []);
      recPorAdelanto.get(rec.pagoTTOOId).push({
        cobroId: pc.id,
        fecha: pc.fecha || '',
        cliente: pc.cliente || '',
        cotizacionId: pc.cotizacionId || pc.ventaId || '',
        monto: Number(rec.monto) || 0,
        moneda: pc.moneda || 'USD',
        cajaNombre: mapaCajas.get(pc.cajaId) || pc.cajaId || 'Caja'
      });
    });
  });

  const adelantos = adelantosRaw.map((p) => {
    const montoAdelantado = Number(p.monto) || 0;
    const cobrosRelacionados = recPorAdelanto.get(p.id) || [];
    const recuperado = Math.min(
      montoAdelantado,
      cobrosRelacionados.reduce((s, r) => s + r.monto, 0)
    );
    const pendiente = Math.max(0, Math.round((montoAdelantado - recuperado) * 100) / 100);
    return {
      id: p.id,
      fecha: p.fecha || '',
      cotizacionId: p.cotizacionId || '',
      cliente: p.cliente || '',
      proveedor: p.proveedor || '',
      servicio: p.concepto || '',
      moneda: (p.moneda || 'USD').toUpperCase(),
      cajaId: p.cajaId || '',
      cajaNombre: mapaCajas.get(p.cajaId) || p.cajaId || 'Caja asignada',
      montoAdelantado,
      recuperado,
      pendiente,
      estado: pendiente <= 0.005 ? 'Recuperado' : recuperado > 0 ? 'Recuperación parcial' : 'Pendiente de recuperar',
      cobrosRelacionados
    };
  });

  const totalAdelantado = adelantos.reduce((s, a) => s + a.montoAdelantado, 0);
  const totalRecuperado = adelantos.reduce((s, a) => s + a.recuperado, 0);
  const totalPendiente = Math.max(0, Math.round((totalAdelantado - totalRecuperado) * 100) / 100);

  return {
    adelantos,
    totalAdelantado,
    totalRecuperado,
    totalPendiente
  };
}
