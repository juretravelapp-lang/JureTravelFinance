// tesoreriaSupabaseService.js - Persistencia real de Cajas, Cobros, Pagos TTOO y Libro Central en Supabase
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { esUUID } from './viajesSupabaseService';

function resolverCajaDbId(cajas = [], cajaIdOrCodigo = '') {
  const lista = Array.isArray(cajas) ? cajas : [];
  const match = lista.find(
    (c) => c.dbId === cajaIdOrCodigo || c.id === cajaIdOrCodigo || c.codigo === cajaIdOrCodigo
  );
  if (match?.dbId && esUUID(match.dbId)) return match.dbId;
  if (esUUID(cajaIdOrCodigo)) return cajaIdOrCodigo;
  const primera = lista.find((c) => esUUID(c.dbId));
  return primera?.dbId || null;
}

export async function listarTesoreriaDB() {
  if (!isSupabaseConfigured || !supabase) return null;

  const [resCajas, resCobros, resPagos, resMovs] = await Promise.all([
    supabase.from('cajas').select('*').eq('activa', true).order('created_at', { ascending: true }),
    supabase
      .from('cobros_clientes')
      .select('*, clientes(nombre), viajes(codigo_ticket), cobro_imputaciones(*)')
      .order('fecha', { ascending: false }),
    supabase
      .from('pagos_proveedores')
      .select('*, viajes(codigo_ticket, clientes(nombre)), pago_imputaciones(*)')
      .order('fecha', { ascending: false }),
    supabase
      .from('movimientos_caja')
      .select('*, clientes(nombre), viajes(codigo_ticket)')
      .order('fecha', { ascending: false })
  ]);

  if (resCajas.error) throw resCajas.error;
  if (resCobros.error) throw resCobros.error;
  if (resPagos.error) throw resPagos.error;
  if (resMovs.error) throw resMovs.error;

  const cajas = (resCajas.data || []).map((c) => ({
    id: c.codigo || c.id,
    dbId: c.id,
    codigo: c.codigo,
    nombre: c.nombre,
    tipo: c.tipo || 'efectivo',
    moneda: c.moneda || 'USD',
    saldoInicial: Number(c.saldo_inicial) || 0,
    fechaInicio: c.fecha_inicio || '',
    notas: c.notas || '',
    activa: c.activa !== false
  }));

  const cajaCodigoPorDbId = new Map(cajas.map((c) => [c.dbId, c.id]));

  const pagosClientes = (resCobros.data || []).map((c) => {
    const imps = Array.isArray(c.cobro_imputaciones) ? c.cobro_imputaciones : [];
    const cuotaUnica = imps.length === 1 ? (imps[0].cuota_id || '') : '';
    return {
      id: c.id,
      clienteId: c.cliente_id,
      cliente: c.clientes?.nombre || 'Sin cliente',
      cotizacionId: c.viaje_id || '',
      ventaId: c.viaje_id || '',
      codigoTicket: c.viajes?.codigo_ticket || '',
      cajaId: cajaCodigoPorDbId.get(c.caja_id) || c.caja_id || '',
      cuotaId: cuotaUnica,
      cuotaConcepto: imps.map((i) => i.concepto).filter(Boolean).join(' + '),
      numeroOperacion: c.numero_comprobante || '',
      fecha: c.fecha || '',
      monto: Number(c.monto) || 0,
      moneda: c.moneda || 'USD',
      medio: c.medio_pago || 'Transferencia',
      nota: c.nota || '',
      enCaja: c.en_caja !== false,
      tipo: c.viaje_id ? 'paquete' : 'general',
      aplicaciones: imps.map((i) => ({
        cotizacionId: i.viaje_id || c.viaje_id || '',
        ventaId: i.viaje_id || c.viaje_id || '',
        cuotaId: i.cuota_id || '',
        concepto: i.concepto || 'Pago de cuota',
        monto: Number(i.monto_imputado) || 0,
        moneda: c.moneda || 'USD',
        equivalente: 0
      }))
    };
  });

  const pagosTTOO = (resPagos.data || []).map((p) => {
    const imps = Array.isArray(p.pago_imputaciones) ? p.pago_imputaciones : [];
    return {
      id: p.id,
      clave: imps[0]?.clave_obligacion || '',
      proveedorId: p.proveedor_id || '',
      proveedor: p.proveedor_nombre || '',
      cotizacionId: p.viaje_id || '',
      codigoTicket: p.viajes?.codigo_ticket || '',
      cliente: p.viajes?.clientes?.nombre || '',
      cajaId: cajaCodigoPorDbId.get(p.caja_id) || p.caja_id || '',
      fecha: p.fecha || '',
      monto: Number(p.monto) || 0,
      moneda: p.moneda || 'USD',
      medio: p.medio_pago || 'Transferencia',
      esAdelantoAgencia: Boolean(p.es_adelanto_agencia),
      nota: p.nota || '',
      concepto: imps[0]?.clave_obligacion || p.nota || 'Pago a proveedor'
    };
  });

  // Movimientos manuales / extras (cobros y pagos se consolidan aparte en construirMovimientosConsolidados)
  const movimientosCaja = (resMovs.data || [])
    .filter((m) => !['cobro_cliente', 'pago_ttoo'].includes(m.origen))
    .map((m) => ({
      id: m.id,
      fecha: m.fecha || '',
      cajaId: cajaCodigoPorDbId.get(m.caja_id) || m.caja_id || '',
      tipo: m.tipo === 'ingreso' ? 'ingreso' : 'egreso',
      subtipo: m.subtipo || 'manual',
      categoria: m.categoria_codigo || 'otros',
      concepto: m.concepto || '',
      monto: Number(m.monto) || 0,
      moneda: m.moneda || 'USD',
      medioPago: m.medio_pago || 'Efectivo',
      comprobante: m.comprobante || '',
      cotizacionId: m.viaje_id || '',
      cliente: m.clientes?.nombre || '',
      esApalancamiento: Boolean(m.es_apalancamiento),
      reversaDeId: m.reversa_de_id || '',
      revertido: Boolean(m.revertido),
      notas: m.notas || '',
      usuario: m.usuario || 'Operador'
    }));

  return { cajas, pagosClientes, pagosTTOO, movimientosCaja };
}

export async function registrarCobroClienteDB(pago, cajas = []) {
  if (!isSupabaseConfigured || !supabase || !pago) return pago;
  const cajaDbId = resolverCajaDbId(cajas, pago.cajaId);
  if (!esUUID(pago.clienteId)) return pago;

  const payload = {
    numero_comprobante: pago.numeroOperacion || `REC-${Date.now()}`,
    cliente_id: pago.clienteId,
    viaje_id: esUUID(pago.cotizacionId || pago.ventaId) ? (pago.cotizacionId || pago.ventaId) : null,
    caja_id: cajaDbId,
    fecha: pago.fecha || new Date().toISOString().split('T')[0],
    monto: Math.round((Number(pago.monto) || 0) * 100) / 100,
    moneda: pago.moneda || 'USD',
    medio_pago: pago.medio || 'Transferencia',
    nota: pago.nota || '',
    en_caja: pago.enCaja !== false
  };

  const { data: cobroRow, error } = await supabase
    .from('cobros_clientes')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;

  const apps = Array.isArray(pago.aplicaciones) && pago.aplicaciones.length > 0
    ? pago.aplicaciones
    : [{
        cuotaId: pago.cuotaId || null,
        viajeId: payload.viaje_id,
        monto: payload.monto,
        concepto: pago.cuotaConcepto || 'Pago de viaje'
      }];

  const impRows = apps
    .filter((a) => (Number(a.monto) || 0) > 0)
    .map((a) => ({
      cobro_id: cobroRow.id,
      cuota_id: esUUID(a.cuotaId) ? a.cuotaId : null,
      viaje_id: esUUID(a.cotizacionId || a.ventaId) ? (a.cotizacionId || a.ventaId) : payload.viaje_id,
      monto_imputado: Math.round((Number(a.monto) || 0) * 100) / 100,
      concepto: a.concepto || 'Pago de cuota'
    }));

  if (impRows.length > 0) {
    const { error: iErr } = await supabase.from('cobro_imputaciones').insert(impRows);
    if (iErr) throw iErr;
  }

  if (cajaDbId && payload.en_caja) {
    await supabase.from('movimientos_caja').insert({
      caja_id: cajaDbId,
      fecha: payload.fecha,
      tipo: 'ingreso',
      origen: 'cobro_cliente',
      subtipo: 'cobro',
      concepto: `Cobro ${pago.cliente || 'Cliente'}${pago.cuotaConcepto ? ` · ${pago.cuotaConcepto}` : ''}`,
      monto: payload.monto,
      moneda: payload.moneda,
      medio_pago: payload.medio_pago,
      comprobante: payload.numero_comprobante,
      viaje_id: payload.viaje_id,
      cliente_id: payload.cliente_id,
      cobro_id: cobroRow.id
    });
  }

  return { ...pago, id: cobroRow.id };
}

export async function eliminarCobroClienteDB(id) {
  if (!isSupabaseConfigured || !supabase || !esUUID(id)) return;
  await supabase.from('movimientos_caja').delete().eq('cobro_id', id);
  const { error } = await supabase.from('cobros_clientes').delete().eq('id', id);
  if (error) throw error;
}

export async function registrarPagoTTOODB(pago, cajas = [], operadores = []) {
  if (!isSupabaseConfigured || !supabase || !pago) return pago;
  const cajaDbId = resolverCajaDbId(cajas, pago.cajaId);
  const provMatch = (operadores || []).find(
    (op) => String(op.nombre || '').toLowerCase() === String(pago.proveedor || '').toLowerCase()
  );

  const payload = {
    proveedor_id: esUUID(pago.proveedorId) ? pago.proveedorId : (provMatch?.dbId || null),
    proveedor_nombre: pago.proveedor || '',
    viaje_id: esUUID(pago.cotizacionId) ? pago.cotizacionId : null,
    caja_id: cajaDbId,
    fecha: pago.fecha || new Date().toISOString().split('T')[0],
    monto: Math.round((Number(pago.monto) || 0) * 100) / 100,
    moneda: pago.moneda || 'USD',
    medio_pago: pago.medio || 'Transferencia',
    es_adelanto_agencia: Boolean(pago.esAdelantoAgencia),
    nota: pago.nota || ''
  };

  const { data: pagoRow, error } = await supabase
    .from('pagos_proveedores')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;

  await supabase.from('pago_imputaciones').insert({
    pago_id: pagoRow.id,
    servicio_id: esUUID(pago.servicioId) ? pago.servicioId : null,
    viaje_id: payload.viaje_id,
    monto_imputado: payload.monto,
    clave_obligacion: pago.clave || pago.concepto || ''
  });

  if (cajaDbId) {
    await supabase.from('movimientos_caja').insert({
      caja_id: cajaDbId,
      fecha: payload.fecha,
      tipo: 'egreso',
      origen: 'pago_ttoo',
      subtipo: payload.es_adelanto_agencia ? 'adelanto_agencia' : 'pago_proveedor',
      concepto: `Pago ${payload.proveedor_nombre || 'TTOO'}${pago.concepto ? ` · ${pago.concepto}` : ''}`,
      monto: payload.monto,
      moneda: payload.moneda,
      medio_pago: payload.medio_pago,
      viaje_id: payload.viaje_id,
      proveedor_id: payload.proveedor_id,
      pago_id: pagoRow.id,
      es_apalancamiento: payload.es_adelanto_agencia,
      notas: payload.nota
    });
  }

  return { ...pago, id: pagoRow.id };
}

export async function eliminarPagoTTOODB(id) {
  if (!isSupabaseConfigured || !supabase || !esUUID(id)) return;
  await supabase.from('movimientos_caja').delete().eq('pago_id', id);
  const { error } = await supabase.from('pagos_proveedores').delete().eq('id', id);
  if (error) throw error;
}

export async function registrarMovimientoCajaDB(mov, cajas = []) {
  if (!isSupabaseConfigured || !supabase || !mov) return mov;
  const cajaDbId = resolverCajaDbId(cajas, mov.cajaId);
  if (!cajaDbId) return mov;

  const { data, error } = await supabase
    .from('movimientos_caja')
    .insert({
      caja_id: cajaDbId,
      fecha: mov.fecha || new Date().toISOString().split('T')[0],
      tipo: mov.tipo === 'ingreso' ? 'ingreso' : 'egreso',
      origen: 'caja_manual',
      subtipo: mov.subtipo || 'manual',
      categoria_codigo: mov.categoria || 'otros',
      concepto: mov.concepto || 'Movimiento de caja',
      monto: Math.round((Number(mov.monto) || 0) * 100) / 100,
      moneda: mov.moneda || 'USD',
      medio_pago: mov.medioPago || 'Efectivo',
      comprobante: mov.comprobante || '',
      viaje_id: esUUID(mov.cotizacionId) ? mov.cotizacionId : null,
      es_apalancamiento: Boolean(mov.esApalancamiento),
      notas: mov.notas || '',
      usuario: mov.usuario || 'Operador'
    })
    .select()
    .single();
  if (error) throw error;
  return { ...mov, id: data.id };
}
