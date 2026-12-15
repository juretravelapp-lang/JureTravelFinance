// auditoriaService.js - Registro de operaciones relevantes (append-only)
import { STORAGE_KEY_AUDITORIA } from '../config/storage';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { registrarAuditoriaDB } from './sistemaSupabaseService';

export function cargarAuditoria() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_AUDITORIA);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.error('Error loading auditoria', e);
  }
  return [];
}

export function guardarAuditoria(lista) {
  try {
    localStorage.setItem(STORAGE_KEY_AUDITORIA, JSON.stringify(lista));
  } catch (e) {
    console.error('Error saving auditoria', e);
  }
}

export function registrarAuditoria(lista, { tabla, registroId, accion, usuario, datosAnteriores, datosNuevos, motivo }) {
  const entrada = {
    id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    tabla: tabla || '',
    registroId: registroId || null,
    accion: accion || 'modificar',
    usuario: usuario || 'sistema',
    fecha: new Date().toISOString(),
    datosAnteriores: datosAnteriores || null,
    datosNuevos: datosNuevos || null,
    motivo: motivo || ''
  };
  const siguiente = [entrada, ...(lista || [])].slice(0, 2000);
  guardarAuditoria(siguiente);
  if (isSupabaseConfigured) {
    registrarAuditoriaDB(entrada).catch((err) => {
      console.warn('Error registrando auditoría en Supabase:', err?.message || err);
    });
  }
  return siguiente;
}