// cuentaCorrienteService.js - Saldos, movimientos y previsibilidad a futuro cercano
// de cuenta corriente para Clientes y Proveedores (TTOO).
import { construirAgendaPagos, hoyISO, diasHasta } from './calendarioService';
import { recalcularCuotas, aplicacionesDesdePagos } from './planCobroService';

function clasificarHorizonte(fechaISO, hoy = hoyISO()) {
  if (!fechaISO) return 'masDe30';
  const d = diasHasta(fechaISO, hoy);
  if (d === null) return 'masDe30';
  if (d < 0) return 'vencido';
  if (d <= 7) return 'proximos7';
  if (d <= 15) return 'proximos15';
  if (d <= 30) return 'proximos30';
  return 'masDe30';
}

function nuevoBucketHorizonte() {
  return {
    vencido: 0,
    proximos7: 0,
    proximos15: 0,
    proximos30: 0,
    masDe30: 0
  };
}

/* -------------------------------------------------------------------------- */
/* Cuenta Corriente de Clientes                                               */
/* -------------------------------------------------------------------------- */

export function ccCliente({
  cliente,
  clienteId = '',
  cotizaciones = [],
  pagosClientes = [],
  planesCobro = [],
  configMensual = [],
  pagosTTOO = [],
  pagosTTOOManuales = []
}) {
  const nombreBuscado = (cliente || '').trim().toLowerCase();
  const ventas = (cotizaciones || []).filter((q) => {
    if (clienteId && q?.clienteId) return q.clienteId === clienteId;
    return (q?.cliente || '').trim().toLowerCase() === nombreBuscado;
  });
  const hoy = hoyISO();

  let agendaTTOO = [];
  try {
    agendaTTOO = construirAgendaPagos({ cotizaciones: ventas, configMensual, pagosTTOOManuales, pagosTTOO }) || [];
  } catch {
    agendaTTOO = [];
  }
  const ttooPorVenta = new Map();
  agendaTTOO.forEach((o) => {
    if (!o?.cotizacionId) return;
    if (!ttooPorVenta.has(o.cotizacionId)) ttooPorVenta.set(o.cotizacionId, []);
    ttooPorVenta.get(o.cotizacionId).push(o);
  });

  const movimientos = ventas.map((q) => {
    const totalVenta = Number(q.precioVentaTotalManual || q.totalVenta || 0);
    const cobros = (pagosClientes || []).filter((p) => {
      const pVentaId = p.ventaId || p.cotizacionId || '';
      if (pVentaId) return pVentaId === q.id;
      if (clienteId && p.clienteId) return p.clienteId === clienteId && ventas.length === 1;
      return (p.cliente || '').trim().toLowerCase() === nombreBuscado && ventas.length === 1;
    });
    const cobrado = cobros.reduce((s, p) => s + (Number(p.monto) || 0), 0);
    const saldo = Math.max(0, totalVenta - cobrado);

    const plan = (planesCobro || []).find((pl) => pl.ventaId === q.id);
    let cuotasPendientes = [];
    if (plan && Array.isArray(plan.cuotas) && plan.cuotas.length > 0) {
      const apps = aplicacionesDesdePagos(pagosClientes, q.id);
      const cuotasCalc = recalcularCuotas(plan.cuotas, apps);
      cuotasPendientes = cuotasCalc
        .filter((c) => c.estado !== 'dividida' && c.estado !== 'cancelada' && Number(c.saldoPendiente) > 0.005)
        .map((c) => ({
          id: c.id,
          concepto: c.concepto || `Cuota ${c.numero}`,
          fecha: c.fechaPactada || c.fechaVencimiento || '',
          importe: Number(c.importe) || 0,
          saldo: Number(c.saldoPendiente) || 0,
          estado: c.estado
        }));
    } else if (saldo > 0.005) {
      cuotasPendientes = [
        {
          id: `saldo-${q.id}`,
          concepto: 'Saldo del viaje',
          fecha: q.fechaCobro || q.fechaViajeInicio || '',
          importe: totalVenta,
          saldo,
          estado: q.fechaCobro && q.fechaCobro < hoy ? 'vencida' : 'pendiente'
        }
      ];
    }

    const serviciosProveedor = (ttooPorVenta.get(q.id) || []).map((o) => ({
      clave: o.clave,
      seccion: o.seccion || '',
      seccionLabel: o.seccionLabel || o.seccion || 'Servicio',
      concepto: o.concepto || o.seccionLabel || 'Servicio',
      proveedor: o.proveedor || 'Sin proveedor',
      fechaVencimiento: o.fechaVencimiento || '',
      rangoBSPCorto: o.rangoBSPCorto || '',
      origenVencimiento: o.origenVencimiento || '',
      moneda: o.moneda || 'USD',
      costoNeto: Number(o.montoTotal) || 0,
      pagadoTTOO: Number(o.pagado) || 0,
      saldoTTOO: Math.max(Number(o.saldo) || 0, 0),
      estadoTTOO: o.estado || 'Pendiente'
    }));
    const totalCostoTTOO = serviciosProveedor.reduce((s, sp) => s + sp.costoNeto, 0);
    const gananciaEstimada = totalVenta - totalCostoTTOO;

    return {
      ventaId: q.id,
      codigoTicket: q.codigoTicket || (q.id ? String(q.id).replace(/^COT-/, 'TK-') : ''),
      clienteId: q.clienteId || clienteId || '',
      destino: q.destino || 'Sin destino',
      fecha: q.fechaCotizacion || '',
      fechaViajeInicio: q.fechaViajeInicio || '',
      fechaCobro: cuotasPendientes[0]?.fecha || q.fechaCobro || '',
      moneda: q.moneda || 'USD',
      totalVenta,
      cobrado,
      saldo,
      estado: q.estado || 'Borrador',
      tienePlan: Boolean(plan),
      cuotasPendientes,
      cobros,
      serviciosProveedor,
      totalCostoTTOO,
      gananciaEstimada
    };
  });

  const totales = movimientos.reduce(
    (acc, m) => {
      acc.totalVenta += m.totalVenta;
      acc.cobrado += m.cobrado;
      acc.saldo += m.saldo;
      acc.totalCostoTTOO += m.totalCostoTTOO;
      acc.gananciaTotal += m.gananciaEstimada;
      return acc;
    },
    { totalVenta: 0, cobrado: 0, saldo: 0, totalCostoTTOO: 0, gananciaTotal: 0 }
  );

  const todasCuotasPendientes = movimientos.flatMap((m) =>
    m.cuotasPendientes.map((c) => ({
      ...c,
      ventaId: m.ventaId,
      destino: m.destino,
      moneda: m.moneda,
      cliente: cliente || ''
    }))
  );

  const vencidas = todasCuotasPendientes.filter((c) => c.fecha && c.fecha < hoy).length;

  return {
    cliente,
    movimientos,
    totales,
    vencidas,
    cuotasPendientes: todasCuotasPendientes.sort((a, b) =>
      String(a.fecha || '9999').localeCompare(String(b.fecha || '9999'))
    )
  };
}

export function resumenGeneralClientes({
  clientes = [],
  cotizaciones = [],
  pagosClientes = [],
  planesCobro = []
} = {}) {
  const hoy = hoyISO();
  const nombresSet = new Map();

  (clientes || []).forEach((c) => {
    const n = (c?.nombre || '').trim();
    if (n && !nombresSet.has(n.toLowerCase())) nombresSet.set(n.toLowerCase(), n);
  });
  (cotizaciones || []).forEach((q) => {
    const n = (q?.cliente || '').trim();
    if (n && n !== 'Sin cliente' && !nombresSet.has(n.toLowerCase())) {
      nombresSet.set(n.toLowerCase(), n);
    }
  });

  const horizonte = nuevoBucketHorizonte();
  const proximosCobros = [];
  const porCliente = [];
  let totalVendido = 0;
  let totalCobrado = 0;
  let totalSaldo = 0;
  let clientesConSaldo = 0;

  for (const nombre of nombresSet.values()) {
    const data = ccCliente({ cliente: nombre, cotizaciones, pagosClientes, planesCobro });
    if (data.movimientos.length === 0) continue;

    totalVendido += data.totales.totalVenta;
    totalCobrado += data.totales.cobrado;
    totalSaldo += data.totales.saldo;
    if (data.totales.saldo > 0.005) clientesConSaldo += 1;

    data.cuotasPendientes.forEach((c) => {
      const bucket = clasificarHorizonte(c.fecha, hoy);
      horizonte[bucket] += c.saldo;
      if (bucket !== 'masDe30' || c.fecha) {
        proximosCobros.push({ ...c, cliente: nombre, horizonte: bucket });
      }
    });

    const proximo = data.cuotasPendientes[0] || null;
    porCliente.push({
      cliente: nombre,
      cantidadViajes: data.movimientos.length,
      totalVendido: data.totales.totalVenta,
      cobrado: data.totales.cobrado,
      saldo: data.totales.saldo,
      vencidas: data.vencidas,
      proximoVencimiento: proximo?.fecha || '',
      proximoMonto: proximo?.saldo || 0,
      moneda: data.movimientos[0]?.moneda || 'USD'
    });
  }

  porCliente.sort((a, b) => b.saldo - a.saldo || b.totalVendido - a.totalVendido);
  proximosCobros.sort((a, b) => String(a.fecha || '9999').localeCompare(String(b.fecha || '9999')));

  return {
    totales: {
      totalVendido,
      totalCobrado,
      saldo: totalSaldo,
      clientesConSaldo,
      totalClientes: porCliente.length
    },
    horizonte,
    porCliente,
    proximosCobros
  };
}

/* -------------------------------------------------------------------------- */
/* Cuenta Corriente de Proveedores                                            */
/* -------------------------------------------------------------------------- */

export function ccProveedor({
  proveedor,
  cotizaciones = [],
  configMensual = [],
  pagosTTOO = [],
  pagosTTOOManuales = []
}) {
  let agenda = [];
  try {
    agenda = construirAgendaPagos({ cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO }) || [];
  } catch (e) {
    agenda = [];
  }
  const hoy = hoyISO();
  const obligaciones = agenda.filter(
    (o) => (o.proveedor || '').trim().toLowerCase() === (proveedor || '').trim().toLowerCase()
  );
  const movimientos = obligaciones.map((o) => ({
    id: o.id || o.clave,
    cliente: o.cliente || '',
    concepto: o.concepto || o.cliente || '',
    moneda: o.moneda || 'USD',
    importe: Number(o.montoTotal || 0),
    pagado: Number(o.pagado || 0),
    saldo: Math.max(0, Number(o.saldo ?? Number(o.montoTotal || 0) - Number(o.pagado || 0))),
    fechaVencimiento: o.fechaVencimiento || '',
    rangoBSPCorto: o.rangoBCPCorto || '',
    estado: o.estado || 'Pendiente',
    ventaId: o.cotizacionId || ''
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

  const vencidas = movimientos.filter(
    (m) => m.saldo > 0.005 && m.fechaVencimiento && m.fechaVencimiento < hoy
  ).length;

  movimientos.sort((a, b) =>
    String(a.fechaVencimiento || '9999').localeCompare(String(b.fechaVencimiento || '9999'))
  );

  return { proveedor, movimientos, totales, vencidas };
}

export function resumenGeneralProveedores({
  operadores = [],
  cotizaciones = [],
  configMensual = [],
  pagosTTOO = [],
  pagosTTOOManuales = []
} = {}) {
  let agenda = [];
  try {
    agenda = construirAgendaPagos({ cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO }) || [];
  } catch (e) {
    agenda = [];
  }

  const hoy = hoyISO();
  const horizonte = nuevoBucketHorizonte();
  const mapaProv = new Map();
  const proximosPagos = [];

  (operadores || []).forEach((op) => {
    const nombre = (op?.nombre || '').trim();
    if (!nombre) return;
    mapaProv.set(nombre.toLowerCase(), {
      proveedor: nombre,
      cantidadObligaciones: 0,
      totalObligado: 0,
      pagado: 0,
      saldo: 0,
      vencidas: 0,
      proximoVencimiento: '',
      proximoMonto: 0,
      moneda: 'USD'
    });
  });

  let totalObligado = 0;
  let totalPagado = 0;
  let totalSaldo = 0;

  agenda.forEach((o) => {
    const nombre = (o.proveedor || 'Sin proveedor').trim();
    const key = nombre.toLowerCase();
    if (!mapaProv.has(key)) {
      mapaProv.set(key, {
        proveedor: nombre,
        cantidadObligaciones: 0,
        totalObligado: 0,
        pagado: 0,
        saldo: 0,
        vencidas: 0,
        proximoVencimiento: '',
        proximoMonto: 0,
        moneda: o.moneda || 'USD'
      });
    }

    const entry = mapaProv.get(key);
    const importe = Number(o.montoTotal || 0);
    const pagado = Number(o.pagado || 0);
    const saldo = Math.max(0, Number(o.saldo ?? importe - pagado));

    entry.cantidadObligaciones += 1;
    entry.totalObligado += importe;
    entry.pagado += pagado;
    entry.saldo += saldo;

    totalObligado += importe;
    totalPagado += pagado;
    totalSaldo += saldo;

    if (saldo > 0.005) {
      const bucket = clasificarHorizonte(o.fechaVencimiento, hoy);
      horizonte[bucket] += saldo;
      if (bucket === 'vencido') entry.vencidas += 1;

      if (
        !entry.proximoVencimiento ||
        (o.fechaVencimiento && o.fechaVencimiento < entry.proximoVencimiento)
      ) {
        entry.proximoVencimiento = o.fechaVencimiento || entry.proximoVencimiento;
        entry.proximoMonto = saldo;
      }

      proximosPagos.push({
        id: o.id || o.clave,
        proveedor: nombre,
        cliente: o.cliente || '',
        concepto: o.concepto || '',
        fechaVencimiento: o.fechaVencimiento || '',
        rangoBSPCorto: o.rangoBCPCorto || '',
        saldo,
        moneda: o.moneda || 'USD',
        horizonte: bucket
      });
    }
  });

  const porProveedor = [...mapaProv.values()].sort(
    (a, b) => b.saldo - a.saldo || b.totalObligado - a.totalObligado
  );

  proximosPagos.sort((a, b) =>
    String(a.fechaVencimiento || '9999').localeCompare(String(b.fechaVencimiento || '9999'))
  );

  return {
    totales: {
      totalObligado,
      totalPagado,
      saldo: totalSaldo,
      proveedoresConSaldo: porProveedor.filter((p) => p.saldo > 0.005).length
    },
    horizonte,
    porProveedor,
    proximosPagos
  };
}
