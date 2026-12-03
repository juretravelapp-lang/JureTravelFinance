// planCobroService.js - Plan de cobros con cuotas variables (cliente)
import { STORAGE_KEY_PLANES_COBRO } from '../config/storage';

export function crearPlanVacio(ventaId, totalVenta, moneda = 'USD') {
  return {
    id: `PLAN-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    ventaId,
    totalVenta: Number(totalVenta) || 0,
    moneda: moneda || 'USD',
    cuotas: [],
    created: new Date().toISOString()
  };
}

export function crearCuota({ importe, fecha, numero }) {
  return {
    id: `CUO-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    numero: numero || 1,
    importe: Number(importe) || 0,
    importeOriginal: Number(importe) || 0,
    fechaPactada: fecha,
    fechaOriginal: fecha,
    fechaVencimiento: fecha,
    estado: 'pendiente',
    importeCobrado: 0,
    saldoPendiente: Number(importe) || 0,
    cuotaOriginalId: null,
    motivo: ''
  };
}

export function cargarPlanes() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_PLANES_COBRO);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.error('Error loading planes cobro', e);
  }
  return [];
}

export function guardarPlanes(lista) {
  try {
    localStorage.setItem(STORAGE_KEY_PLANES_COBRO, JSON.stringify(lista));
  } catch (e) {
    console.error('Error saving planes cobro', e);
  }
}

export function planDeVenta(planes, ventaId) {
  return (planes || []).find((p) => p.ventaId === ventaId) || null;
}

// Recalcula importeCobrado/saldo/estado de cada cuota a partir de los cobros aplicados.
// cobrosAplicados: array de { cuotaId, monto }
export function recalcularCuotas(cuotas, cobrosAplicados) {
  const porCuota = {};
  (cobrosAplicados || []).forEach((a) => {
    porCuota[a.cuotaId] = (porCuota[a.cuotaId] || 0) + (Number(a.monto) || 0);
  });
  return (cuotas || []).map((c) => {
    const cobrado = porCuota[c.id] || 0;
    const saldo = Math.max(0, (Number(c.importe) || 0) - cobrado);
    let estado = c.estado;
    if (estado !== 'cancelada' && estado !== 'dividida' && estado !== 'reprogramada') {
      if (saldo <= 0 && (Number(c.importe) || 0) > 0) estado = 'pagada';
      else if (cobrado > 0) estado = 'parcial';
      else if (c.fechaVencimiento && c.fechaVencimiento < new Date().toISOString().split('T')[0]) estado = 'vencida';
      else estado = 'pendiente';
    }
    return { ...c, importeCobrado: cobrado, saldoPendiente: saldo, estado };
  });
}

// Aplicaciones de cobro por cuota derivadas de pagosClientes que tengan cuotaId.
export function aplicacionesDesdePagos(pagosClientes, ventaId) {
  return (pagosClientes || [])
    .filter((p) => p.ventaId === ventaId && p.cuotaId)
    .map((p) => ({ cuotaId: p.cuotaId, monto: Number(p.monto) || 0 }));
}

export function validarCobertura(cuotas, totalVenta) {
  const suma = (cuotas || []).reduce((s, c) => s + (Number(c.importe) || 0), 0);
  const diff = Math.round((suma - (Number(totalVenta) || 0)) * 100) / 100;
  return { suma, diff, cubre: Math.abs(diff) < 0.01 };
}

// Reprogramar fecha de una cuota (conserva fechaOriginal)
export function reprogramarCuota(cuota, nuevaFecha, motivo) {
  return {
    ...cuota,
    fechaOriginal: cuota.fechaOriginal || cuota.fechaPactada,
    fechaPactada: nuevaFecha,
    fechaVencimiento: nuevaFecha,
    estado: 'reprogramada',
    motivo: motivo || cuota.motivo
  };
}

// Dividir una cuota en partes (nuevas cuotas vinculadas a la original)
export function dividirCuota(cuota, partes) {
  // partes: [{importe, fecha}]
  const nuevas = partes.map((p, i) =>
    crearCuota({ importe: p.importe, fecha: p.fecha, numero: cuota.numero })
  ).map((c) => ({ ...c, cuotaOriginalId: cuota.id }));
  // marcar original como dividida
  const original = { ...cuota, estado: 'dividida', motivo: 'Dividida en ' + partes.length + ' partes' };
  return { original, nuevas };
}