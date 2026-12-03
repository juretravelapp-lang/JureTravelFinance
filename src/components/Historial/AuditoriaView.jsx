// AuditoriaView.jsx - Historial de operaciones relevantes
import React, { useState, useMemo } from 'react';
import { ShieldCheck, Search } from 'lucide-react';
import { cargarAuditoria } from '../../services/auditoriaService';
import { formatearNumero } from '../../services/configGeneralService';

export default function AuditoriaView() {
  const [lista] = useState(cargarAuditoria());
  const [busqueda, setBusqueda] = useState('');

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return lista;
    return lista.filter((a) =>
      (a.tabla || '').toLowerCase().includes(q) ||
      (a.accion || '').toLowerCase().includes(q) ||
      (a.motivo || '').toLowerCase().includes(q)
    );
  }, [lista, busqueda]);

  return (
    <div style={{ padding: '20px' }}>
      <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
        <ShieldCheck size={20} /> Auditoría e historial de cambios
      </h2>
      <div style={{ marginBottom: '12px', display: 'flex', gap: '8px', alignItems: 'center' }}>
        <Search size={16} />
        <input type="text" placeholder="Filtrar por tabla, acción o motivo…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} style={{ flex: 1, padding: '6px 10px' }} />
      </div>

      <table className="table" style={{ width: '100%' }}>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Tabla</th>
            <th>Acción</th>
            <th>Usuario</th>
            <th>Motivo</th>
          </tr>
        </thead>
        <tbody>
          {filtrados.length === 0 && (
            <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Sin registros de auditoría.</td></tr>
          )}
          {filtrados.map((a) => (
            <tr key={a.id}>
              <td>{a.fecha}</td>
              <td>{a.tabla}</td>
              <td>{a.accion}</td>
              <td>{a.usuario || '—'}</td>
              <td>{a.motivo || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}