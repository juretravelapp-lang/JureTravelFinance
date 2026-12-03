// tiposServicioService.js - Catálogo de tipos de servicio turístico
import { STORAGE_KEY_TIPOS_SERVICIO } from '../config/storage';

export const TIPOS_SERVICIO_DEFAULT = [
  { codigo: 'aereo', nombre: 'Aéreo', orden: 1, activo: true },
  { codigo: 'hotel', nombre: 'Hotel', orden: 2, activo: true },
  { codigo: 'asistencia', nombre: 'Asistencia al viajero', orden: 3, activo: true },
  { codigo: 'traslado', nombre: 'Traslado', orden: 4, activo: true },
  { codigo: 'excursion', nombre: 'Excursión', orden: 5, activo: true },
  { codigo: 'otro', nombre: 'Otro', orden: 6, activo: true }
];

export function normalizarTipo(t) {
  if (!t || typeof t !== 'object') return null;
  return {
    id: t.id || `TS-${t.codigo || Math.random().toString(36).slice(2, 8)}`,
    codigo: (t.codigo || '').trim().toLowerCase(),
    nombre: (t.nombre || '').trim(),
    orden: Number.isFinite(t.orden) ? t.orden : 0,
    activo: t.activo !== false
  };
}

export function cargarTiposServicio() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_TIPOS_SERVICIO);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(normalizarTipo).filter(Boolean);
      }
    }
  } catch (e) {
    console.error('Error loading tipos servicio', e);
  }
  return TIPOS_SERVICIO_DEFAULT.map((t, i) => normalizarTipo({ ...t, id: `TS-${t.codigo}` }));
}

export function guardarTiposServicio(lista) {
  try {
    localStorage.setItem(STORAGE_KEY_TIPOS_SERVICIO, JSON.stringify(lista));
  } catch (e) {
    console.error('Error saving tipos servicio', e);
  }
}