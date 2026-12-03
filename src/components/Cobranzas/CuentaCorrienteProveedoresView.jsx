// CuentaCorrienteProveedoresView.jsx - Panorama General y Detalle de Cuenta Corriente de Proveedores (TTOO).
//
// Enfocado en previsibilidad de pagos a futuro cercano (vencido, 7, 15 y 30 días)
// y situación consolidada frente a Aero, Azabache, Price y demás operadores.
import React, { useState, useMemo } from 'react';
import {
  Building2,
  Search,
  ArrowLeft,
  CalendarClock,
  AlertTriangle,
  CheckCircle2,
  ArrowRight
} from 'lucide-react';
import { ccProveedor, resumenGeneralProveedores } from '../../services/cuentaCorrienteService';
import { formatearMonto, formatFechaLarga, hoyISO } from '../../services/calendarioService';

const HORIZONTE_LABELS = [
  { key: 'vencido', label: 'Vencido', color: 'var(--danger)', sub: 'Pago atrasado' },
  { key: 'proximos7', label: 'Próximos 7 días', color: 'var(--warning)', sub: 'Urgente esta semana' },
  { key: 'proximos15', label: '8 a 15 días', color: 'var(--primary)', sub: 'Quincena' },
  { key: 'proximos30', label: '16 a 30 días', color: 'var(--info)', sub: 'Mes próximo' },
  { key: 'masDe30', label: '+30 días / Sin fecha', color: 'var(--text-muted)', sub: 'Largo plazo' }
];

export default function CuentaCorrienteProveedoresView({
  operadores = [],
  cotizaciones = [],
  configMensual = [],
  pagosTTOO = [],
  pagosTTOOManuales = []
}) {
  const [vista, setVista] = useState('general'); // 'general' | 'detalle'
  const [seleccionado, setSeleccionado] = useState('');
  const [busqueda, setBusqueda] = useState('');

  const hoy = hoyISO();

  const general = useMemo(
    () =>
      resumenGeneralProveedores({
        operadores,
        cotizaciones,
        configMensual,
        pagosTTOO,
        pagosTTOOManuales
      }),
    [operadores, cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales]
  );

  const proveedorActivo = seleccionado || general.porProveedor[0]?.proveedor || '';

  const detalle = useMemo(
    () =>
      proveedorActivo
        ? ccProveedor({
            proveedor: proveedorActivo,
            cotizaciones,
            configMensual,
            pagosTTOO,
            pagosTTOOManuales
          })
        : { proveedor: '', movimientos: [], totales: { importe: 0, pagado: 0, saldo: 0 }, vencidas: 0 },
    [proveedorActivo, cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales]
  );

  const proveedoresFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return general.porProveedor;
    return general.porProveedor.filter((p) => (p.proveedor || '').toLowerCase().includes(q));
  }, [general.porProveedor, busqueda]);

  const abrirDetalle = (nombreProv) => {
    setSeleccionado(nombreProv);
    setVista('detalle');
  };

  const pagosFuturoCercano = general.proximosPagos.filter((p) => p.horizonte !== 'masDe30');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '1220px' }}>
      {/* Selector de vista */}
      <div className="view-header" style={{ marginBottom: 0 }}>
        <div className="toolbar" style={{ gap: '8px' }}>
          <button
            className={vista === 'general' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
            onClick={() => setVista('general')}
          >
            <Building2 size={14} />
            <span>Panorama General</span>
          </button>
          <button
            className={vista === 'detalle' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
            onClick={() => setVista('detalle')}
          >
            <CalendarClock size={14} />
            <span>Cuenta por Proveedor</span>
          </button>
        </div>
      </div>

      {vista === 'general' ? (
        <>
          {/* 1. KPIs Globales de Proveedores */}
          <div className="metrics-strip">
            <div className="metric-card">
              <div className="metric-label">Total Comprometido</div>
              <div className="metric-value">{formatearMonto(general.totales.totalObligado, 'USD')}</div>
              <div className="metric-sub">Compras y reservas a TTOOs</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Pagado a Proveedores</div>
              <div className="metric-value" style={{ color: 'var(--success)' }}>
                {formatearMonto(general.totales.totalPagado, 'USD')}
              </div>
              <div className="metric-sub">Egresos ya abonados</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Saldo por Pagar</div>
              <div
                className="metric-value"
                style={{ color: general.totales.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}
              >
                {formatearMonto(general.totales.saldo, 'USD')}
              </div>
              <div className="metric-sub">{general.totales.proveedoresConSaldo} proveedor(es) con saldo</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Pagos Próximos 30 días</div>
              <div className="metric-value" style={{ color: 'var(--primary)' }}>
                {formatearMonto(
                  general.horizonte.vencido +
                    general.horizonte.proximos7 +
                    general.horizonte.proximos15 +
                    general.horizonte.proximos30,
                  'USD'
                )}
              </div>
              <div className="metric-sub">Incluye vencidos + próximos 30 días</div>
            </div>
          </div>

          {/* 2. Previsibilidad de Pagos a Futuro Cercano */}
          <div className="card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon">
                  <CalendarClock size={18} />
                </div>
                <div>
                  <h3 className="card-title">Previsibilidad de Pagos a TTOOs (Futuro Cercano)</h3>
                  <p className="card-subtitle">
                    Cuánto dinero debés pagar a operadores según umbrales BSP de Aero y fechas de vencimiento
                  </p>
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '12px'
              }}
            >
              {HORIZONTE_LABELS.map((h) => (
                <div
                  key={h.key}
                  style={{
                    padding: '14px 16px',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border)'
                  }}
                >
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: h.color, textTransform: 'uppercase' }}>
                    {h.label}
                  </div>
                  <div className="mono" style={{ fontSize: '1.22rem', fontWeight: 800, marginTop: '4px', color: 'var(--text-main)' }}>
                    {formatearMonto(general.horizonte[h.key], 'USD')}
                  </div>
                  <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '2px' }}>{h.sub}</div>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Próximos Pagos a Proveedores */}
          <div className="card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon">
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <h3 className="card-title">Agenda de Próximos Pagos (Vencidos y 30 días)</h3>
                  <p className="card-subtitle">Detalle cronológico de obligaciones próximas con operadores</p>
                </div>
              </div>
              <span className="badge badge-info">{pagosFuturoCercano.length} obligaciones</span>
            </div>

            {pagosFuturoCercano.length === 0 ? (
              <div className="empty-state">
                <h3>Sin pagos pendientes en los próximos 30 días</h3>
                <p>No tenés obligaciones próximas con proveedores en este horizonte.</p>
              </div>
            ) : (
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th>Vencimiento</th>
                      <th>Proveedor</th>
                      <th>Cliente / Servicio</th>
                      <th>Situación</th>
                      <th style={{ textAlign: 'right' }}>Saldo a pagar</th>
                      <th style={{ textAlign: 'right' }}>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagosFuturoCercano.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.fechaVencimiento ? formatFechaLarga(p.fechaVencimiento) : 'Sin fecha'}</strong>
                          {p.rangoBSPCorto && (
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              Bloque {p.rangoBSPCorto}
                            </div>
                          )}
                        </td>
                        <td>
                          <strong>{p.proveedor}</strong>
                        </td>
                        <td>
                          <div>{p.concepto}</div>
                          {p.cliente && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{p.cliente}</div>
                          )}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              p.horizonte === 'vencido'
                                ? 'badge-danger'
                                : p.horizonte === 'proximos7'
                                  ? 'badge-warning'
                                  : 'badge-info'
                            }`}
                          >
                            {p.horizonte === 'vencido'
                              ? 'Vencido'
                              : p.horizonte === 'proximos7'
                                ? 'Próximos 7 días'
                                : p.horizonte === 'proximos15'
                                  ? '8 a 15 días'
                                  : '16 a 30 días'}
                          </span>
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {formatearMonto(p.saldo, p.moneda)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => abrirDetalle(p.proveedor)}
                          >
                            Ver proveedor <ArrowRight size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 4. Situación General por Proveedor */}
          <div className="card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon">
                  <Building2 size={18} />
                </div>
                <div>
                  <h3 className="card-title">Situación de Cuenta por Proveedor</h3>
                  <p className="card-subtitle">Estado consolidado frente a Aero, Azabache, Price y otros operadores</p>
                </div>
              </div>

              <div style={{ position: 'relative', minWidth: '240px' }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)'
                  }}
                />
                <input
                  className="input-field"
                  style={{ paddingLeft: '30px', height: '34px' }}
                  placeholder="Buscar proveedor..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
              </div>
            </div>

            {proveedoresFiltrados.length === 0 ? (
              <div className="empty-state">
                <h3>Sin proveedores para mostrar</h3>
                <p>No hay proveedores que coincidan con la búsqueda.</p>
              </div>
            ) : (
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th>Proveedor</th>
                      <th style={{ textAlign: 'center' }}>Obligaciones</th>
                      <th style={{ textAlign: 'right' }}>Comprometido</th>
                      <th style={{ textAlign: 'right' }}>Pagado</th>
                      <th style={{ textAlign: 'right' }}>Saldo pendiente</th>
                      <th>Próximo vencimiento</th>
                      <th>Estado</th>
                      <th style={{ textAlign: 'right' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {proveedoresFiltrados.map((row) => (
                      <tr key={row.proveedor}>
                        <td>
                          <strong>{row.proveedor}</strong>
                        </td>
                        <td style={{ textAlign: 'center' }}>{row.cantidadObligaciones}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>
                          {formatearMonto(row.totalObligado, row.moneda)}
                        </td>
                        <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                          {formatearMonto(row.pagado, row.moneda)}
                        </td>
                        <td
                          className="mono"
                          style={{
                            textAlign: 'right',
                            fontWeight: 700,
                            color: row.saldo > 0 ? 'var(--danger)' : 'var(--success)'
                          }}
                        >
                          {formatearMonto(row.saldo, row.moneda)}
                        </td>
                        <td>
                          {row.proximoVencimiento ? (
                            <span>
                              {formatFechaLarga(row.proximoVencimiento)} ({formatearMonto(row.proximoMonto, row.moneda)})
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>—</span>
                          )}
                        </td>
                        <td>
                          {row.saldo <= 0.005 ? (
                            <span className="badge badge-success">
                              <CheckCircle2 size={11} /> Saldado
                            </span>
                          ) : row.vencidas > 0 ? (
                            <span className="badge badge-danger">{row.vencidas} vencida(s)</span>
                          ) : (
                            <span className="badge badge-warning">Pendiente</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => abrirDetalle(row.proveedor)}
                          >
                            Ver cuenta
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* VISTA DETALLE POR PROVEEDOR */
        <div className="card">
          <div className="card-header">
            <div className="card-title-group">
              <button className="btn btn-secondary btn-sm" onClick={() => setVista('general')}>
                <ArrowLeft size={14} /> General
              </button>
              <div>
                <h3 className="card-title">Cuenta Corriente · {proveedorActivo || 'Seleccionar proveedor'}</h3>
                <p className="card-subtitle">Obligaciones de pago, pagos realizados y saldos pendientes</p>
              </div>
            </div>

            <select
              className="select-field"
              value={proveedorActivo}
              onChange={(e) => setSeleccionado(e.target.value)}
              style={{ minWidth: '220px', maxWidth: '300px' }}
            >
              {general.porProveedor.map((p) => (
                <option key={p.proveedor} value={p.proveedor}>
                  {p.proveedor}
                </option>
              ))}
            </select>
          </div>

          <div className="metrics-strip" style={{ marginBottom: '18px' }}>
            <div className="metric-card">
              <div className="metric-label">Total Comprometido</div>
              <div className="metric-value">{formatearMonto(detalle.totales.importe, 'USD')}</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Pagado</div>
              <div className="metric-value" style={{ color: 'var(--success)' }}>
                {formatearMonto(detalle.totales.pagado, 'USD')}
              </div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Saldo Pendiente</div>
              <div
                className="metric-value"
                style={{ color: detalle.totales.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}
              >
                {formatearMonto(detalle.totales.saldo, 'USD')}
              </div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Obligaciones Vencidas</div>
              <div className="metric-value">{detalle.vencidas}</div>
            </div>
          </div>

          <div className="jf-table-wrap">
            <table className="jf-table">
              <thead>
                <tr>
                  <th>Concepto / Servicio</th>
                  <th>Cliente / Viaje</th>
                  <th>Vencimiento</th>
                  <th>Estado</th>
                  <th style={{ textAlign: 'right' }}>Comprometido</th>
                  <th style={{ textAlign: 'right' }}>Pagado</th>
                  <th style={{ textAlign: 'right' }}>Saldo</th>
                </tr>
              </thead>
              <tbody>
                {detalle.movimientos.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '20px' }}>
                      Sin obligaciones registradas para este proveedor.
                    </td>
                  </tr>
                ) : (
                  detalle.movimientos.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <strong>{m.concepto}</strong>
                        {m.rangoBSPCorto && (
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                            Bloque {m.rangoBSPCorto}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>{m.cliente || '—'}</div>
                        {m.ventaId && (
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{m.ventaId}</div>
                        )}
                      </td>
                      <td>{m.fechaVencimiento ? formatFechaLarga(m.fechaVencimiento) : 'Sin fecha'}</td>
                      <td>
                        <span
                          className={`badge ${
                            m.estado === 'Pagado'
                              ? 'badge-success'
                              : m.fechaVencimiento && m.fechaVencimiento < hoy && m.saldo > 0
                                ? 'badge-danger'
                                : 'badge-warning'
                          }`}
                        >
                          {m.estado}
                        </span>
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatearMonto(m.importe, m.moneda)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                        {formatearMonto(m.pagado, m.moneda)}
                      </td>
                      <td
                        className="mono"
                        style={{
                          textAlign: 'right',
                          fontWeight: 700,
                          color: m.saldo > 0 ? 'var(--danger)' : 'var(--success)'
                        }}
                      >
                        {formatearMonto(m.saldo, m.moneda)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
