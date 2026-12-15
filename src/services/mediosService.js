// mediosService.js - Medios de cobro y pago
import { STORAGE_KEY_MEDIOS } from '../config/storage';

export const MEDIOS_DEFAULT = [
  { tipo: 'cobro', nombre: 'Efectivo', activo: true },
  { tipo: 'cobro', nombre: 'Transferencia', activo: true },
  { tipo: 'cobro', nombre: 'Tarjeta', activo: true },
  { tipo: 'pago', nombre: 'Transferencia', activo: true },
  { tipo: 'pago', nombre: 'Efectivo', activo: true }
];

export function normalizarMedio(m) {
  if (!m || typeof m !== 'object') return null;
  return {
    id: m.id || `MED-${Math.random().toString(36).slice(2, 9)}`,
    codigo: m.codigo || m.id || '',
    tipo: ['cobro', 'pago', 'ambos'].includes(m.tipo) ? m.tipo : 'ambos',
    nombre: (m.nombre || '').trim(),
    activo: m.activo !== false
  };
}

export function cargarMedios() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_MEDIOS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(normalizarMedio).filter(Boolean);
      }
    }
  } catch (e) {
    console.error('Error loading medios', e);
  }
  return MEDIOS_DEFAULT.map((m, i) => normalizarMedio({ ...m, id: `MED-${i}` }));
}

export function guardarMedios(lista) {
  try {
    localStorage.setItem(STORAGE_KEY_MEDIOS, JSON.stringify(lista));
  } catch (e) {
    console.error('Error saving medios', e);
  }
}