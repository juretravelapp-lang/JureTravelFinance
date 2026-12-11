// CuentaCorrienteClientesView.jsx - Panorama General y Detalle de Cuenta Corriente de Clientes.
//
// Enfocado en previsibilidad de cobros a futuro cercano (vencido, 7, 15 y 30 días)
// y situación general de la cartera de clientes frente a sus planes de cobro.
import React, { useState, useMemo } from 'react';
import {
  Wallet,
  Search,
  ArrowLeft,
  CalendarClock,
  AlertTriangle,
  Users,
  CheckCircle2,
  ArrowRight
} from 'lucide-react';
import { ccCliente, resumenGeneralClientes } from '../../services/cuentaCorrienteService';
import { formatearMonto, formatFechaLarga, hoyISO } from '../../services/calendarioService';

const HORIZONTE_LABELS = [
  { key: 'vencido', label: 'Vencido', color: 'var(--danger)', sub: 'Cobro atrasado' },
  { key: 'proximos7', label: 'Próximos 7 días', color: 'var(--warning)', sub: 'Urgente esta semana' },
  { key: 'proximos15', label: '8 a 15 días', color: 'var(--primary)', sub: 'Quincena' },
  { key: 'proximos30', label: '16 a 30 días', color: 'var(--info)', sub: 'Mes próximo' },
  { key: 'masDe30', label: '+30 días / Sin fecha', color: 'var(--text-muted)', sub: 'Largo plazo' }
];

export default function CuentaCorrienteClientesView({
  clientes = [],
  cotizaciones = [],
  pagosClientes = [],
  planesCobro = [],
  configMensual = [],
  pagosTTOO = [],
  pagosTTOOManuales = []
}) {
  const [vista, setVista] = useState('general'); // 'general' | 'detalle'
  const [seleccionado, setSeleccionado] = useState('');
  const [busqueda, setBusqueda] = useState('');

  const hoy = hoyISO();

  const general = useMemo(
    () => resumenGeneralClientes({ clientes, cotizaciones, pagosClientes, planesCobro }),
    [clientes, cotizaciones, pagosClientes, planesCobro]
  );

  const clienteActivo = seleccionado || general.porCliente[0]?.cliente || '';

  const detalle = useMemo(
    () =>
      clienteActivo
        ? ccCliente({
            cliente: clienteActivo,
            cotizaciones,
            pagosClientes,
            planesCobro,
            configMensual,
            pagosTTOO,
            pagosTTOOManuales
          })
        : { cliente: '', movimientos: [], totales: { totalVenta: 0, cobrado: 0, saldo: 0, totalCostoTTOO: 0, gananciaTotal: 0 }, vencidas: 0, cuotasPendientes: [] },
    [clienteActivo, cotizaciones, pagosClientes, planesCobro, configMensual, pagosTTOO, pagosTTOOManuales]
  );

  const clientesFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return general.porCliente;
    return general.porCliente.filter((c) => (c.cliente || '').toLowerCase().includes(q));
  }, [general.porCliente, busqueda]);

  const abrirDetalle = (nombreCliente) => {
    setSeleccionado(nombreCliente);
    setVista('detalle');
  };

  const cobrosFuturoCercano = general.proximosCobros.filter((c) => c.horizonte !== 'masDe30');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '1220px' }}>
      {/* Selector de vista: Panorama General vs Detalle por Cliente */}
      <div className="view-header" style={{ marginBottom: 0 }}>
        <div className="toolbar" style={{ gap: '8px' }}>
          <button
            className={vista === 'general' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
            onClick={() => setVista('general')}
          >
            <Users size={14} />
            <span>Panorama General</span>
          </button>
          <button
            className={vista === 'detalle' ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
            onClick={() => setVista('detalle')}
          >
            <Wallet size={14} />
            <span>Cuenta por Cliente</span>
          </button>
        </div>
      </div>

      {vista === 'general' ? (
        <>
          {/* 1. KPIs Globales de la Cartera */}
          <div className="metrics-strip">
            <div className="metric-card">
              <div className="metric-label">Total Vendido</div>
              <div className="metric-value">{formatearMonto(general.totales.totalVendido, 'USD')}</div>
              <div className="metric-sub">{general.totales.totalClientes} clientes con viajes</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Cobrado Total</div>
              <div className="metric-value" style={{ color: 'var(--success)' }}>
                {formatearMonto(general.totales.totalCobrado, 'USD')}
              </div>
              <div className="metric-sub">Ingresos acumulados</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Por Cobrar (Saldo Total)</div>
              <div
                className="metric-value"
                style={{ color: general.totales.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}
              >
                {formatearMonto(general.totales.saldo, 'USD')}
              </div>
              <div className="metric-sub">{general.totales.clientesConSaldo} clientes con saldo</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Cobros Próximos 30 días</div>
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

          {/* 2. Previsibilidad a Futuro Cercano */}
          <div className="card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon">
                  <CalendarClock size={18} />
                </div>
                <div>
                  <h3 className="card-title">Previsibilidad de Cobros (Futuro Cercano)</h3>
                  <p className="card-subtitle">
                    Cuánto dinero tenés pactado cobrar según los planes de cuotas y saldos de cada cliente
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

          {/* 3. Próximos Cobros Esperados (30 días + vencidos) */}
          <div className="card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon">
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <h3 className="card-title">Agenda de Próximos Cobros (Vencidos y 30 días)</h3>
                  <p className="card-subtitle">Detalle cronológico de cuotas y saldos próximos a ingresar</p>
                </div>
              </div>
              <span className="badge badge-info">{cobrosFuturoCercano.length} vencimientos</span>
            </div>

            {cobrosFuturoCercano.length === 0 ? (
              <div className="empty-state">
                <h3>Sin cobros pendientes en los próximos 30 días</h3>
                <p>Cuando asocies planes de cobro o viajes con saldo próximo, aparecerán acá.</p>
              </div>
            ) : (
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th>Fecha pactada</th>
                      <th>Cliente</th>
                      <th>Viaje / Concepto</th>
                      <th>Situación</th>
                      <th style={{ textAlign: 'right' }}>Importe a cobrar</th>
                      <th style={{ textAlign: 'right' }}>Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cobrosFuturoCercano.map((c) => (
                      <tr key={`${c.ventaId}-${c.id}`}>
                        <td>
                          <strong>{c.fecha ? formatFechaLarga(c.fecha) : 'Sin fecha'}</strong>
                        </td>
                        <td>
                          <strong>{c.cliente}</strong>
                        </td>
                        <td>
                          <div>{c.destino}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {c.ventaId} · {c.concepto}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              c.horizonte === 'vencido'
                                ? 'badge-danger'
                                : c.horizonte === 'proximos7'
                                  ? 'badge-warning'
                                  : 'badge-info'
                            }`}
                          >
                            {c.horizonte === 'vencido'
                              ? 'Vencido'
                              : c.horizonte === 'proximos7'
                                ? 'Próximos 7 días'
                                : c.horizonte === 'proximos15'
                                  ? '8 a 15 días'
                                  : '16 a 30 días'}
                          </span>
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {formatearMonto(c.saldo, c.moneda)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => abrirDetalle(c.cliente)}
                          >
                            Ver cliente <ArrowRight size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 4. Situación General por Cliente */}
          <div className="card">
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon">
                  <Users size={18} />
                </div>
                <div>
                  <h3 className="card-title">Situación de Cuenta por Cliente</h3>
                  <p className="card-subtitle">Comparativa de vendido, cobrado y saldo pendiente de cada cliente</p>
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
                  placeholder="Buscar cliente..."
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                />
              </div>
            </div>

            {clientesFiltrados.length === 0 ? (
              <div className="empty-state">
                <h3>Sin clientes para mostrar</h3>
                <p>No hay ventas registradas que coincidan con la búsqueda.</p>
              </div>
            ) : (
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th>Cliente</th>
                      <th style={{ textAlign: 'center' }}>Viajes</th>
                      <th style={{ textAlign: 'right' }}>Vendido</th>
                      <th style={{ textAlign: 'right' }}>Cobrado</th>
                      <th style={{ textAlign: 'right' }}>Saldo pendiente</th>
                      <th>Próximo vencimiento</th>
                      <th>Estado</th>
                      <th style={{ textAlign: 'right' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientesFiltrados.map((row) => (
                      <tr key={row.cliente}>
                        <td>
                          <strong>{row.cliente}</strong>
                        </td>
                        <td style={{ textAlign: 'center' }}>{row.cantidadViajes}</td>
                        <td className="mono" style={{ textAlign: 'right' }}>
                          {formatearMonto(row.totalVendido, row.moneda)}
                        </td>
                        <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                          {formatearMonto(row.cobrado, row.moneda)}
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
                              <CheckCircle2 size={11} /> Al día
                            </span>
                          ) : row.vencidas > 0 ? (
                            <span className="badge badge-danger">{row.vencidas} vencida(s)</span>
                          ) : (
                            <span className="badge badge-warning">Con saldo</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => abrirDetalle(row.cliente)}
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
        /* VISTA DETALLE POR CLIENTE */
        <div className="card">
          <div className="card-header">
            <div className="card-title-group">
              <button className="btn btn-secondary btn-sm" onClick={() => setVista('general')}>
                <ArrowLeft size={14} /> General
              </button>
              <div>
                <h3 className="card-title">Cuenta Corriente · {clienteActivo || 'Seleccionar cliente'}</h3>
                <p className="card-subtitle">Detalle de viajes, cobros aplicados y cuotas pendientes</p>
              </div>
            </div>

            <select
              className="select-field"
              value={clienteActivo}
              onChange={(e) => setSeleccionado(e.target.value)}
              style={{ minWidth: '240px', maxWidth: '320px' }}
            >
              {general.porCliente.map((c) => (
                <option key={c.cliente} value={c.cliente}>
                  {c.cliente}
                </option>
              ))}
            </select>
          </div>

          <div className="metrics-strip" style={{ marginBottom: '18px' }}>
            <div className="metric-card">
              <div className="metric-label">Total Vendido</div>
              <div className="metric-value">{formatearMonto(detalle.totales.totalVenta, 'USD')}</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Cobrado</div>
              <div className="metric-value" style={{ color: 'var(--success)' }}>
                {formatearMonto(detalle.totales.cobrado, 'USD')}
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
              <div className="metric-label">Cuotas Vencidas</div>
              <div className="metric-value">{detalle.vencidas}</div>
            </div>
          </div>

          <div className="jf-table-wrap" style={{ marginBottom: '20px' }}>
            <table className="jf-table">
              <thead>
                <tr>
                  <th>Viaje / Destino</th>
                  <th>Fecha venta</th>
                  <th>Próximo vencimiento</th>
                  <th>Estado</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th style={{ textAlign: 'right' }}>Cobrado</th>
                  <th style={{ textAlign: 'right' }}>Saldo</th>
                </tr>
              </thead>
              <tbody>
                {detalle.movimientos.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '20px' }}>
                      Sin ventas registradas para este cliente.
                    </td>
                  </tr>
                ) : (
                  detalle.movimientos.map((m) => (
                    <tr key={m.ventaId}>
                      <td>
                        <strong>{m.destino}</strong>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          {m.ventaId} {m.tienePlan ? '· Con plan de cuotas' : ''}
                        </div>
                      </td>
                      <td>{m.fecha ? formatFechaLarga(m.fecha) : '—'}</td>
                      <td>{m.fechaCobro ? formatFechaLarga(m.fechaCobro) : '—'}</td>
                      <td>
                        <span className="badge badge-neutral">{m.estado}</span>
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {formatearMonto(m.totalVenta, m.moneda)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>
                        {formatearMonto(m.cobrado, m.moneda)}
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

          {detalle.movimientos.some((m) => m.serviciosProveedor?.length > 0) && (
            <div style={{ marginBottom: '22px' }}>
              <h4 style={{ fontSize: '0.92rem', marginBottom: '10px' }}>
                Desagregado de costos a proveedores (TTOO) y vencimientos por servicio
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {detalle.movimientos
                  .filter((m) => m.serviciosProveedor?.length > 0)
                  .map((m) => (
                    <div
                      key={`ttoo-${m.ventaId}`}
                      style={{
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-md)',
                        padding: '12px 14px',
                        background: 'var(--bg-subtle)'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
                        <div>
                          <span className="badge badge-neutral mono" style={{ marginRight: '6px' }}>{m.codigoTicket}</span>
                          <strong>{m.destino}</strong>
                          {m.fechaViajeInicio && (
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginLeft: '8px' }}>
                              Inicio viaje: {formatFechaLarga(m.fechaViajeInicio)}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '12px', fontSize: '0.8rem', flexWrap: 'wrap' }}>
                          <span>Venta: <strong className="mono">{formatearMonto(m.totalVenta, m.moneda)}</strong></span>
                          <span>Costo TTOO: <strong className="mono">{formatearMonto(m.totalCostoTTOO, m.moneda)}</strong></span>
                          <span>Ganancia: <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(m.gananciaEstimada, m.moneda)}</strong></span>
                        </div>
                      </div>
                      <div className="jf-table-wrap">
                        <table className="jf-table">
                          <thead>
                            <tr>
                              <th>Servicio</th>
                              <th>Proveedor (TTOO)</th>
                              <th>Vencimiento pago TTOO</th>
                              <th style={{ textAlign: 'right' }}>Costo neto</th>
                              <th style={{ textAlign: 'right' }}>Pagado TTOO</th>
                              <th style={{ textAlign: 'right' }}>Falta pagar</th>
                              <th>Estado TTOO</th>
                            </tr>
                          </thead>
                          <tbody>
                            {m.serviciosProveedor.map((sp) => (
                              <tr key={sp.clave}>
                                <td>
                                  <strong>{sp.seccionLabel}</strong>
                                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{sp.concepto}</div>
                                </td>
                                <td><strong>{sp.proveedor}</strong></td>
                                <td>
                                  <div>{sp.fechaVencimiento ? formatFechaLarga(sp.fechaVencimiento) : 'Sin fecha'}</div>
                                  {sp.rangoBSPCorto && (
                                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{sp.rangoBSPCorto}</div>
                                  )}
                                </td>
                                <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(sp.costoNeto, sp.moneda)}</td>
                                <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>{formatearMonto(sp.pagadoTTOO, sp.moneda)}</td>
                                <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: sp.saldoTTOO > 0 ? 'var(--danger)' : 'var(--success)' }}>
                                  {formatearMonto(sp.saldoTTOO, sp.moneda)}
                                </td>
                                <td>
                                  <span className={`badge ${sp.estadoTTOO === 'Pagado' ? 'badge-success' : sp.fechaVencimiento && sp.fechaVencimiento < hoy ? 'badge-danger' : 'badge-neutral'}`}>
                                    {sp.estadoTTOO}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {detalle.cuotasPendientes.length > 0 && (
            <>
              <h4 style={{ fontSize: '0.9rem', marginBottom: '10px' }}>
                Próximas cuotas / vencimientos de {clienteActivo}
              </h4>
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th>Fecha pactada</th>
                      <th>Viaje</th>
                      <th>Concepto</th>
                      <th>Estado</th>
                      <th style={{ textAlign: 'right' }}>Saldo pendiente</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detalle.cuotasPendientes.map((c) => (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.fecha ? formatFechaLarga(c.fecha) : 'Sin fecha'}</strong>
                        </td>
                        <td>{c.destino}</td>
                        <td>{c.concepto}</td>
                        <td>
                          <span
                            className={`badge ${
                              c.fecha && c.fecha < hoy ? 'badge-danger' : 'badge-warning'
                            }`}
                          >
                            {c.fecha && c.fecha < hoy ? 'Vencida' : c.estado}
                          </span>
                        </td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {formatearMonto(c.saldo, c.moneda)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
