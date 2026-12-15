// reciboPrintService.js - Impresión / Reimpresión de Recibo X (Documento no válido como factura) con identidad Jure Travel
import { formatFechaLarga, formatearMonto, hoyISO } from './calendarioService';
import logoJureTravel from '../assets/jure-travel-logo.png';

function escaparHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function imprimirReciboCobro({ pago, quote = null, cliente = null }) {
  if (!pago) return;
  const win = window.open('', '_blank', 'width=860,height=760');
  if (!win) return;

  const logoAbsUrl = new URL(logoJureTravel, window.location.origin).href;
  const moneda = pago.moneda || quote?.moneda || 'USD';
  const monto = Number(pago.monto) || 0;
  const numeroRecibo = pago.numeroOperacion || pago.comprobante || `REC-${String(pago.id || '').slice(0, 8)}`;
  const fechaPago = pago.fecha ? formatFechaLarga(pago.fecha) : formatFechaLarga(hoyISO());
  const nombreTitular =
    pago.cliente ||
    quote?.cliente ||
    cliente?.nombre ||
    `${cliente?.nombrePila || ''} ${cliente?.apellido || ''}`.trim() ||
    'Cliente';
  const dniTitular = quote?.dniCliente || cliente?.documento || '';
  const telTitular = quote?.telefonoCliente || cliente?.telefono || '';
  const ticket =
    pago.codigoTicket ||
    quote?.codigoTicket ||
    (pago.cotizacionId ? String(pago.cotizacionId).replace(/^COT-/, 'TK-') : '');
  const destino = quote?.destino || '';
  const apps =
    Array.isArray(pago.aplicaciones) && pago.aplicaciones.length > 0
      ? pago.aplicaciones
      : [{ concepto: pago.cuotaConcepto || pago.nota || 'Pago de viaje', monto }];

  const filasDetalle = apps
    .map(
      (a) => `
      <tr>
        <td><strong>${escaparHtml(a.concepto || 'Pago de cuota')}</strong></td>
        <td>${escaparHtml(pago.medio || 'Transferencia')}</td>
        <td class="num"><strong>${escaparHtml(formatearMonto(Number(a.monto) || monto, moneda))}</strong></td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Recibo ${escaparHtml(numeroRecibo)} · ${escaparHtml(nombreTitular)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Segoe UI', system-ui, -apple-system, Arial, sans-serif; color: #0B2240; margin: 0; padding: 24px; background: #f8fafc; font-size: 12.5px; line-height: 1.48; }
    .sheet { max-width: 730px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 14px; overflow: hidden; box-shadow: 0 8px 28px rgba(11, 34, 64, 0.08); }
    .brand-bar { height: 6px; background: linear-gradient(90deg, #0B2240 0%, #0B2240 68%, #F47B20 68%, #F47B20 100%); }
    .sheet-inner { padding: 24px 28px; }
    .top { display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 18px; gap: 16px; }
    .brand-wrap { display: flex; align-items: center; gap: 12px; }
    .brand-logo { height: 60px; width: auto; object-fit: contain; display: block; }
    .brand-info { font-size: 11px; color: #64748b; }
    .brand-title { font-size: 13px; font-weight: 800; color: #0B2240; text-transform: uppercase; letter-spacing: 0.04em; }
    .x-box { text-align: center; border: 2px solid #0B2240; border-radius: 10px; padding: 6px 14px; background: #fff7ed; }
    .x-letter { font-size: 22px; font-weight: 900; color: #0B2240; line-height: 1; }
    .x-sub { font-size: 8.5px; font-weight: 800; color: #F47B20; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 3px; }
    .meta { text-align: right; }
    .rec-pill { display: inline-block; background: #0B2240; color: #ffffff; font-weight: 800; font-size: 12px; padding: 4px 12px; border-radius: 999px; font-variant-numeric: tabular-nums; }
    .meta-date { margin-top: 6px; font-size: 12px; color: #475569; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 18px; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-left: 3.5px solid #0B2240; border-radius: 10px; padding: 11px 14px; }
    .box--orange { border-left-color: #F47B20; }
    .label { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #64748b; letter-spacing: 0.06em; margin-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0 18px; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden; }
    th, td { padding: 10px 12px; text-align: left; border-bottom: 1px solid #e2e8f0; }
    th { background: #0B2240; color: #ffffff; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700; }
    tbody tr:last-child td { border-bottom: none; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .total-bar { display: flex; justify-content: space-between; align-items: center; background: linear-gradient(135deg, #0B2240 0%, #143663 100%); color: #ffffff; border-radius: 12px; padding: 14px 18px; margin-bottom: 16px; }
    .total-label { font-size: 11px; font-weight: 700; color: #fed7aa; text-transform: uppercase; letter-spacing: 0.05em; }
    .total-val { font-size: 24px; font-weight: 900; color: #ffffff; font-variant-numeric: tabular-nums; }
    .note-obs { font-size: 11.5px; color: #e2e8f0; margin-top: 3px; }
    .disclaimer { text-align: center; font-size: 10.5px; font-weight: 700; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 12px; margin-top: 12px; text-transform: uppercase; letter-spacing: 0.05em; }
    @media print { body { background: #fff; padding: 0; } .sheet { box-shadow: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="brand-bar"></div>
    <div class="sheet-inner">
      <div class="top">
        <div class="brand-wrap">
          <img src="${logoAbsUrl}" alt="Jure Travel" class="brand-logo" />
          <div class="brand-info">
            <div class="brand-title">Recibo de Pago</div>
            <div>Comprobante oficial de cobro · ${escaparHtml(moneda)}</div>
          </div>
        </div>
        <div class="x-box">
          <div class="x-letter">X</div>
          <div class="x-sub">No válido como factura</div>
        </div>
        <div class="meta">
          <div class="rec-pill">${escaparHtml(numeroRecibo)}</div>
          <div class="meta-date">Fecha: <strong>${escaparHtml(fechaPago)}</strong></div>
        </div>
      </div>

      <div class="grid">
        <div class="box">
          <div class="label">Recibimos de</div>
          <div><strong style="font-size:14px;">${escaparHtml(nombreTitular)}</strong></div>
          ${dniTitular ? `<div style="color:#475569;">DNI ${escaparHtml(dniTitular)}</div>` : ''}
          ${telTitular ? `<div style="color:#64748b;font-size:11.5px;">${escaparHtml(telTitular)}</div>` : ''}
        </div>
        <div class="box box--orange">
          <div class="label">Operación / Viaje</div>
          <div>${ticket ? `<strong style="color:#0B2240;">Ticket ${escaparHtml(ticket)}</strong>` : '<strong>Pago de operación</strong>'}</div>
          ${destino ? `<div style="font-size:12px;color:#475569;">${escaparHtml(destino)}</div>` : ''}
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Concepto / Cuota imputada</th>
            <th>Medio de pago</th>
            <th class="num">Importe</th>
          </tr>
        </thead>
        <tbody>${filasDetalle}</tbody>
      </table>

      <div class="total-bar">
        <div>
          <div class="total-label">Total recibido · ${escaparHtml(pago.medio || 'Transferencia')}</div>
          ${pago.nota ? `<div class="note-obs">Observación: ${escaparHtml(pago.nota)}</div>` : ''}
        </div>
        <div class="total-val">${escaparHtml(formatearMonto(monto, moneda))}</div>
      </div>

      <div class="disclaimer">
        Documento no válido como factura · Comprobante de recepción de pago · Jure Travel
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
}
