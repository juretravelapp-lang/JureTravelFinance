// sistemaSupabaseService.js - Persistencia en Supabase de Conciliaciones, Auditoría y Configuración General
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { esUUID } from './viajesSupabaseService';

export async function listarConciliacionesDB() {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('conciliaciones_caja')
    .select('*, cajas(codigo, nombre, moneda)')
    .order('fecha', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((c) => ({
    id: c.id,
    cajaId: c.cajas?.codigo || c.caja_id || '',
    cajaNombre: c.cajas?.nombre || '',
    cajaDbId: c.caja_id || null,
    fecha: c.fecha || '',
    moneda: c.cajas?.moneda || 'USD',
    saldoSistema: Number(c.saldo_sistema) || 0,
    saldoCalculado: Number(c.saldo_sistema) || 0,
    saldoReal: Number(c.saldo_real) || 0,
    diferencia: Number(c.diferencia) || 0,
    observacion: c.observacion || '',
    usuario: c.usuario || 'Operador'
  }));
}

export async function registrarConciliacionDB(conciliacion, cajas = []) {
  if (!isSupabaseConfigured || !supabase || !conciliacion) return conciliacion;
  const matchCaja = (cajas || []).find(
    (c) => c.dbId === conciliacion.cajaId || c.id === conciliacion.cajaId || c.codigo === conciliacion.cajaId
  );
  const cajaDbId = matchCaja?.dbId && esUUID(matchCaja.dbId)
    ? matchCaja.dbId
    : (esUUID(conciliacion.cajaDbId) ? conciliacion.cajaDbId : null);
  if (!cajaDbId) return conciliacion;

  const { data, error } = await supabase
    .from('conciliaciones_caja')
    .insert({
      caja_id: cajaDbId,
      fecha: conciliacion.fecha || new Date().toISOString().split('T')[0],
      saldo_sistema: Number(conciliacion.saldoSistema ?? conciliacion.saldoCalculado) || 0,
      saldo_real: Number(conciliacion.saldoReal) || 0,
      diferencia: Number(conciliacion.diferencia) || 0,
      observacion: conciliacion.observacion || '',
      usuario: conciliacion.usuario || 'Operador'
    })
    .select()
    .single();
  if (error) throw error;
  return { ...conciliacion, id: data.id };
}

export async function listarAuditoriaDB(limit = 500) {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('auditoria_eventos')
    .select('*')
    .order('fecha', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).map((a) => ({
    id: a.id,
    tabla: a.tabla || '',
    registroId: a.registro_id || null,
    accion: a.accion || 'modificar',
    usuario: a.usuario || 'sistema',
    fecha: a.fecha || a.created_at,
    datosAnteriores: a.datos_anteriores || null,
    datosNuevos: a.datos_nuevos || null,
    motivo: a.motivo || ''
  }));
}

export async function registrarAuditoriaDB(entrada) {
  if (!isSupabaseConfigured || !supabase || !entrada) return;
  const { error } = await supabase.from('auditoria_eventos').insert({
    tabla: entrada.tabla || '',
    registro_id: entrada.registroId ? String(entrada.registroId) : null,
    accion: entrada.accion || 'modificar',
    usuario: entrada.usuario || 'sistema',
    fecha: entrada.fecha || new Date().toISOString(),
    datos_anteriores: entrada.datosAnteriores || null,
    datos_nuevos: entrada.datosNuevos || null,
    motivo: entrada.motivo || ''
  });
  if (error) throw error;
}

export async function obtenerConfigGeneralDB() {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data, error } = await supabase
    .from('config_general')
    .select('*')
    .eq('id', 'default')
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    nombreAgencia: data.nombre_agencia || 'JureTravel',
    monedaDefault: 'USD',
    zonaHoraria: data.zona_horaria || 'America/Argentina/Tucuman',
    formatoFecha: data.formato_fecha || 'DD/MM/YYYY',
    formatoNumero: data.formato_numero || '#,##0.00',
    anticipacionAlertasDias: Number(data.anticipacion_alertas_dias) || 3,
    porcentajeAnticipoSugerido: Number(data.porcentaje_anticipo_sugerido) || 30,
    reglaDiasHabiles: data.regla_dias_habiles || 'mantener'
  };
}

export async function guardarConfigGeneralDB(cfg) {
  if (!isSupabaseConfigured || !supabase || !cfg) return;
  const { error } = await supabase.from('config_general').upsert(
    {
      id: 'default',
      nombre_agencia: cfg.nombreAgencia || 'JureTravel',
      moneda_default: 'USD',
      zona_horaria: cfg.zonaHoraria || 'America/Argentina/Tucuman',
      formato_fecha: cfg.formatoFecha || 'DD/MM/YYYY',
      formato_numero: cfg.formatoNumero || '#,##0.00',
      anticipacion_alertas_dias: Number(cfg.anticipacionAlertasDias) || 3,
      porcentaje_anticipo_sugerido: Number(cfg.porcentajeAnticipoSugerido) || 30,
      regla_dias_habiles: cfg.reglaDiasHabiles || 'mantener'
    },
    { onConflict: 'id' }
  );
  if (error) throw error;
}
