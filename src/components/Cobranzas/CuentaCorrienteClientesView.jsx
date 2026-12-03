// CuentaCorrienteClientesView.jsx - Cuenta corriente por cliente
import React, { useState, useMemo } from 'react';
import { Wallet, Search } from 'lucide-react';
import { ccCliente } from '../../services/cuentaCorrienteService';
import { formatearNumero } from '../../services/configGeneralService';

export default function CuentaCorrienteClientesView({ clientes, cotizaciones, pagosClientes }) {
  const [seleccionado, setSeleccionado] = useState(clientes && clientes.length ? clientes[0].nombre : '');
  const [busqueda, setBusqueda] = useState('');

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return clientes || [];
    return (clientes || []).filter((c) => (c.nombre || '').toLowerCase().includes(q));
  }, [clientes, busqueda]);

  const data = useMemo(() => ccCliente({ cliente: seleccionado, cotizaciones, pagosClientes }), [seleccionado, cotizaciones, pagosClientes]);

  return (
    <div style={{ padding: '20px' }}>
      <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Wallet size={20} /> Cuenta corriente de clientes
      </h2>

      <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Search size={16} />
          <input type="text" placeholder="Buscar cliente…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </div>
        <select value={seleccionado} onChange={(e) => setSeleccionado(e.target.value)} style={{ minWidth: '220px' }}>
          {filtrados.map((c) => (
            <option key={c.id} value={c.nombre}>{c.nombre}</option>
          ))}
          {/* clientes derivados de cotizaciones no registrados */}
          {Array.from(new Set((cotizaciones || []).map((q) => q.cliente).filter(Boolean)))
            .filter((n) => !(clientes || []).some((c) => c.nombre === n))
            .map((n) => (
              <option key={`auto-${n}`} value={n}>{n} (sin ficha)</option>
            ))}
        </select>
      </div>

      <div style={{ display: 'flex', gap: '16px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <div className="card" style={{ padding: '12px', minWidth: '160px' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Total vendido</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{formatearNumero(data.totales.totalVenta)}</div>
        </div>
        <div className="card" style={{ padding: '12px', minWidth: '160px' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Cobrado</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{formatearNumero(data.totales.cobrado)}</div>
        </div>
        <div className="card" style={{ padding: '12px', minWidth: '160px' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Saldo pendiente</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700, color: data.totales.saldo > 0 ? 'var(--danger)' : 'inherit' }}>{formatearNumero(data.totales.saldo)}</div>
        </div>
        <div className="card" style={{ padding: '12px', minWidth: '160px' }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Cuotas vencidas</div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>{data.vencidas}</div>
        </div>
      </div>

      <table className="table" style={{ width: '100%' }}>
        <thead>
          <tr>
            <th>Venta / Destino</th>
            <th>Fecha venta</th>
            <th>Vencimiento cobro</th>
            <th>Estado</th>
            <th>Total</th>
            <th>Cobrado</th>
            <th>Saldo</th>
          </tr>
        </thead>
        <tbody>
          {data.movimientos.length === 0 && (
            <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Sin ventas para este cliente.</td></tr>
          )}
          {data.movimientos.map((m) => (
            <tr key={m.ventaId}>
              <td>{m.destino || m.ventaId}</td>
              <td>{m.fecha}</td>
              <td>{m.fechaCobro}</td>
              <td>{m.estado}</td>
              <td>{formatearNumero(m.totalVenta)}</td>
              <td>{formatearNumero(m.cobrado)}</td>
              <td style={{ color: m.saldo > 0 ? 'var(--danger)' : 'inherit', fontWeight: 600 }}>{formatearNumero(m.saldo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}