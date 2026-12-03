// CuentaCorrienteProveedoresView.jsx - Cuenta corriente por proveedor
import React, { useState, useMemo } from 'react';
import { Building2, Search } from 'lucide-react';
import { ccProveedor } from '../../services/cuentaCorrienteService';
import { formatearNumero } from '../../services/configGeneralService';

export default function CuentaCorrienteProveedoresView({ operadores, cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales }) {
  const [seleccionado, setSeleccionado] = useState(operadores && operadores.length ? operadores[0].nombre : '');
  const [busqueda, setBusqueda] = useState('');

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return operadores || [];
    return (operadores || []).filter((o) => (o.nombre || '').toLowerCase().includes(q));
  }, [operadores, busqueda]);

  const data = useMemo(
    () => ccProveedor({ proveedor: seleccionado, cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales }),
    [seleccionado, cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales]
  );

  return (
    <div style={{ padding: '20px' }}>
      <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Building2 size={20} /> Cuenta corriente de proveedores
      </h2>

      <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Search size={16} />
          <input type="text" placeholder="Buscar proveedor…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>
        <select value={seleccionado} onChange={(e) => setSeleccionado(e.target.value)} style={{ minWidth: '220px' }}>
          {filtrados.map((o) => (
            <option key={o.id} value={o.nombre}>{o.nombre}</option>
          ))}
        </select>
      </div>

      <div style={{ display: 'flex', gap: '16px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <div className="card" style={{ padding: '12px', minWidth: '160px' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Obligado</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{formatearNumero(data.totales.importe)}</div>
        </div>
        <div className="card" style={{ padding: '12px', minWidth: '160px' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Pagado</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{formatearNumero(data.totales.pagado)}</div>
        </div>
        <div className="card" style={{ padding: '12px', minWidth: '160px' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Saldo pendiente</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700, color: data.totales.saldo > 0 ? 'var(--danger)' : 'inherit' }}>{formatearNumero(data.totales.saldo)}</div>
        </div>
        <div className="card" style={{ padding: '12px', minWidth: '160px' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Vencidas</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{data.vencidas}</div>
        </div>
      </div>

      <table className="table" style={{ width: '100%' }}>
        <thead>
          <tr>
            <th>Concepto / Cliente</th>
            <th>Vencimiento</th>
            <th>Estado</th>
            <th>Obligado</th>
            <th>Pagado</th>
            <th>Saldo</th>
          </tr>
        </thead>
        <tbody>
          {data.movimientos.length === 0 && (
            <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Sin obligaciones para este proveedor.</td></tr>
          )}
          {data.movimientos.map((m) => (
            <tr key={m.id}>
              <td>{m.concepto}</td>
              <td>{m.fechaVencimiento}</td>
              <td>{m.estado}</td>
              <td>{formatearNumero(m.importe)}</td>
              <td>{formatearNumero(m.pagado)}</td>
              <td style={{ color: m.saldo > 0 ? 'var(--danger)' : 'inherit', fontWeight: 600 }}>{formatearNumero(m.saldo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}