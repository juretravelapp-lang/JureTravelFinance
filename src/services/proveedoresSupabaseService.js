// proveedoresSupabaseService.js - CRUD de Proveedores (TTOO), sus servicios y reglas mensuales
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

function slugProveedor(nombre = '') {
  return (
    String(nombre || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `prov-${Date.now()}`
  );
}

function rowToProveedor(row) {
  if (!row) return null;
  const serviciosRel = Array.isArray(row.proveedor_servicios)
    ? row.proveedor_servicios.filter((s) => s?.activo !== false).map((s) => s.tipo_servicio)
    : [];
  const prestaciones = serviciosRel.length > 0 ? serviciosRel : (row.prestaciones || []);
  return {
    id: row.codigo || row.id,
    dbId: row.id,
    codigo: row.codigo,
    nombre: row.nombre,
    categoria: row.categoria || 'Multiservicio',
    prestaciones,
    tipoReglaPago: row.tipo_regla_pago || 'dias_antes_viaje',
    diasAntesDefault: Number(row.dias_antes_default ?? 7),
    descripcion: row.descripcion || '',
    tiempoEsperaPromedio: row.tiempo_espera_promedio || '',
    contacto: row.contacto || '',
    badgeColor: row.badge_color || 'badge-info',
    activo: row.activo !== false
  };
}

export async function listarProveedoresDB() {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('proveedores')
    .select('*, proveedor_servicios(id, tipo_servicio, dias_antes_viaje, activo)')
    .eq('activo', true)
    .order('nombre', { ascending: true });
  if (error) throw error;
  return (data || []).map(rowToProveedor).filter(Boolean);
}

export async function crearProveedorDB(op) {
  if (!isSupabaseConfigured || !supabase) return op;
  const codigo = op.codigo || op.id || slugProveedor(op.nombre);
  const payload = {
    codigo,
    nombre: String(op.nombre || '').trim(),
    categoria: op.categoria || 'Multiservicio',
    prestaciones: Array.isArray(op.prestaciones) ? op.prestaciones : [],
    tipo_regla_pago: op.tipoReglaPago || (codigo === 'aero' ? 'bloques_emision' : 'dias_antes_viaje'),
    dias_antes_default: Number(op.diasAntesDefault ?? 7),
    descripcion: op.descripcion || '',
    tiempo_espera_promedio: op.tiempoEsperaPromedio || '',
    contacto: op.contacto || '',
    badge_color: op.badgeColor || 'badge-info',
    activo: op.activo !== false
  };

  const { data, error } = await supabase
    .from('proveedores')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;

  const prestaciones = Array.isArray(op.prestaciones) ? op.prestaciones.filter(Boolean) : [];
  if (prestaciones.length > 0 && data?.id) {
    const srvRows = prestaciones.map((tipo) => ({
      proveedor_id: data.id,
      tipo_servicio: tipo,
      activo: true
    }));
    await supabase.from('proveedor_servicios').insert(srvRows);
  }

  return rowToProveedor({ ...data, proveedor_servicios: prestaciones.map((t) => ({ tipo_servicio: t, activo: true })) });
}

export async function actualizarProveedorDB(dbId, op) {
  if (!isSupabaseConfigured || !supabase || !dbId) return op;
  const payload = {
    nombre: String(op.nombre || '').trim(),
    categoria: op.categoria || 'Multiservicio',
    prestaciones: Array.isArray(op.prestaciones) ? op.prestaciones : [],
    tipo_regla_pago: op.tipoReglaPago || 'dias_antes_viaje',
    dias_antes_default: Number(op.diasAntesDefault ?? 7),
    descripcion: op.descripcion || '',
    tiempo_espera_promedio: op.tiempoEsperaPromedio || '',
    contacto: op.contacto || '',
    badge_color: op.badgeColor || 'badge-info'
  };
  const { data, error } = await supabase
    .from('proveedores')
    .update(payload)
    .eq('id', dbId)
    .select()
    .single();
  if (error) throw error;

  const prestaciones = Array.isArray(op.prestaciones) ? op.prestaciones.filter(Boolean) : [];
  await supabase.from('proveedor_servicios').delete().eq('proveedor_id', dbId);
  if (prestaciones.length > 0) {
    const srvRows = prestaciones.map((tipo) => ({
      proveedor_id: dbId,
      tipo_servicio: tipo,
      activo: true
    }));
    await supabase.from('proveedor_servicios').insert(srvRows);
  }

  return rowToProveedor({
    ...data,
    proveedor_servicios: prestaciones.map((t) => ({ tipo_servicio: t, activo: true }))
  });
}

export async function listarTiposServicioDB() {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('tipos_servicio')
    .select('*')
    .order('orden', { ascending: true })
    .order('nombre', { ascending: true });
  if (error) throw error;
  return (data || []).map((r) => ({
    id: r.id,
    codigo: r.codigo,
    nombre: r.nombre,
    orden: Number(r.orden) || 0,
    activo: r.activo !== false
  }));
}

export async function sincronizarTiposServicioDB(lista = []) {
  if (!isSupabaseConfigured || !supabase || !Array.isArray(lista)) return;
  const rows = lista
    .filter((t) => t?.nombre && String(t.nombre).trim())
    .map((t, idx) => ({
      codigo: t.codigo || slugProveedor(t.nombre),
      nombre: String(t.nombre).trim(),
      orden: Number(t.orden ?? idx + 1),
      activo: t.activo !== false
    }));
  if (rows.length > 0) {
    const { error } = await supabase.from('tipos_servicio').upsert(rows, { onConflict: 'codigo' });
    if (error) throw error;
  }
}

export async function eliminarProveedorDB(dbId) {
  if (!isSupabaseConfigured || !supabase || !dbId) return;
  const { error } = await supabase.from('proveedores').delete().eq('id', dbId);
  if (error) throw error;
}

export async function listarReglasMensualesDB() {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('proveedor_reglas_mensuales')
    .select('*, proveedores(codigo, nombre)')
    .order('mes', { ascending: true })
    .order('dia_desde', { ascending: true });
  if (error) throw error;

  // Agrupar al formato [{ mes, proveedorId, bloques: [...] }] que usa ttoService.js
  const mapa = new Map();
  (data || []).forEach((row) => {
    const provCodigo = row.proveedores?.codigo || row.proveedor_id;
    const key = `${provCodigo}::${row.mes}`;
    if (!mapa.has(key)) {
      mapa.set(key, {
        mes: row.mes,
        proveedorId: provCodigo,
        proveedorDbId: row.proveedor_id,
        bloques: []
      });
    }
    mapa.get(key).bloques.push({
      id: row.id,
      desde: Number(row.dia_desde),
      hasta: Number(row.dia_hasta),
      diaDesde: Number(row.dia_desde),
      diaHasta: Number(row.dia_hasta),
      fechaPago: row.fecha_pago,
      etiqueta: row.etiqueta || ''
    });
  });
  return Array.from(mapa.values());
}

export async function guardarReglasMesProveedorDB({ proveedorDbId, mes, bloques = [] }) {
  if (!isSupabaseConfigured || !supabase || !proveedorDbId || !mes) return;
  const { error: delErr } = await supabase
    .from('proveedor_reglas_mensuales')
    .delete()
    .eq('proveedor_id', proveedorDbId)
    .eq('mes', mes);
  if (delErr) throw delErr;

  if (!Array.isArray(bloques) || bloques.length === 0) return;
  const rows = bloques.map((b) => ({
    proveedor_id: proveedorDbId,
    mes,
    dia_desde: Number(b.desde ?? b.diaDesde ?? 1),
    dia_hasta: Number(b.hasta ?? b.diaHasta ?? 1),
    fecha_pago: b.fechaPago,
    etiqueta: b.etiqueta || ''
  }));
  const { error: insErr } = await supabase.from('proveedor_reglas_mensuales').insert(rows);
  if (insErr) throw insErr;
}
