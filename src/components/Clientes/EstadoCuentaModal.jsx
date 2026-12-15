// EstadoCuentaModal.jsx - Estado de cuenta comercial del cliente por viaje + exportación a PDF
import React, { useMemo } from 'react';
import {
  FileText,
  Printer,
  Calendar,
  MapPin,
  Users,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Receipt
} from 'lucide-react';
import { formatFechaLarga, formatearMonto, hoyISO } from '../../services/calendarioService';
import { normalizarServicios, SECCION_LABEL } from '../../services/serviciosService';
import {
  aplicacionesDesdePagos,
  planDeVenta,
  recalcularCuotas
} from '../../services/planCobroService';
import { ventaTotalCotizacion } from '../../services/cobroService';
import { imprimirReciboCobro } from '../../services/reciboPrintService';
import logoJureTravel from '../../assets/jure-travel-logo.png';

function escaparHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function EstadoCuentaModal({
  quote,
  cliente = null,
  planesCobro = [],
  pagosClientes = [],
  onClose
}) {
  const hoy = hoyISO();
  const moneda = quote?.moneda || 'USD';
  const ticket = quote?.codigoTicket || String(quote?.id || '').replace(/^COT-/, 'TK-');

  const totalVenta = useMemo(() => ventaTotalCotizacion(quote), [quote]);

  const servicios = useMemo(
    () => normalizarServicios(quote?.servicios, { pax: quote?.pax }).filter((i) => i?.activo !== false),
    [quote]
  );

  const pagosViaje = useMemo(() => {
    if (!quote?.id) return [];
    return (pagosClientes || [])
      .filter((p) => {
        if ((p.ventaId || p.cotizacionId) === quote.id) return true;
        return (p.aplicaciones || []).some((a) => (a.ventaId || a.cotizacionId) === quote.id);
      })
      .sort((a, b) => String(a.fecha || '').localeCompare(String(b.fecha || '')));
  }, [pagosClientes, quote?.id]);

  const cuotas = useMemo(() => {
    const plan = planDeVenta(planesCobro, quote?.id);
    if (!plan || !Array.isArray(plan.cuotas)) return [];
    const apps = aplicacionesDesdePagos(pagosClientes, quote?.id);
    return recalcularCuotas(plan.cuotas, apps).filter((c) => c.estado !== 'dividida');
  }, [planesCobro, pagosClientes, quote?.id]);

  const totalPagado = useMemo(() => {
    if (cuotas.length > 0) {
      return cuotas.reduce((s, c) => s + (Number(c.importeCobrado) || 0), 0);
    }
    return pagosViaje.reduce((s, p) => s + (Number(p.monto) || 0), 0);
  }, [cuotas, pagosViaje]);

  const saldoPendiente = Math.max(0, totalVenta - totalPagado);
  const pctPagado = totalVenta > 0 ? Math.min(100, Math.round((totalPagado / totalVenta) * 100)) : 0;

  const nombreTitular =
    quote?.cliente ||
    cliente?.nombre ||
    `${cliente?.nombrePila || ''} ${cliente?.apellido || ''}`.trim() ||
    'Cliente';
  const dniTitular = quote?.dniCliente || cliente?.documento || '';
  const emailTitular = quote?.emailCliente || cliente?.email || '';
  const telTitular = quote?.telefonoCliente || cliente?.telefono || '';

  const imprimirPDF = () => {
    const win = window.open('', '_blank', 'width=900,height=780');
    if (!win) return;

    const filasCuotas = cuotas
      .map((c, idx) => {
        const vto = c.fechaPactada || c.fechaVencimiento || '';
        const saldo = Math.max(0, (Number(c.importe) || 0) - (Number(c.importeCobrado) || 0));
        const vencida = saldo > 0.005 && vto && vto < hoy;
        const estadoLabel =
          saldo <= 0.005 ? 'Pagada' : Number(c.importeCobrado) > 0 ? 'Parcial' : vencida ? 'Vencida' : 'Pendiente';
        const badgeColor =
          saldo <= 0.005 ? '#15803d' : vencida ? '#dc2626' : '#1d4ed8';
        return `
          <tr>
            <td><strong>${escaparHtml(c.concepto || `Cuota ${c.numero || idx + 1}`)}</strong></td>
            <td>${vto ? escaparHtml(formatFechaLarga(vto)) : '—'}</td>
            <td class="num">${escaparHtml(formatearMonto(c.importe, moneda))}</td>
            <td class="num" style="color:#15803d;">${escaparHtml(formatearMonto(c.importeCobrado || 0, moneda))}</td>
            <td class="num" style="font-weight:700;color:${saldo > 0.005 ? '#0f172a' : '#15803d'};">${escaparHtml(formatearMonto(saldo, moneda))}</td>
            <td><span style="color:${badgeColor};font-weight:700;">${estadoLabel}</span></td>
          </tr>`;
      })
      .join('');

    const filasRecibos = pagosViaje
      .map((p) => {
        const monto = Number(p.monto) || 0;
        return `
          <tr>
            <td>${p.fecha ? escaparHtml(formatFechaLarga(p.fecha)) : '—'}</td>
            <td class="mono">${escaparHtml(p.numeroOperacion || p.comprobante || '—')}</td>
            <td>${escaparHtml(p.medio || 'Transferencia')}</td>
            <td>${escaparHtml(p.cuotaConcepto || p.nota || 'Pago de viaje')}</td>
            <td class="num" style="color:#15803d;font-weight:700;">${escaparHtml(formatearMonto(monto, p.moneda || moneda))}</td>
          </tr>`;
      })
      .join('');

    const listaServicios = servicios
      .map((s) => {
        const tipo = SECCION_LABEL[s.tipo] || s.tipoServicioNombre || s.tipo || 'Servicio';
        const nombre = s.nombre || s.descripcion || tipo;
        return `<li><strong>${escaparHtml(tipo)}:</strong> ${escaparHtml(nombre)}</li>`;
      })
      .join('');

    const logoAbsUrl = new URL(logoJureTravel, window.location.origin).href;
    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Estado de Cuenta · ${escaparHtml(ticket)} · ${escaparHtml(nombreTitular)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Segoe UI', system-ui, -apple-system, Arial, sans-serif; color: #0B2240; margin: 0; padding: 20px; background: #f8fafc; font-size: 12.2px; line-height: 1.45; }
    .doc { max-width: 780px; margin: 0 auto; background: #fff; border: 1px solid #cbd5e1; border-radius: 14px; overflow: hidden; box-shadow: 0 8px 28px rgba(11, 34, 64, 0.08); }
    .brand-bar { height: 6px; background: linear-gradient(90deg, #0B2240 0%, #0B2240 68%, #F47B20 68%, #F47B20 100%); }
    .doc-inner { padding: 22px 26px; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 14px; margin-bottom: 16px; }
    .brand-wrap { display: flex; align-items: center; gap: 12px; }
    .brand-logo { height: 58px; width: auto; object-fit: contain; display: block; }
    .brand-title { font-size: 15px; font-weight: 800; color: #0B2240; letter-spacing: -0.01em; }
    .brand-sub { font-size: 10.5px; color: #F47B20; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
    .doc-meta { text-align: right; }
    .ticket-pill { display: inline-block; background: #0B2240; color: #ffffff; font-weight: 800; padding: 4px 12px; border-radius: 999px; font-size: 11.5px; }
    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    .box { border: 1px solid #e2e8f0; border-left: 3.5px solid #0B2240; border-radius: 10px; padding: 11px 14px; background: #f8fafc; }
    .box--orange { border-left-color: #F47B20; }
    .box-title { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; margin-bottom: 5px; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 14px; }
    .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 11px 14px; background: #fff; }
    .kpi--navy { background: linear-gradient(135deg, #0B2240 0%, #143663 100%); color: #fff; border-color: #0B2240; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 800; letter-spacing: 0.04em; }
    .kpi--navy .kpi-label { color: #fed7aa; }
    .kpi-val { font-size: 19px; font-weight: 900; margin-top: 2px; font-variant-numeric: tabular-nums; }
    .progress-wrap { background: #e2e8f0; height: 8px; border-radius: 999px; overflow: hidden; margin-bottom: 16px; }
    .progress-bar { background: linear-gradient(90deg, #0B2240 0%, #F47B20 100%); height: 100%; width: ${pctPagado}%; }
    h3 { font-size: 12px; color: #0B2240; margin: 14px 0 7px; text-transform: uppercase; letter-spacing: 0.04em; font-weight: 800; border-left: 3px solid #F47B20; padding-left: 8px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #0B2240; font-size: 10.5px; text-transform: uppercase; color: #ffffff; font-weight: 700; letter-spacing: 0.04em; }
    tbody tr:last-child td { border-bottom: none; }
    .num, .mono { font-variant-numeric: tabular-nums; }
    .num { text-align: right; }
    ul.srv { margin: 0; padding-left: 18px; }
    ul.srv li { margin-bottom: 3px; }
    .footer { margin-top: 18px; padding-top: 10px; border-top: 1px dashed #cbd5e1; font-size: 10.5px; color: #64748b; display: flex; justify-content: space-between; font-weight: 600; }
    @media print { body { background: #fff; padding: 0; } .doc { box-shadow: none; } }
  </style>
</head>
<body>
  <div class="doc">
    <div class="brand-bar"></div>
    <div class="doc-inner">
      <div class="header">
        <div class="brand-wrap">
          <img src="${logoAbsUrl}" alt="Jure Travel" class="brand-logo" />
          <div>
            <div class="brand-title">Estado de Cuenta del Viaje</div>
            <div class="brand-sub">Resumen comercial · ${escaparHtml(moneda)}</div>
          </div>
        </div>
        <div class="doc-meta">
          <div class="ticket-pill">${escaparHtml(ticket)}</div>
          <div style="margin-top:6px;color:#475569;">Emitido: <strong>${escaparHtml(formatFechaLarga(hoy))}</strong></div>
        </div>
      </div>

      <div class="grid-2">
        <div class="box">
          <div class="box-title">Titular del Viaje</div>
          <div><strong style="font-size:14px;">${escaparHtml(nombreTitular)}</strong></div>
          ${dniTitular ? `<div>DNI: ${escaparHtml(dniTitular)}</div>` : ''}
          ${telTitular ? `<div>Teléfono: ${escaparHtml(telTitular)}</div>` : ''}
          ${emailTitular ? `<div>Email: ${escaparHtml(emailTitular)}</div>` : ''}
        </div>
        <div class="box box--orange">
          <div class="box-title">Detalle del Viaje</div>
          <div><strong style="font-size:14px;">${escaparHtml(quote?.destino || 'Viaje')}</strong></div>
          <div>Salida: <strong>${quote?.fechaViajeInicio ? escaparHtml(formatFechaLarga(quote.fechaViajeInicio)) : '—'}</strong> · Regreso: <strong>${quote?.fechaViajeFin ? escaparHtml(formatFechaLarga(quote.fechaViajeFin)) : '—'}</strong></div>
          <div>Pasajeros: <strong>${Number(quote?.pax) || 1}</strong> · Moneda: <strong>${escaparHtml(moneda)}</strong></div>
        </div>
      </div>

      <div class="kpis">
        <div class="kpi kpi--navy">
          <div class="kpi-label">Total del viaje acordado</div>
          <div class="kpi-val">${escaparHtml(formatearMonto(totalVenta, moneda))}</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">Total abonado (${pctPagado}%)</div>
          <div class="kpi-val" style="color:#15803d;">${escaparHtml(formatearMonto(totalPagado, moneda))}</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">Saldo pendiente</div>
          <div class="kpi-val" style="color:${saldoPendiente > 0.005 ? '#dc2626' : '#15803d'};">${escaparHtml(formatearMonto(saldoPendiente, moneda))}</div>
        </div>
      </div>
      <div class="progress-wrap"><div class="progress-bar"></div></div>

      ${servicios.length > 0 ? `
      <h3>Servicios incluidos</h3>
      <div class="box" style="background:#fff;border-left-color:#cbd5e1;margin-bottom:12px;">
        <ul class="srv">${listaServicios}</ul>
      </div>` : ''}

      <h3>Plan de pagos acordado</h3>
      ${cuotas.length > 0 ? `
      <table>
        <thead>
          <tr>
            <th>Cuota</th>
            <th>Vencimiento</th>
            <th class="num">Importe</th>
            <th class="num">Abonado</th>
            <th class="num">Saldo</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>${filasCuotas}</tbody>
      </table>` : '<p style="color:#64748b;">Sin plan de cuotas detallado.</p>'}

      <h3>Comprobantes y pagos registrados</h3>
      ${pagosViaje.length > 0 ? `
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>N° Recibo / Comprobante</th>
            <th>Medio de pago</th>
            <th>Concepto aplicado</th>
            <th class="num">Importe</th>
          </tr>
        </thead>
        <tbody>${filasRecibos}</tbody>
      </table>` : '<p style="color:#64748b;">Todavía no se registraron pagos para este viaje.</p>'}

      <div class="footer">
        <span>Jure Travel · Documento informativo de estado de cuenta</span>
        <span>Ticket ${escaparHtml(ticket)} · ${escaparHtml(moneda)}</span>
      </div>
    </div>
  </div>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
    win.onload = () => {
      setTimeout(() => {
        win.focus();
        win.print();
      }, 200);
    };
  };

  if (!quote) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '860px', width: '95vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div className="card-icon" style={{ background: '#eff6ff', color: '#1d4ed8' }}>
              <FileText size={18} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h3 className="card-title" style={{ margin: 0 }}>Estado de Cuenta del Cliente</h3>
                <span
                  className="mono"
                  style={{
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '999px',
                    background: '#eff6ff',
                    color: '#1d4ed8'
                  }}
                >
                  {ticket}
                </span>
              </div>
              <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Resumen comercial listo para compartir o imprimir en PDF para {nombreTitular}
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={imprimirPDF}>
              <Printer size={14} /> Imprimir / Guardar PDF
            </button>
            <button type="button" className="modal-close-btn" onClick={onClose} aria-label="Cerrar">×</button>
          </div>
        </div>

        <div className="modal-body" style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Cabecera Titular y Viaje */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '0.75rem' }}>
            <div className="panel-inset" style={{ margin: 0 }}>
              <div className="metric-label">Titular del viaje</div>
              <div style={{ fontWeight: 700, fontSize: '0.98rem', color: '#0f172a', marginBottom: '2px' }}>
                {nombreTitular}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                {dniTitular ? `DNI ${dniTitular}` : 'DNI s/d'}
                {telTitular ? ` · ${telTitular}` : ''}
              </div>
              {emailTitular && <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{emailTitular}</div>}
            </div>

            <div className="panel-inset" style={{ margin: 0 }}>
              <div className="metric-label">Viaje contratado</div>
              <div style={{ fontWeight: 700, fontSize: '0.98rem', color: '#0f172a', marginBottom: '2px' }}>
                <MapPin size={13} style={{ verticalAlign: 'middle', marginRight: '4px', color: '#1d4ed8' }} />
                {quote.destino || 'Sin destino'}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                <Calendar size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                Salida: <strong>{quote.fechaViajeInicio ? formatFechaLarga(quote.fechaViajeInicio) : '—'}</strong> · Regreso:{' '}
                <strong>{quote.fechaViajeFin ? formatFechaLarga(quote.fechaViajeFin) : '—'}</strong>
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                <Users size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                {Number(quote.pax) || 1} pasajero(s) · Moneda {moneda}
              </div>
            </div>
          </div>

          {/* 3 KPIs de cuenta */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.75rem' }}>
            <div className="metric-card">
              <div className="metric-label">Total del viaje</div>
              <div className="metric-value">{formatearMonto(totalVenta, moneda)}</div>
              <div className="metric-sub">Precio acordado</div>
            </div>
            <div className="metric-card highlight-profit">
              <div className="metric-label">Total abonado</div>
              <div className="metric-value" style={{ color: '#15803d' }}>{formatearMonto(totalPagado, moneda)}</div>
              <div className="metric-sub">{pctPagado}% del total pagado</div>
            </div>
            <div className={`metric-card ${saldoPendiente > 0.005 ? 'highlight-warning' : ''}`}>
              <div className="metric-label">Saldo pendiente</div>
              <div className="metric-value" style={{ color: saldoPendiente > 0.005 ? '#dc2626' : '#15803d' }}>
                {formatearMonto(saldoPendiente, moneda)}
              </div>
              <div className="metric-sub">{saldoPendiente <= 0.005 ? 'Viaje 100% cancelado' : 'Resta abonar'}</div>
            </div>
          </div>

          {/* Barra de progreso */}
          <div style={{ background: '#e2e8f0', borderRadius: '999px', height: '8px', overflow: 'hidden' }}>
            <div style={{ width: `${pctPagado}%`, height: '100%', background: '#1d4ed8', transition: 'width 0.3s ease' }} />
          </div>

          {/* Servicios incluidos (vista comercial sin costos internos) */}
          {servicios.length > 0 && (
            <div className="panel-inset" style={{ margin: 0 }}>
              <div className="metric-label" style={{ marginBottom: '6px' }}>Servicios incluidos</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                {servicios.map((s) => (
                  <span
                    key={s.id}
                    style={{
                      fontSize: '0.78rem',
                      padding: '4px 10px',
                      borderRadius: '999px',
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      color: '#0f172a'
                    }}
                  >
                    <strong>{SECCION_LABEL[s.tipo] || s.tipoServicioNombre || s.tipo}:</strong> {s.nombre || s.descripcion}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Plan de cuotas */}
          <div>
            <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.88rem', color: '#0f172a' }}>
              Plan de pagos acordado ({cuotas.length} cuotas)
            </h4>
            {cuotas.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Sin plan de cuotas definido.</div>
            ) : (
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th>Cuota</th>
                      <th>Vencimiento</th>
                      <th style={{ textAlign: 'right' }}>Importe</th>
                      <th style={{ textAlign: 'right' }}>Abonado</th>
                      <th style={{ textAlign: 'right' }}>Saldo</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cuotas.map((c, idx) => {
                      const vto = c.fechaPactada || c.fechaVencimiento || '';
                      const saldo = Math.max(0, (Number(c.importe) || 0) - (Number(c.importeCobrado) || 0));
                      const vencida = saldo > 0.005 && vto && vto < hoy;
                      return (
                        <tr key={c.id || idx}>
                          <td><strong>{c.concepto || `Cuota ${c.numero || idx + 1}`}</strong></td>
                          <td>{vto ? formatFechaLarga(vto) : '—'}</td>
                          <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(c.importe, moneda)}</td>
                          <td className="mono" style={{ textAlign: 'right', color: '#15803d' }}>
                            {formatearMonto(c.importeCobrado || 0, moneda)}
                          </td>
                          <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                            {formatearMonto(saldo, moneda)}
                          </td>
                          <td>
                            {saldo <= 0.005 ? (
                              <span className="badge badge-success"><CheckCircle2 size={11} /> Pagada</span>
                            ) : vencida ? (
                              <span className="badge badge-danger"><AlertTriangle size={11} /> Vencida</span>
                            ) : (
                              <span className="badge badge-info"><Clock size={11} /> Pendiente</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Comprobantes / recibos de cobro */}
          <div>
            <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.88rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Receipt size={15} /> Recibos y pagos registrados ({pagosViaje.length})
            </h4>
            {pagosViaje.length === 0 ? (
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Todavía no se registraron cobros para este viaje.
              </div>
            ) : (
              <div className="jf-table-wrap">
                <table className="jf-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Recibo / Comprobante</th>
                      <th>Medio</th>
                      <th>Concepto</th>
                      <th style={{ textAlign: 'right' }}>Importe</th>
                      <th style={{ textAlign: 'right' }}>Comprobante</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagosViaje.map((p) => (
                      <tr key={p.id}>
                        <td>{p.fecha ? formatFechaLarga(p.fecha) : '—'}</td>
                        <td className="mono">{p.numeroOperacion || p.comprobante || '—'}</td>
                        <td>{p.medio || 'Transferencia'}</td>
                        <td>{p.cuotaConcepto || p.nota || 'Pago de viaje'}</td>
                        <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: '#15803d' }}>
                          {formatearMonto(Number(p.monto) || 0, p.moneda || moneda)}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '2px 8px', fontSize: '0.73rem' }}
                            onClick={() => imprimirReciboCobro({ pago: p, quote, cliente })}
                            title="Reimprimir Recibo X (No válido como factura)"
                          >
                            <Printer size={12} /> Recibo
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Este documento oculta costos netos internos y proveedores.
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Cerrar</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={imprimirPDF}>
              <Printer size={14} /> Imprimir / Guardar PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
