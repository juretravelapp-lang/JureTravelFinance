// ReportesView.jsx - Reportes básicos con exportación CSV
import React, { useState } from 'react';
import { FileText, Download } from 'lucide-react';
import { construirAgendaPagos } from '../../services/calendarioService';
import { ccCliente, ccProveedor } from '../../services/cuentaCorrienteService';
import { formatearNumero } from '../../services/configGeneralService';

function descargarCSV(nombre, filas) {
  if (!filas || filas.length === 0) return;
  const encabezado = Object.keys(filas[0]);
  const csv = [encabezado.join(';')]
    .concat(filas.map((f) => encabezado.map((k) => `"${String(f[k] ?? '').replace(/"/g, '""')}"`).join(';')))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.click();
  URL.revokeObjectURL(url);
}

export default function ReportesView({ cotizaciones, clientes, operadores, pagosClientes, pagosTTOO, pagosTTOOManuales, configMensual }) {
  const [reporte, setReporte] = useState('cobros');

  const exportar = () => {
    if (reporte === 'cobros') {
      const filas = (pagosClientes || []).map((p) => ({
        fecha: p.fecha, cliente: p.cliente, ventaId: p.ventaId, importe: p.monto, moneda: p.moneda, medio: p.medio, concepto: p.concepto
      }));
      descargarCSV('cobros_clientes.csv', filas);
    } else if (reporte === 'pagos') {
      const filas = (pagosTTOO || []).concat(pagosTTOOManuales || []).map((p) => ({
        fecha: p.fecha, proveedor: p.proveedor, importe: p.monto, moneda: p.moneda, medio: p.medio, concepto: p.concepto, clave: p.clave
      }));
      descargarCSV('pagos_proveedores.csv', filas);
    } else if (reporte === 'vencimientos') {
      let agenda = [];
      try { agenda = construirAgendaPagos({ cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO }) || []; } catch (e) { agenda = []; }
      const filas = agenda.map((o) => ({
        proveedor: o.proveedor, cliente: o.cliente, vencimiento: o.fechaVencimiento, importe: o.montoTotal, pagado: o.pagado, saldo: o.saldo, moneda: o.moneda, estado: o.estado
      }));
      descargarCSV('vencimientos_proveedores.csv', filas);
    } else if (reporte === 'ccClientes') {
      const filas = [];
      (clientes || []).forEach((c) => {
        const data = ccCliente({ cliente: c.nombre, cotizaciones, pagosClientes });
        data.movimientos.forEach((m) => {
          filas.push({ cliente: c.nombre, ventaId: m.ventaId, destino: m.destino, totalVenta: m.totalVenta, cobrado: m.cobrado, saldo: m.saldo, estado: m.estado });
        });
      });
      descargarCSV('cc_clientes.csv', filas);
    } else if (reporte === 'ccProveedores') {
      const filas = [];
      (operadores || []).forEach((o) => {
        const data = ccProveedor({ proveedor: o.nombre, cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales });
        data.movimientos.forEach((m) => {
          filas.push({ proveedor: o.nombre, concepto: m.concepto, vencimiento: m.fechaVencimiento, obligado: m.importe, pagado: m.pagado, saldo: m.saldo, estado: m.estado });
        });
      });
      descargarCSV('cc_proveedores.csv', filas);
    }
  };

  return (
    <div style={{ padding: '20px' }}>
      <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
        <FileText size={20} /> Reportes y exportación
      </h2>
      <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
        <select value={reporte} onChange={(e) => setReporte(e.target.value)} style={{ minWidth: '220px' }}>
          <option value="cobros">Cobros a clientes</option>
          <option value="pagos">Pagos a proveedores</option>
          <option value="vencimientos">Vencimientos de proveedores</option>
          <option value="ccClientes">Cuenta corriente clientes</option>
          <option value="ccProveedores">Cuenta corriente proveedores</option>
        </select>
        <button className="btn btn-primary" onClick={exportar}><Download size={14} /> Exportar CSV</button>
      </div>
      <p style={{ color: 'var(--text-muted)' }}>Los reportes se generan a partir de los datos actuales y se descargan en formato CSV.</p>
    </div>
  );
}