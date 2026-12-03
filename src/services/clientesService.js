// clientesService.js - Ficha de clientes y helpers de persistencia (localStorage)
// Mantiene el patrón del resto de la app: caché local + (futuro) Supabase.
import { STORAGE_KEY_CLIENTES } from '../config/storage';

export const ESTADOS_CLIENTE = ['activo', 'inactivo'];

export function crearClienteVacio() {
  return {
    id: `CLI-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    nombre: '',
    documento: '',
    email: '',
    telefono: '',
    domicilio: '',
    observaciones: '',
    estado: 'activo',
    fechaAlta: new Date().toISOString().split('T')[0],
    fechaModificacion: new Date().toISOString().split('T')[0]
  };
}

export function normalizarCliente(c) {
  if (!c || typeof c !== 'object') return null;
  return {
    id: c.id || `CLI-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    nombre: (c.nombre || '').trim(),
    documento: c.documento || '',
    email: c.email || '',
    telefono: c.telefono || '',
    domicilio: c.domicilio || '',
    observaciones: c.observaciones || '',
    estado: ESTADOS_CLIENTE.includes(c.estado) ? c.estado : 'activo',
    fechaAlta: c.fechaAlta || new Date().toISOString().split('T')[0],
    fechaModificacion: c.fechaModificacion || new Date().toISOString().split('T')[0]
  };
}

export function cargarClientes() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_CLIENTES);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed.map(normalizarCliente).filter(Boolean);
    }
  } catch (e) {
    console.error('Error loading clientes', e);
  }
  return [];
}

export function guardarClientes(lista) {
  try {
    localStorage.setItem(STORAGE_KEY_CLIENTES, JSON.stringify(lista));
  } catch (e) {
    console.error('Error saving clientes', e);
  }
}

// Deriva clientes únicos a partir de las cotizaciones guardadas (migración suave).
export function clientesDesdeCotizaciones(cotizaciones) {
  const mapa = new Map();
  (cotizaciones || []).forEach((q) => {
    const nombre = (q.cliente || '').trim();
    if (!nombre) return;
    if (!mapa.has(nombre.toLowerCase())) {
      mapa.set(nombre.toLowerCase(), {
        id: `CLI-AUTO-${nombre.toLowerCase().replace(/\s+/g, '-')}`,
        nombre,
        documento: '',
        email: q.emailCliente || '',
        telefono: q.telefonoCliente || '',
        domicilio: '',
        observaciones: 'Generado automáticamente desde cotizaciones.',
        estado: 'activo',
        fechaAlta: q.fechaCotizacion || new Date().toISOString().split('T')[0],
        fechaModificacion: new Date().toISOString().split('T')[0]
      });
    }
  });
  return Array.from(mapa.values());
}

export function buscarCliente(clientes, nombre) {
  if (!nombre) return null;
  const n = nombre.trim().toLowerCase();
  return (clientes || []).find((c) => (c.nombre || '').trim().toLowerCase() === n) || null;
}

/**
 * Resuelve o crea un cliente en el maestro a partir de datos de una venta/cotización.
 * Prioriza coincidencia por `clienteId`, luego por `documento` (si viene) y finalmente por `nombre`.
 */
export function buscarORegistrarCliente(clientes = [], datos = {}) {
  const lista = Array.isArray(clientes) ? clientes : [];
  const nombre = (datos.nombre || datos.cliente || '').trim();
  const doc = (datos.documento || '').trim();
  const idBuscado = datos.clienteId || '';

  let encontrado = null;
  if (idBuscado) {
    encontrado = lista.find((c) => c.id === idBuscado) || null;
  }
  if (!encontrado && doc) {
    encontrado = lista.find((c) => (c.documento || '').trim() === doc) || null;
  }
  if (!encontrado && nombre) {
    encontrado = buscarCliente(lista, nombre);
  }

  if (encontrado) {
    const email = encontrado.email || datos.email || datos.emailCliente || '';
    const telefono = encontrado.telefono || datos.telefono || datos.telefonoCliente || '';
    const documento = encontrado.documento || doc;
    if (email !== encontrado.email || telefono !== encontrado.telefono || documento !== encontrado.documento) {
      const actualizado = {
        ...encontrado,
        email,
        telefono,
        documento,
        fechaModificacion: new Date().toISOString().split('T')[0]
      };
      return {
        clientes: lista.map((c) => (c.id === encontrado.id ? actualizado : c)),
        cliente: actualizado
      };
    }
    return { clientes: lista, cliente: encontrado };
  }

  if (!nombre || nombre.toLowerCase() === 'sin cliente') {
    return { clientes: lista, cliente: null };
  }

  const nuevo = normalizarCliente({
    id: idBuscado || `CLI-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    nombre,
    documento: doc,
    email: datos.email || datos.emailCliente || '',
    telefono: datos.telefono || datos.telefonoCliente || '',
    observaciones: datos.observaciones || 'Registrado automáticamente desde operación.',
    fechaAlta: datos.fechaAlta || new Date().toISOString().split('T')[0]
  });

  return {
    clientes: [...lista, nuevo],
    cliente: nuevo
  };
}
