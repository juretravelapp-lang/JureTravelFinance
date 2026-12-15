// viajesSupabaseService.js - CRUD de Viajes, Servicios del Viaje y Planes/Cuotas de Cobro en Supabase
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { normalizarServicios } from './serviciosService';
import { generarCodigoTicket } from './planCobroService';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function esUUID(val) {
  return UUID_RE.test(String(val || '').trim());
}

function tipoServicioAKey(tipoLabel = '') {
  const low = String(tipoLabel || '').toLowerCase();
  if (low.includes('aére') || low.includes('aere') || low.includes('vuelo')) return 'aereo';
  if (low.includes('hotel')) return 'hotel';
  if (low.includes('traslado')) return 'traslados';
  if (low.includes('excurs')) return 'excursiones';
  if (low.includes('asistencia')) return 'asistencia';
  if (low.includes('auto') || low.includes('alquiler')) return 'alquiler_autos';
  return 'extra';
}

function rowToServicioItem(s) {
  const tipoKey = tipoServicioAKey(s.tipo_servicio);
  const net = Number(s.precio_neto) || 0;
  return {
    id: s.id,
    activo: true,
    tipo: tipoKey,
    tipoServicioNombre: s.tipo_servicio,
    nombre: s.nombre || s.tipo_servicio,
    descripcion: s.nombre || s.comentario || s.tipo_servicio,
    codigoServicio: s.codigo_servicio || '',
    aerolinea: s.aerolinea || '',
    comentario: s.comentario || '',
    proveedor: s.proveedor_nombre || s.proveedor_codigo || '',
    proveedorId: s.proveedor_codigo || s.proveedor_id || '',
    proveedorDbId: s.proveedor_id || null,
    fechaEmision: s.fecha_emision || '',
    fechaVencimientoPago: s.fecha_vencimiento_pago || '',
    vencimientoTTOO: s.fecha_vencimiento_pago || '',
    montoTotalNeto: net,
    precioNeto: net,
    precioVenta: 0,
    ofertas: net > 0 || s.proveedor_nombre
      ? [{
          id: `OF-${s.id}`,
          proveedor: s.proveedor_nombre || s.proveedor_codigo || '',
          proveedorId: s.proveedor_codigo || s.proveedor_id || '',
          costo: net,
          fechaEmision: s.fecha_emision || '',
          fechaPago: s.fecha_vencimiento_pago || ''
        }]
      : [],
    ofertaCompraId: net > 0 || s.proveedor_nombre ? `OF-${s.id}` : ''
  };
}

function rowToCuota(c) {
  const imp = Number(c.importe) || 0;
  const cob = Number(c.importe_cobrado) || 0;
  return {
    id: c.id,
    numero: Number(c.numero) || 1,
    concepto: c.concepto || `Cuota ${c.numero}`,
    observacion: c.observacion || '',
    importe: imp,
    importeOriginal: imp,
    fechaPactada: c.fecha_vencimiento || '',
    fechaOriginal: c.fecha_original || c.fecha_vencimiento || '',
    fechaVencimiento: c.fecha_vencimiento || '',
    estado: c.estado || 'pendiente',
    importeCobrado: cob,
    saldoPendiente: Math.max(0, imp - cob),
    cuotaOriginalId: null,
    motivo: ''
  };
}

function rowToViajeYPlan(row) {
  if (!row) return { viaje: null, plan: null };
  const srvs = Array.isArray(row.viaje_servicios)
    ? [...row.viaje_servicios].sort((a, b) => (a.orden || 0) - (b.orden || 0)).map(rowToServicioItem)
    : [];

  const totalNeto = Number(row.total_neto) || 0;
  const totalVenta = Number(row.total_venta) || 0;
  const cli = row.clientes || {};

  const viaje = {
    id: row.id,
    codigoTicket: row.codigo_ticket,
    clienteId: row.cliente_id,
    cliente: cli.nombre || 'Sin cliente',
    dniCliente: cli.documento || '',
    emailCliente: cli.email || '',
    telefonoCliente: cli.telefono || '',
    destino: row.destino || '',
    fechaViajeInicio: row.fecha_inicio || '',
    fechaViajeFin: row.fecha_fin || '',
    fechaCotizacion: row.fecha_cotizacion || '',
    pax: Number(row.pax) || 1,
    moneda: row.moneda || 'USD',
    totalNeto,
    totalVenta,
    precioVentaTotalManual: totalVenta,
    gananciaRealTotal: totalVenta - totalNeto,
    margenRealPct: totalVenta > 0 ? ((totalVenta - totalNeto) / totalVenta) * 100 : 0,
    estado: row.estado || 'Confirmada',
    notas: row.notas || '',
    servicios: { items: srvs }
  };

  let plan = null;
  const plRow = Array.isArray(row.planes_cobro) ? row.planes_cobro[0] : row.planes_cobro;
  if (plRow) {
    const cuotas = Array.isArray(plRow.cuotas_cobro)
      ? [...plRow.cuotas_cobro].sort((a, b) => (a.numero || 0) - (b.numero || 0)).map(rowToCuota)
      : [];
    plan = {
      id: plRow.id,
      ventaId: row.id,
      clienteId: row.cliente_id,
      codigoTicket: row.codigo_ticket,
      clienteNombre: cli.nombre || '',
      destino: row.destino || '',
      totalVenta: Number(plRow.total_venta) || totalVenta,
      moneda: plRow.moneda || row.moneda || 'USD',
      notas: plRow.notas || '',
      cuotas
    };
  }

  return { viaje, plan };
}

export async function listarViajesYPlanesDB() {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('viajes')
    .select('*, clientes(id, nombre, documento, email, telefono), viaje_servicios(*), planes_cobro(*, cuotas_cobro(*))')
    .order('created_at', { ascending: false });
  if (error) throw error;

  const viajes = [];
  const planes = [];
  (data || []).forEach((row) => {
    const { viaje, plan } = rowToViajeYPlan(row);
    if (viaje) viajes.push(viaje);
    if (plan) planes.push(plan);
  });
  return { viajes, planes };
}

export async function guardarViajeDB(quote, operadoresList = []) {
  if (!isSupabaseConfigured || !supabase || !quote) return quote;
  if (!esUUID(quote.clienteId)) {
    throw new Error('El cliente seleccionado todavía no tiene UUID de Supabase.');
  }

  const codigoTicket = quote.codigoTicket || generarCodigoTicket(quote.id);
  const items = normalizarServicios(quote.servicios, { pax: quote.pax }).filter((it) => it?.activo !== false);
  const totalNeto = items.reduce((s, it) => s + (Number(it.precioNeto ?? it.montoTotalNeto) || 0), 0);
  const totalVenta = Number(quote.precioVentaTotalManual ?? quote.totalVenta) || 0;

  const payloadViaje = {
    codigo_ticket: codigoTicket,
    cliente_id: quote.clienteId,
    destino: String(quote.destino || '').trim() || 'Viaje',
    fecha_inicio: quote.fechaViajeInicio || new Date().toISOString().split('T')[0],
    fecha_fin: quote.fechaViajeFin || null,
    fecha_cotizacion: quote.fechaCotizacion || new Date().toISOString().split('T')[0],
    pax: Math.max(1, Number(quote.pax) || 1),
    moneda: quote.moneda || 'USD',
    total_neto: Math.round(totalNeto * 100) / 100,
    total_venta: Math.round(totalVenta * 100) / 100,
    estado: quote.estado || 'Confirmada',
    notas: quote.notas || ''
  };

  let viajeRow = null;
  if (esUUID(quote.id)) {
    const { data, error } = await supabase
      .from('viajes')
      .update(payloadViaje)
      .eq('id', quote.id)
      .select()
      .single();
    if (error) throw error;
    viajeRow = data;
  } else {
    const { data, error } = await supabase
      .from('viajes')
      .insert(payloadViaje)
      .select()
      .single();
    if (error) throw error;
    viajeRow = data;
  }

  const viajeId = viajeRow.id;
  await supabase.from('viaje_servicios').delete().eq('viaje_id', viajeId);

  let srvsGuardados = [];
  if (items.length > 0) {
    const srvRows = items.map((it, idx) => {
      const provMatch = (operadoresList || []).find((op) => {
        const cod = String(op.codigo || op.id || '').toLowerCase();
        const nom = String(op.nombre || '').toLowerCase();
        const itemPid = String(it.proveedorId || '').toLowerCase();
        const itemPnom = String(it.proveedor || '').toLowerCase();
        return (itemPid && cod === itemPid) || (itemPnom && nom === itemPnom);
      });
      const ofertaSel = (it.ofertas || []).find((o) => o.id === it.ofertaCompraId) || it.ofertas?.[0];
      return {
        viaje_id: viajeId,
        proveedor_id: it.proveedorDbId || provMatch?.dbId || null,
        proveedor_codigo: it.proveedorId || provMatch?.codigo || '',
        proveedor_nombre: it.proveedor || provMatch?.nombre || '',
        tipo_servicio: it.tipoServicioNombre || it.nombre || it.tipo || 'Servicio',
        nombre: it.nombre || it.tipoServicioNombre || 'Servicio',
        codigo_servicio: it.codigoServicio || '',
        aerolinea: it.aerolinea || '',
        comentario: it.comentario || '',
        fecha_emision: it.fechaEmision || ofertaSel?.fechaEmision || null,
        fecha_vencimiento_pago: it.fechaVencimientoPago || it.vencimientoTTOO || ofertaSel?.fechaPago || null,
        precio_neto: Math.round((Number(it.precioNeto ?? it.montoTotalNeto ?? ofertaSel?.costo) || 0) * 100) / 100,
        pagado_neto: 0,
        estado_pago: 'pendiente',
        orden: idx + 1
      };
    });
    const { data: srvData, error: srvErr } = await supabase
      .from('viaje_servicios')
      .insert(srvRows)
      .select();
    if (srvErr) throw srvErr;
    srvsGuardados = (srvData || []).map(rowToServicioItem);
  }

  return {
    ...quote,
    id: viajeId,
    codigoTicket: viajeRow.codigo_ticket,
    totalNeto: Number(viajeRow.total_neto),
    totalVenta: Number(viajeRow.total_venta),
    precioVentaTotalManual: Number(viajeRow.total_venta),
    servicios: { items: srvsGuardados }
  };
}

export async function eliminarViajeDB(id) {
  if (!isSupabaseConfigured || !supabase || !esUUID(id)) return;
  const { error } = await supabase.from('viajes').delete().eq('id', id);
  if (error) throw error;
}

export async function guardarPlanCobroDB(plan) {
  if (!isSupabaseConfigured || !supabase || !plan || !esUUID(plan.ventaId)) return plan;

  const payloadPlan = {
    viaje_id: plan.ventaId,
    cliente_id: esUUID(plan.clienteId) ? plan.clienteId : undefined,
    total_venta: Math.round((Number(plan.totalVenta) || 0) * 100) / 100,
    moneda: plan.moneda || 'USD',
    notas: plan.notas || ''
  };
  if (!payloadPlan.cliente_id) {
    const { data: vRow } = await supabase.from('viajes').select('cliente_id').eq('id', plan.ventaId).single();
    if (vRow?.cliente_id) payloadPlan.cliente_id = vRow.cliente_id;
  }

  const { data: planRow, error: pErr } = await supabase
    .from('planes_cobro')
    .upsert(payloadPlan, { onConflict: 'viaje_id' })
    .select()
    .single();
  if (pErr) throw pErr;

  await supabase.from('cuotas_cobro').delete().eq('plan_id', planRow.id);

  let cuotasGuardadas = [];
  const cuotas = Array.isArray(plan.cuotas) ? plan.cuotas : [];
  if (cuotas.length > 0) {
    const cuotaRows = cuotas.map((c, idx) => ({
      plan_id: planRow.id,
      viaje_id: plan.ventaId,
      numero: Number(c.numero || idx + 1),
      concepto: c.concepto || `Cuota ${idx + 1}`,
      importe: Math.round((Number(c.importe) || 0) * 100) / 100,
      importe_cobrado: Math.round((Number(c.importeCobrado) || 0) * 100) / 100,
      fecha_vencimiento: c.fechaPactada || c.fechaVencimiento || new Date().toISOString().split('T')[0],
      fecha_original: c.fechaOriginal || c.fechaPactada || c.fechaVencimiento || null,
      estado: c.estado || 'pendiente',
      observacion: c.observacion || ''
    }));
    const { data: cData, error: cErr } = await supabase
      .from('cuotas_cobro')
      .insert(cuotaRows)
      .select();
    if (cErr) throw cErr;
    cuotasGuardadas = (cData || []).sort((a, b) => a.numero - b.numero).map(rowToCuota);
  }

  return {
    ...plan,
    id: planRow.id,
    cuotas: cuotasGuardadas
  };
}
