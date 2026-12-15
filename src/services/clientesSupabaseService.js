// clientesSupabaseService.js - CRUD de Clientes en Supabase con fallback automático a localStorage
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import {
  cargarClientes,
  guardarClientes,
  normalizarCliente,
  normalizarDni,
  calcularEdad,
  existeClienteConDni
} from './clientesService';

function rowToCliente(row) {
  if (!row) return null;
  const fechaNacimiento = row.fecha_nacimiento || '';
  return normalizarCliente({
    id: row.id,
    codigoLegacy: row.codigo_legacy || '',
    nombrePila: row.nombre_pila || '',
    apellido: row.apellido || '',
    nombre: row.nombre || `${row.nombre_pila || ''} ${row.apellido || ''}`.trim(),
    documento: row.documento || '',
    fechaNacimiento,
    edad: calcularEdad(fechaNacimiento),
    email: row.email || '',
    telefono: row.telefono || '',
    domicilio: row.domicilio || '',
    observaciones: row.observaciones || '',
    estado: row.estado || 'activo',
    fechaAlta: row.created_at ? String(row.created_at).slice(0, 10) : '',
    fechaModificacion: row.updated_at ? String(row.updated_at).slice(0, 10) : ''
  });
}

function clienteToRow(cliente) {
  const norm = normalizarCliente(cliente);
  if (!norm) return null;
  return {
    nombre_pila: norm.nombrePila || norm.nombre || 'Sin nombre',
    apellido: norm.apellido || '',
    documento: norm.documento || '',
    fecha_nacimiento: norm.fechaNacimiento || null,
    email: norm.email || '',
    telefono: norm.telefono || '',
    domicilio: norm.domicilio || '',
    observaciones: norm.observaciones || '',
    estado: norm.estado || 'activo'
  };
}

export async function listarClientesDB() {
  if (!isSupabaseConfigured || !supabase) {
    return cargarClientes();
  }
  const { data, error } = await supabase
    .from('clientes')
    .select('*')
    .order('apellido', { ascending: true })
    .order('nombre_pila', { ascending: true });
  if (error) throw error;
  return (data || []).map(rowToCliente).filter(Boolean);
}

export async function buscarClientesDB(termino = '') {
  const q = String(termino || '').trim();
  if (!isSupabaseConfigured || !supabase) {
    const todos = cargarClientes();
    if (!q) return todos;
    const low = q.toLowerCase();
    const dniQ = normalizarDni(q);
    return todos.filter((c) => {
      const matchNombre = `${c.nombre || ''} ${c.nombrePila || ''} ${c.apellido || ''}`.toLowerCase().includes(low);
      const matchDni = dniQ ? normalizarDni(c.documento).includes(dniQ) : false;
      return matchNombre || matchDni;
    });
  }
  let query = supabase.from('clientes').select('*');
  if (q) {
    const dniQ = normalizarDni(q);
    query = dniQ
      ? query.or(`nombre.ilike.%${q}%,documento_normalizado.ilike.%${dniQ}%`)
      : query.ilike('nombre', `%${q}%`);
  }
  const { data, error } = await query.order('apellido', { ascending: true });
  if (error) throw error;
  return (data || []).map(rowToCliente).filter(Boolean);
}

export async function crearClienteDB(cliente) {
  const payload = clienteToRow(cliente);
  if (!payload) throw new Error('Datos de cliente inválidos');

  if (!isSupabaseConfigured || !supabase) {
    const lista = cargarClientes();
    const dup = existeClienteConDni(lista, payload.documento);
    if (dup) throw new Error(`Ya existe un cliente con el DNI ${payload.documento}`);
    const nuevo = normalizarCliente(cliente);
    const next = [...lista, nuevo];
    guardarClientes(next);
    return nuevo;
  }

  const { data, error } = await supabase
    .from('clientes')
    .insert(payload)
    .select()
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error(`Ya existe un cliente registrado con el DNI ${payload.documento}.`);
    }
    throw error;
  }
  return rowToCliente(data);
}

export async function actualizarClienteDB(id, cambios) {
  const payload = clienteToRow(cambios);
  if (!id || !payload) throw new Error('ID o datos inválidos para actualizar cliente');

  if (!isSupabaseConfigured || !supabase) {
    const lista = cargarClientes();
    const dup = existeClienteConDni(lista, payload.documento, id);
    if (dup) throw new Error(`Ya existe otro cliente con el DNI ${payload.documento}`);
    const actualizado = normalizarCliente({ ...cambios, id });
    const next = lista.map((c) => (c.id === id ? actualizado : c));
    guardarClientes(next);
    return actualizado;
  }

  const { data, error } = await supabase
    .from('clientes')
    .update(payload)
    .eq('id', id)
    .select()
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error(`Ya existe otro cliente registrado con el DNI ${payload.documento}.`);
    }
    throw error;
  }
  return rowToCliente(data);
}

export async function eliminarClienteDB(id) {
  if (!id) return;
  if (!isSupabaseConfigured || !supabase) {
    const lista = cargarClientes();
    guardarClientes(lista.filter((c) => c.id !== id));
    return;
  }
  const { error } = await supabase.from('clientes').delete().eq('id', id);
  if (error) throw error;
}
