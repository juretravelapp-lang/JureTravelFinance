// cuentaCorrienteService.js - Saldos y movimientos de cuenta corriente por cliente/proveedor
import { construirAgendaPagos } from './calendarioService';
import { hoyISO } from './calendarioService';

export function ccCliente({ cliente, cotizaciones, pagosClientes }) {
  const ventas = (cotizaciones || []).filter((q) => (q.cliente || '').trim() === (cliente || '').trim());
  const movimientos = ventas.map((q) => {
    const totalVenta = Number(q.precioVentaTotalManual || q.totalVenta || 0);
    const cobros = (pagosClientes || []).filter((p) => p.cliente === q.cliente || p.ventaId === q.id);
    const cobrado = cobros.reduce((s, p) => s + (Number(p.monto) || 0), 0);
    return {
      ventaId: q.id,
      destino: q.destino,
      fecha: q.fechaCotizacion,
      fechaCobro: q.fechaCobro,
      moneda: q.moneda || 'USD',
      totalVenta,
      cobrado,
      saldo: Math.max(0, totalVenta - cobrado),
      estado: q.estado,
      cobros
    };
  });
  const totales = movimientos.reduce(
    (acc, m) => {
      acc.totalVenta += m.totalVenta;
      acc.cobrado += m.cobrado;
      acc.saldo += m.saldo;
      return acc;
    },
    { totalVenta: 0, cobrado: 0, saldo: 0 }
  );
  const vencidas = movimientos.filter((m) => m.saldo > 0 && m.fechaCobro && m.fechaCobro < hoyISO()).length;
  return { cliente, movimientos, totales, vencidas };
}

export function ccProveedor({ proveedor, cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales }) {
  let agenda = [];
  try {
    agenda = construirAgendaPagos({ cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO }) || [];
  } catch (e) {
    agenda = [];
  }
  const obligaciones = agenda.filter((o) => (o.proveedor || '').toLowerCase() === (proveedor || '').toLowerCase());
  const movimientos = obligaciones.map((o) => ({
    id: o.id || o.clave,
    concepto: o.concepto || o.cliente || '',
    moneda: o.moneda || 'USD',
    importe: Number(o.montoTotal || 0),
    pagado: Number(o.pagado || 0),
    saldo: Number(o.saldo || 0),
    fechaVencimiento: o.fechaVencimiento,
    estado: o.estado,
    ventaId: o.cotizacionId
  }));
  const totales = movimientos.reduce(
    (acc, m) => {
      acc.importe += m.importe;
      acc.pagado += m.pagado;
      acc.saldo += m.saldo;
      return acc;
    },
    { importe: 0, pagado: 0, saldo: 0 }
  );
  const vencidas = movimientos.filter((m) => m.saldo > 0 && m.fechaVencimiento && m.fechaVencimiento < hoyISO()).length;
  return { proveedor, movimientos, totales, vencidas };
}