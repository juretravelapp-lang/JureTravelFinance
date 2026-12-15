// planCobroService.js - Plan de cobros con cuotas variables (cliente)
import { STORAGE_KEY_PLANES_COBRO } from '../config/storage';

export function generarCodigoTicket(quoteId = '') {
  const id = String(quoteId || '').trim();
  if (id.startsWith('TK-')) return id;
  if (id.startsWith('COT-')) return `TK-${id.slice(4)}`;
  const anio = new Date().getFullYear();
  return `TK-${anio}-${Math.floor(100 + Math.random() * 900)}`;
}

export function crearPlanVacio(ventaId, totalVenta, moneda = 'USD', extras = {}) {
  return {
    id: `PLAN-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    ventaId,
    clienteId: extras.clienteId || '',
    codigoTicket: extras.codigoTicket || generarCodigoTicket(ventaId),
    clienteNombre: extras.clienteNombre || '',
    destino: extras.destino || '',
    notas: extras.notas || '',
    totalVenta: Number(totalVenta) || 0,
    moneda: moneda || 'USD',
    cuotas: [],
    created: new Date().toISOString()
  };
}

export function crearCuota({ importe, fecha, numero, concepto = '', observacion = '' }) {
  return {
    id: `CUO-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    numero: numero || 1,
    concepto: concepto || '',
    observacion: observacion || '',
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

/** Genera `cantidad` cuotas iguales repartiendo el redondeo en la última cuota. */
export function generarCuotasIguales({
  totalVenta,
  cantidad = 2,
  fechaInicio,
  frecuenciaDias = 30
}) {
  const n = Math.max(1, Math.min(36, Math.floor(Number(cantidad) || 1)));
  const total = Math.round((Number(totalVenta) || 0) * 100) / 100;
  const baseDate = fechaInicio || new Date().toISOString().split('T')[0];
  const [anio, mm, dd] = baseDate.split('-').map(Number);

  const cuotaBase = Math.floor((total / n) * 100) / 100;
  const cuotas = [];
  let acumulado = 0;

  for (let i = 0; i < n; i++) {
    const imp = i === n - 1
      ? Math.round((total - acumulado) * 100) / 100
      : cuotaBase;
    acumulado = Math.round((acumulado + imp) * 100) / 100;

    const d = new Date(anio, mm - 1, dd + i * (Number(frecuenciaDias) || 30));
    const fechaISO = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    cuotas.push(
      crearCuota({
        importe: imp,
        fecha: fechaISO,
        numero: i + 1,
        concepto: i === 0 && n > 1 ? 'Cuota 1 / Seña' : `Cuota ${i + 1}`
      })
    );
  }
  return cuotas;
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
    if (estado !== 'cancelada' && estado !== 'dividida') {
      const hoy = new Date().toISOString().split('T')[0];
      if (saldo <= 0 && (Number(c.importe) || 0) > 0) estado = 'pagada';
      else if (cobrado > 0) estado = 'parcial';
      else if (c.fechaVencimiento && c.fechaVencimiento < hoy) estado = 'vencida';
      else if (estado !== 'reprogramada') estado = 'pendiente';
    }
    return { ...c, importeCobrado: cobrado, saldoPendiente: saldo, estado };
  });
}

// Aplicaciones de cobro por cuota derivadas de pagosClientes que tengan cuotaId.
export function aplicacionesDesdePagos(pagosClientes, ventaId) {
  const apps = [];
  (pagosClientes || []).forEach((p) => {
    if (!p) return;
    const pVentaId = p.ventaId || p.cotizacionId || '';
    if (pVentaId === ventaId && p.cuotaId) {
      const montoImputado = Number(p.equivalente) > 0 ? Number(p.equivalente) : (Number(p.monto) || 0);
      apps.push({ cuotaId: p.cuotaId, monto: montoImputado });
      return;
    }
    if (Array.isArray(p.aplicaciones)) {
      p.aplicaciones.forEach((a) => {
        const aVentaId = a?.ventaId || a?.cotizacionId || pVentaId;
        if (aVentaId === ventaId && a?.cuotaId) {
          const montoImputado = Number(a.equivalente) > 0 ? Number(a.equivalente) : (Number(a.monto) || 0);
          apps.push({ cuotaId: a.cuotaId, monto: montoImputado });
        }
      });
    }
  });
  return apps;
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