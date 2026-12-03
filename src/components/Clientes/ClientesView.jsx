// ClientesView.jsx - Ficha y listado de clientes
import React, { useState, useMemo } from 'react';
import { Users, Plus, Search, Edit2, Trash2, Save, X } from 'lucide-react';
import { crearClienteVacio, normalizarCliente, guardarClientes, buscarCliente } from '../../services/clientesService';

export default function ClientesView({ clientes, setCotizaciones, onPersistClientes, cotizaciones }) {
  const [lista, setLista] = useState(clientes || []);
  const [busqueda, setBusqueda] = useState('');
  const [editando, setEditando] = useState(null); // cliente en edición
  const [nuevo, setNuevo] = useState(null);

  // Sincronizar con prop
  React.useEffect(() => { setLista(clientes || []); }, [clientes]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return lista;
    return lista.filter((c) =>
      (c.nombre || '').toLowerCase().includes(q) ||
      (c.documento || '').toLowerCase().includes(q) ||
      (c.email || '').toLowerCase().includes(q) ||
      (c.telefono || '').toLowerCase().includes(q)
    );
  }, [lista, busqueda]);

  const persistir = (nuevaLista) => {
    setLista(nuevaLista);
    guardarClientes(nuevaLista);
    if (onPersistClientes) onPersistClientes(nuevaLista);
  };

  const guardarEdicion = () => {
    if (!editando) return;
    const norm = normalizarCliente(editando);
    if (!norm.nombre) return;
    const existe = lista.some((c) => c.id === norm.id);
    const nuevaLista = existe
      ? lista.map((c) => (c.id === norm.id ? norm : c))
      : [norm, ...lista];
    persistir(nuevaLista);
    setEditando(null);
  };

  const eliminar = (id) => {
    if (!window.confirm('¿Eliminar este cliente?')) return;
    persistir(lista.filter((c) => c.id !== id));
  };

  const iniciarNuevo = () => {
    setNuevo(crearClienteVacio());
    setEditando(null);
  };

  const ventasPorCliente = (nombre) =>
    (cotizaciones || []).filter((q) => (q.cliente || '').trim() === (nombre || '').trim()).length;

  return (
    <div style={{ padding: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Users size={20} /> Clientes
        </h2>
        <button className="btn btn-primary" onClick={iniciarNuevo}>
          <Plus size={16} /> Nuevo cliente
        </button>
      </div>

      <div style={{ marginBottom: '12px', display: 'flex', gap: '8px', alignItems: 'center' }}>
        <Search size={16} />
        <input
          type="text"
          placeholder="Buscar por nombre, documento, email o teléfono…"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          style={{ flex: 1, padding: '6px 10px' }}
        />
      </div>

      {(nuevo || editando) && (
        <div className="modal-backdrop" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="modal" style={{ background: 'var(--bg-card)', padding: '20px', borderRadius: '8px', width: '480px', maxWidth: '95vw' }}>
            <h3 style={{ marginTop: 0 }}>{editando ? 'Editar cliente' : 'Nuevo cliente'}</h3>
            {(() => {
              const c = editando || nuevo;
              const setC = editando ? setEditando : setNuevo;
              return (
                <>
                  <label>Nombre / Razón social</label>
                  <input type="text" value={c.nombre} onChange={(e) => setC({ ...c, nombre: e.target.value })} style={{ width: '100%', marginBottom: '8px' }} />
                  <label>Documento</label>
                  <input type="text" value={c.documento} onChange={(e) => setC({ ...c, documento: e.target.value })} style={{ width: '100%', marginBottom: '8px' }} />
                  <label>Email</label>
                  <input type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} style={{ width: '100%', marginBottom: '8px' }} />
                  <label>Teléfono</label>
                  <input type="text" value={c.telefono} onChange={(e) => setC({ ...c, telefono: e.target.value })} style={{ width: '100%', marginBottom: '8px' }} />
                  <label>Domicilio</label>
                  <input type="text" value={c.domicilio} onChange={(e) => setC({ ...c, domicilio: e.target.value })} style={{ width: '100%', marginBottom: '8px' }} />
                  <label>Estado</label>
                  <select value={c.estado} onChange={(e) => setC({ ...c, estado: e.target.value })} style={{ width: '100%', marginBottom: '8px' }}>
                    <option value="activo">Activo</option>
                    <option value="inactivo">Inactivo</option>
                  </select>
                  <label>Observaciones</label>
                  <textarea value={c.observaciones} onChange={(e) => setC({ ...c, observaciones: e.target.value })} style={{ width: '100%', marginBottom: '12px' }} rows={3} />
                  <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                    <button className="btn btn-secondary" onClick={() => { setEditando(null); setNuevo(null); }}><X size={14} /> Cancelar</button>
                    <button className="btn btn-primary" onClick={() => { if (editando) guardarEdicion(); else { const norm = normalizarCliente(nuevo); if (norm.nombre) { persistir([norm, ...lista]); setNuevo(null); } } }}><Save size={14} /> Guardar</button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      <table className="table" style={{ width: '100%' }}>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Documento</th>
            <th>Email / Teléfono</th>
            <th>Ventas</th>
            <th>Estado</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {filtrados.length === 0 && (
            <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Sin clientes.</td></tr>
          )}
          {filtrados.map((c) => (
            <tr key={c.id}>
              <td>{c.nombre}</td>
              <td>{c.documento || '—'}</td>
              <td>{c.email || c.telefono || '—'}</td>
              <td>{ventasPorCliente(c.nombre)}</td>
              <td><span className={`badge ${c.estado === 'activo' ? 'badge-success' : ''}`}>{c.estado}</span></td>
              <td style={{ whiteSpace: 'nowrap' }}>
                <button className="btn btn-sm" onClick={() => setEditando(c)} title="Editar"><Edit2 size={14} /></button>
                <button className="btn btn-sm btn-danger" onClick={() => eliminar(c.id)} title="Eliminar"><Trash2 size={14} /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}