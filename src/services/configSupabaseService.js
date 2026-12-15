// configSupabaseService.js - CRUD de Categorías de Caja (Ingresos/Egresos) y Medios de Cobro/Pago
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

function slugCodigo(texto = '', prefijo = 'item') {
  return (
    String(texto || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `${prefijo}-${Date.now()}`
  );
}

export async function listarCategoriasCajaDB() {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('categorias_caja')
    .select('*')
    .eq('activo', true)
    .order('orden', { ascending: true })
    .order('nombre', { ascending: true });
  if (error) throw error;
  return (data || []).map((r) => ({
    id: r.codigo || r.id,
    dbId: r.id,
    codigo: r.codigo,
    label: r.nombre,
    tipoDefault: r.tipo === 'ingreso' ? 'ingreso' : 'egreso',
    color: r.color || '#64748b',
    esSistema: Boolean(r.es_sistema),
    orden: Number(r.orden) || 0
  }));
}

export async function sincronizarCategoriasCajaDB(lista = []) {
  if (!isSupabaseConfigured || !supabase || !Array.isArray(lista)) return;

  const { data: actuales } = await supabase
    .from('categorias_caja')
    .select('id, codigo, es_sistema');

  const codigosNuevos = new Set();
  const rows = lista
    .filter((c) => c?.label && String(c.label).trim())
    .map((c, idx) => {
      const codigo = c.codigo || c.id || slugCodigo(c.label, 'cat');
      codigosNuevos.add(codigo);
      return {
        codigo,
        nombre: String(c.label).trim(),
        tipo: c.tipoDefault === 'ingreso' ? 'ingreso' : 'egreso',
        color: c.color || (c.tipoDefault === 'ingreso' ? '#10b981' : '#64748b'),
        es_sistema: codigo === 'apalancamiento' || Boolean(c.esSistema),
        activo: true,
        orden: Number(c.orden ?? idx + 1)
      };
    });

  if (rows.length > 0) {
    const { error } = await supabase.from('categorias_caja').upsert(rows, { onConflict: 'codigo' });
    if (error) throw error;
  }

  const paraBorrar = (actuales || [])
    .filter((r) => !r.es_sistema && !codigosNuevos.has(r.codigo))
    .map((r) => r.id);
  if (paraBorrar.length > 0) {
    await supabase.from('categorias_caja').delete().in('id', paraBorrar);
  }
}

export async function listarMediosPagoDB() {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('medios_pago')
    .select('*')
    .eq('activo', true)
    .order('orden', { ascending: true })
    .order('nombre', { ascending: true });
  if (error) throw error;
  return (data || []).map((r) => ({
    id: r.codigo || r.id,
    dbId: r.id,
    codigo: r.codigo,
    nombre: r.nombre,
    tipo: r.tipo || 'ambos',
    activo: r.activo !== false,
    orden: Number(r.orden) || 0
  }));
}

export async function sincronizarMediosPagoDB(lista = []) {
  if (!isSupabaseConfigured || !supabase || !Array.isArray(lista)) return;

  const { data: actuales } = await supabase
    .from('medios_pago')
    .select('id, codigo');

  const codigosNuevos = new Set();
  const rows = lista
    .filter((m) => m?.nombre && String(m.nombre).trim())
    .map((m, idx) => {
      const codigo = m.codigo || m.id || slugCodigo(m.nombre, 'med');
      codigosNuevos.add(codigo);
      return {
        codigo,
        nombre: String(m.nombre).trim(),
        tipo: ['cobro', 'pago', 'ambos'].includes(m.tipo) ? m.tipo : 'ambos',
        activo: m.activo !== false,
        orden: Number(m.orden ?? idx + 1)
      };
    });

  if (rows.length > 0) {
    const { error } = await supabase.from('medios_pago').upsert(rows, { onConflict: 'codigo' });
    if (error) throw error;
  }

  const paraBorrar = (actuales || [])
    .filter((r) => !codigosNuevos.has(r.codigo))
    .map((r) => r.id);
  if (paraBorrar.length > 0) {
    await supabase.from('medios_pago').delete().in('id', paraBorrar);
  }
}
