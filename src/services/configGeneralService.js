// configGeneralService.js - Configuración general de la agencia
import { STORAGE_KEY_CONFIG_GENERAL } from '../config/storage';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import { guardarConfigGeneralDB } from './sistemaSupabaseService';

export const CONFIG_GENERAL_DEFAULT = {
  nombreAgencia: 'JureTravel',
  monedaDefault: 'USD',
  zonaHoraria: 'America/Argentina/Tucuman',
  formatoFecha: 'DD/MM/YYYY',
  formatoNumero: '#,##0.00',
  anticipacionAlertasDias: 3,
  porcentajeAnticipoSugerido: 30,
  reglaDiasHabiles: 'mantener'
};

export function cargarConfigGeneral() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_CONFIG_GENERAL);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        return { ...CONFIG_GENERAL_DEFAULT, ...parsed };
      }
    }
  } catch (e) {
    console.error('Error loading config general', e);
  }
  return { ...CONFIG_GENERAL_DEFAULT };
}

export function guardarConfigGeneral(cfg, { syncDb = true } = {}) {
  try {
    localStorage.setItem(STORAGE_KEY_CONFIG_GENERAL, JSON.stringify(cfg));
    if (syncDb && isSupabaseConfigured) {
      guardarConfigGeneralDB(cfg).catch((err) => {
        console.warn('Error guardando config general en Supabase:', err?.message || err);
      });
    }
  } catch (e) {
    console.error('Error saving config general', e);
  }
}

export function formatearFecha(iso, formato = 'DD/MM/YYYY') {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  if (formato === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
  if (formato === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
  return `${dd}/${mm}/${yyyy}`;
}

export function formatearNumero(n, formato = '#,##0.00') {
  const num = Number(n) || 0;
  return num.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}