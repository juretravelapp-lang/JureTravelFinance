// ReportesView.jsx - Informes financieros ejecutivos con vista previa, filtros por período y exportación CSV
import React, { useMemo, useState } from 'react';
import {
  FileText,
  Download,
  Printer,
  Search,
  TrendingUp,
  ArrowDownCircle,
  ArrowUpCircle,
  Wallet,
  CalendarDays,
  Plane,
  Building2,
  Users
} from 'lucide-react';
import '../Cobranzas/calendarios.css';
import {
  construirAgendaPagos,
  formatearMonto,
  hoyISO,
  mesDeISO
} from '../../services/calendarioService';
import {
  derivarCobrosDesdeCotizaciones,
  imputarPagosPorViaje,
  ventaTotalCotizacion
} from '../../services/cobroService';
import { shiftMes } from '../../services/ttoService';

const TIPOS_REPORTE = [
  { id: 'rentabilidad', label: 'Rentabilidad por viaje', Icon: TrendingUp },
  { id: 'cobros', label: 'Cobros a clientes', Icon: ArrowDownCircle },
  { id: 'pagos', label: 'Pagos a proveedores', Icon: ArrowUpCircle },
  { id: 'vencimientos', label: 'Vencimientos TTOO', Icon: CalendarDays },
  { id: 'ccClientes', label: 'CC Clientes', Icon: Users },
  { id: 'otrosMovimientos', label: 'Otros ingresos y gastos', Icon: Wallet }
];

const PERIODOS = [
  { id: 'todo', label: 'Todo el historial' },
  { id: 'mes_actual', label: 'Mes actual' },
  { id: 'mes_anterior', label: 'Mes anterior' },
  { id: 'ultimos_90', label: 'Últimos 90 días' },
  { id: 'anio_actual', label: 'Año actual' },
  { id: 'personalizado', label: 'Personalizado' }
];

function descargarCSV(nombre, columnas, filas) {
  if (!filas || filas.length === 0) return;
  const encabezado = columnas.map((c) => c.label).join(';');
  const cuerpo = filas
    .map((f) =>
      columnas
        .map((c) => {
          const val = c.csvValue ? c.csvValue(f) : f[c.key];
          return `"${String(val ?? '').replace(/"/g, '""')}"`;
        })
        .join(';')
    )
    .join('\n');
  const csv = `\uFEFF${encabezado}\n${cuerpo}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

function rangoPorPeriodo(periodo, hoy, desdeCustom, hastaCustom) {
  if (periodo === 'mes_actual') {
    const m = mesDeISO(hoy);
    return { inicio: `${m}-01`, fin: `${m}-31` };
  }
  if (periodo === 'mes_anterior') {
    const m = shiftMes(mesDeISO(hoy), -1);
    return { inicio: `${m}-01`, fin: `${m}-31` };
  }
  if (periodo === 'ultimos_90') {
    const [y, m, d] = hoy.split('-').map(Number);
    const dt = new Date(y, m - 1, d - 90);
    const inicio = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    return { inicio, fin: hoy };
  }
  if (periodo === 'anio_actual') {
    const y = hoy.slice(0, 4);
    return { inicio: `${y}-01-01`, fin: `${y}-12-31` };
  }
  if (periodo === 'personalizado') {
    return { inicio: desdeCustom || '', fin: hastaCustom || '' };
  }
  return { inicio: '', fin: '' };
}

function enRangoFecha(fecha, rango) {
  if (!rango.inicio && !rango.fin) return true;
  const f = String(fecha || '').slice(0, 10);
  if (!f) return false;
  if (rango.inicio && f < rango.inicio) return false;
  if (rango.fin && f > rango.fin) return false;
  return true;
}

function formatFechaCorta(iso) {
  if (!iso) return '—';
  const f = String(iso).slice(0, 10);
  return f.includes('-') ? f.split('-').reverse().join('/') : f;
}

function ticketDe(cotizacionId, codigoTicket) {
  if (codigoTicket) return codigoTicket;
  if (!cotizacionId) return '—';
  return String(cotizacionId).replace(/^COT-/, 'TK-');
}

export default function ReportesView({
  cotizaciones = [],
  pagosClientes = [],
  pagosTTOO = [],
  pagosTTOOManuales = [],
  configMensual = [],
  movimientosCaja = [],
  onAbrirFicha
}) {
  const hoy = hoyISO();
  const [reporte, setReporte] = useState('rentabilidad');
  const [periodo, setPeriodo] = useState('todo');
  const [desdeCustom, setDesdeCustom] = useState('');
  const [hastaCustom, setHastaCustom] = useState('');
  const [busqueda, setBusqueda] = useState('');

  const rango = useMemo(
    () => rangoPorPeriodo(periodo, hoy, desdeCustom, hastaCustom),
    [periodo, hoy, desdeCustom, hastaCustom]
  );

  const q = busqueda.trim().toLowerCase();

  const agendaTTOO = useMemo(() => {
    try {
      return construirAgendaPagos({ cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO }) || [];
    } catch {
      return [];
    }
  }, [cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO]);

  const cobrosImputados = useMemo(() => {
    const base = derivarCobrosDesdeCotizaciones(cotizaciones);
    return imputarPagosPorViaje(base, pagosClientes);
  }, [cotizaciones, pagosClientes]);

  // Datos base para Rentabilidad por Viaje y KPIs globales
  const viajesConsolidados = useMemo(() => {
    const ttooPorViaje = new Map();
    agendaTTOO.forEach((o) => {
      if (!o.cotizacionId) return;
      const prev = ttooPorViaje.get(o.cotizacionId) || { neto: 0, pagado: 0, saldo: 0 };
      prev.neto += Number(o.montoTotal) || 0;
      prev.pagado += Number(o.pagado) || 0;
      prev.saldo += Math.max(Number(o.saldo) || 0, 0);
      ttooPorViaje.set(o.cotizacionId, prev);
    });

    const cobroPorViaje = new Map();
    cobrosImputados.forEach((c) => {
      cobroPorViaje.set(c.cotizacionId, c);
    });

    return (cotizaciones || [])
      .map((cot) => {
        const fechaRef = String(cot.fechaCotizacion || cot.fechaViajeInicio || '').slice(0, 10);
        const venta = ventaTotalCotizacion(cot);
        const ttoo = ttooPorViaje.get(cot.id) || { neto: 0, pagado: 0, saldo: 0 };
        const cob = cobroPorViaje.get(cot.id);
        const cobrado = cob ? Number(cob.pagado) || 0 : 0;
        const saldoCliente = cob ? Math.max(Number(cob.saldo) || 0, 0) : Math.max(venta - cobrado, 0);
        const margen = venta - ttoo.neto;
        const margenPct = venta > 0 ? (margen / venta) * 100 : 0;
        return {
          id: cot.id,
          ticket: ticketDe(cot.id, cot.codigoTicket),
          fecha: fechaRef,
          cliente: cot.cliente || 'Sin cliente',
          destino: cot.destino || 'Viaje',
          moneda: cot.moneda || 'USD',
          venta,
          costoNeto: ttoo.neto,
          margen,
          margenPct,
          cobrado,
          saldoCliente,
          pagadoTTOO: ttoo.pagado,
          saldoTTOO: ttoo.saldo
        };
      })
      .filter((v) => enRangoFecha(v.fecha, rango))
      .filter((v) => {
        if (!q) return true;
        return `${v.ticket} ${v.cliente} ${v.destino}`.toLowerCase().includes(q);
      })
      .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));
  }, [cotizaciones, agendaTTOO, cobrosImputados, rango, q]);

  const cobrosFiltrados = useMemo(() => {
    return (pagosClientes || [])
      .map((p) => ({
        id: p.id,
        fecha: String(p.fecha || '').slice(0, 10),
        comprobante: p.numeroOperacion || '—',
        cliente: p.cliente || 'Sin cliente',
        cotizacionId: p.cotizacionId || p.ventaId || '',
        ticket: ticketDe(p.cotizacionId || p.ventaId, p.codigoTicket),
        concepto: p.cuotaConcepto || p.concepto || p.nota || 'Cobro de viaje',
        medio: p.medio || 'Transferencia',
        moneda: p.moneda || 'USD',
        monto: Number(p.equivalente) > 0 ? Number(p.equivalente) : (Number(p.monto) || 0)
      }))
      .filter((p) => enRangoFecha(p.fecha, rango))
      .filter((p) => {
        if (!q) return true;
        return `${p.comprobante} ${p.cliente} ${p.ticket} ${p.concepto}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [pagosClientes, rango, q]);

  const pagosTTOOFiltrados = useMemo(() => {
    return (pagosTTOO || [])
      .concat(pagosTTOOManuales || [])
      .map((p) => ({
        id: p.id,
        fecha: String(p.fecha || '').slice(0, 10),
        proveedor: p.proveedor || 'Sin proveedor',
        cotizacionId: p.cotizacionId || '',
        ticket: ticketDe(p.cotizacionId, p.codigoTicket),
        cliente: p.cliente || '—',
        concepto: p.concepto || 'Pago a proveedor',
        medio: p.medio || 'Transferencia',
        esAdelanto: Boolean(p.esAdelantoAgencia),
        moneda: p.moneda || 'USD',
        monto: Number(p.monto) || 0
      }))
      .filter((p) => enRangoFecha(p.fecha, rango))
      .filter((p) => {
        if (!q) return true;
        return `${p.proveedor} ${p.cliente} ${p.ticket} ${p.concepto}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [pagosTTOO, pagosTTOOManuales, rango, q]);

  const vencimientosFiltrados = useMemo(() => {
    return agendaTTOO
      .map((o) => {
        const saldo = Math.max(Number(o.saldo) || 0, 0);
        const pagado = o.estado === 'Pagado' || saldo <= 0.005;
        const vencido = !pagado && Boolean(o.fechaVencimiento && o.fechaVencimiento < hoy);
        return {
          clave: o.clave,
          fecha: String(o.fechaVencimiento || '').slice(0, 10),
          proveedor: o.proveedor || 'Sin proveedor',
          cotizacionId: o.cotizacionId || '',
          ticket: ticketDe(o.cotizacionId, o.codigoTicket),
          cliente: o.cliente || '—',
          servicio: o.seccionLabel || o.concepto || 'Servicio',
          montoTotal: Number(o.montoTotal) || 0,
          pagado: Number(o.pagado) || 0,
          saldo,
          moneda: o.moneda || 'USD',
          estadoLabel: pagado ? 'Pagado' : vencido ? 'Vencido' : o.estado === 'Parcial' ? 'Parcial' : 'Pendiente'
        };
      })
      .filter((o) => enRangoFecha(o.fecha, rango))
      .filter((o) => {
        if (!q) return true;
        return `${o.proveedor} ${o.cliente} ${o.ticket} ${o.servicio}`.toLowerCase().includes(q);
      })
      .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999'));
  }, [agendaTTOO, hoy, rango, q]);

  const otrosMovimientosFiltrados = useMemo(() => {
    return (movimientosCaja || [])
      .filter((m) => m && !m.anulado && (m.tipo === 'ingreso' || m.tipo === 'egreso'))
      .filter((m) => !['cobro_cliente', 'pago_proveedor', 'apertura', 'transferencia'].includes(m.origen))
      .map((m) => ({
        id: m.id,
        fecha: String(m.fecha || '').slice(0, 10),
        tipo: m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso',
        categoria: m.categoria || 'General',
        concepto: m.concepto || m.descripcion || 'Movimiento de caja',
        cotizacionId: m.cotizacionId || '',
        ticket: m.cotizacionId ? ticketDe(m.cotizacionId) : '—',
        moneda: m.moneda || 'USD',
        monto: Number(m.monto) || 0
      }))
      .filter((m) => enRangoFecha(m.fecha, rango))
      .filter((m) => {
        if (!q) return true;
        return `${m.categoria} ${m.concepto} ${m.ticket} ${m.tipo}`.toLowerCase().includes(q);
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [movimientosCaja, rango, q]);

  // KPIs ejecutivos reactivos al período y búsqueda
  const kpis = useMemo(() => {
    const ventas = viajesConsolidados.reduce((s, v) => s + v.venta, 0);
    const costos = viajesConsolidados.reduce((s, v) => s + v.costoNeto, 0);
    const margen = ventas - costos;
    const margenPct = ventas > 0 ? (margen / ventas) * 100 : 0;
    const cobradoReal = cobrosFiltrados.reduce((s, c) => s + c.monto, 0);
    const pagadoReal = pagosTTOOFiltrados.reduce((s, p) => s + p.monto, 0);
    const porCobrar = viajesConsolidados.reduce((s, v) => s + v.saldoCliente, 0);
    const porPagar = viajesConsolidados.reduce((s, v) => s + v.saldoTTOO, 0);
    return { ventas, costos, margen, margenPct, cobradoReal, pagadoReal, porCobrar, porPagar };
  }, [viajesConsolidados, cobrosFiltrados, pagosTTOOFiltrados]);

  // Definición de columnas y filas por reporte activo
  const reporteActual = useMemo(() => {
    if (reporte === 'rentabilidad') {
      return {
        archivo: `rentabilidad_viajes_${hoy}.csv`,
        titulo: 'Rentabilidad por viaje (Venta vs. Costo neto TTOO)',
        subtitulo: `${viajesConsolidados.length} viaje(s) en el período seleccionado`,
        columnas: [
          { key: 'ticket', label: 'Ticket' },
          { key: 'cliente', label: 'Cliente' },
          { key: 'destino', label: 'Destino' },
          { key: 'venta', label: 'Venta', align: 'right', money: true },
          { key: 'cobrado', label: 'Cobrado', align: 'right', money: true },
          { key: 'saldoCliente', label: 'Por Cobrar', align: 'right', money: true },
          { key: 'costoNeto', label: 'Costo Neto', align: 'right', money: true },
          { key: 'pagadoTTOO', label: 'Pagado TTOO', align: 'right', money: true },
          { key: 'saldoTTOO', label: 'Saldo TTOO', align: 'right', money: true },
          { key: 'margen', label: 'Margen', align: 'right', money: true }
        ],
        filas: viajesConsolidados,
        totales: {
          venta: viajesConsolidados.reduce((s, r) => s + r.venta, 0),
          cobrado: viajesConsolidados.reduce((s, r) => s + r.cobrado, 0),
          saldoCliente: viajesConsolidados.reduce((s, r) => s + r.saldoCliente, 0),
          costoNeto: viajesConsolidados.reduce((s, r) => s + r.costoNeto, 0),
          pagadoTTOO: viajesConsolidados.reduce((s, r) => s + r.pagadoTTOO, 0),
          saldoTTOO: viajesConsolidados.reduce((s, r) => s + r.saldoTTOO, 0),
          margen: viajesConsolidados.reduce((s, r) => s + r.margen, 0)
        }
      };
    }
    if (reporte === 'cobros') {
      return {
        archivo: `cobros_clientes_${hoy}.csv`,
        titulo: 'Detalle de cobros a clientes',
        subtitulo: `${cobrosFiltrados.length} cobro(s) registrado(s)`,
        columnas: [
          { key: 'fecha', label: 'Fecha', csvValue: (r) => r.fecha },
          { key: 'comprobante', label: 'Comprobante' },
          { key: 'cliente', label: 'Cliente' },
          { key: 'ticket', label: 'Ticket' },
          { key: 'concepto', label: 'Concepto' },
          { key: 'medio', label: 'Medio' },
          { key: 'monto', label: 'Importe', align: 'right', money: true }
        ],
        filas: cobrosFiltrados,
        totales: { monto: cobrosFiltrados.reduce((s, r) => s + r.monto, 0) }
      };
    }
    if (reporte === 'pagos') {
      return {
        archivo: `pagos_proveedores_${hoy}.csv`,
        titulo: 'Detalle de pagos a proveedores (TTOO)',
        subtitulo: `${pagosTTOOFiltrados.length} pago(s) registrado(s)`,
        columnas: [
          { key: 'fecha', label: 'Fecha', csvValue: (r) => r.fecha },
          { key: 'proveedor', label: 'Proveedor' },
          { key: 'ticket', label: 'Ticket' },
          { key: 'cliente', label: 'Cliente' },
          { key: 'concepto', label: 'Servicio / Concepto' },
          { key: 'medio', label: 'Medio' },
          { key: 'monto', label: 'Importe', align: 'right', money: true }
        ],
        filas: pagosTTOOFiltrados,
        totales: { monto: pagosTTOOFiltrados.reduce((s, r) => s + r.monto, 0) }
      };
    }
    if (reporte === 'vencimientos') {
      return {
        archivo: `vencimientos_ttoo_${hoy}.csv`,
        titulo: 'Vencimientos y deuda con proveedores',
        subtitulo: `${vencimientosFiltrados.length} obligación(es)`,
        columnas: [
          { key: 'fecha', label: 'Vencimiento', csvValue: (r) => r.fecha },
          { key: 'proveedor', label: 'Proveedor' },
          { key: 'ticket', label: 'Ticket' },
          { key: 'cliente', label: 'Cliente' },
          { key: 'servicio', label: 'Servicio' },
          { key: 'montoTotal', label: 'Importe Neto', align: 'right', money: true },
          { key: 'pagado', label: 'Pagado', align: 'right', money: true },
          { key: 'saldo', label: 'Saldo', align: 'right', money: true },
          { key: 'estadoLabel', label: 'Estado' }
        ],
        filas: vencimientosFiltrados,
        totales: {
          montoTotal: vencimientosFiltrados.reduce((s, r) => s + r.montoTotal, 0),
          pagado: vencimientosFiltrados.reduce((s, r) => s + r.pagado, 0),
          saldo: vencimientosFiltrados.reduce((s, r) => s + r.saldo, 0)
        }
      };
    }
    if (reporte === 'ccClientes') {
      return {
        archivo: `cc_clientes_${hoy}.csv`,
        titulo: 'Cuenta corriente consolidada de clientes',
        subtitulo: `${viajesConsolidados.length} operación(es)`,
        columnas: [
          { key: 'cliente', label: 'Cliente' },
          { key: 'ticket', label: 'Ticket' },
          { key: 'destino', label: 'Destino' },
          { key: 'venta', label: 'Total Venta', align: 'right', money: true },
          { key: 'cobrado', label: 'Cobrado', align: 'right', money: true },
          { key: 'saldoCliente', label: 'Saldo Pendiente', align: 'right', money: true }
        ],
        filas: viajesConsolidados,
        totales: {
          venta: viajesConsolidados.reduce((s, r) => s + r.venta, 0),
          cobrado: viajesConsolidados.reduce((s, r) => s + r.cobrado, 0),
          saldoCliente: viajesConsolidados.reduce((s, r) => s + r.saldoCliente, 0)
        }
      };
    }
    return {
      archivo: `otros_ingresos_gastos_${hoy}.csv`,
      titulo: 'Otros ingresos y gastos de la agencia',
      subtitulo: `${otrosMovimientosFiltrados.length} movimiento(s)`,
      columnas: [
        { key: 'fecha', label: 'Fecha', csvValue: (r) => r.fecha },
        { key: 'tipo', label: 'Tipo' },
        { key: 'categoria', label: 'Categoría' },
        { key: 'concepto', label: 'Concepto' },
        { key: 'ticket', label: 'Ticket Vinculado' },
        { key: 'monto', label: 'Importe', align: 'right', money: true }
      ],
      filas: otrosMovimientosFiltrados,
      totales: {
        monto: otrosMovimientosFiltrados.reduce(
          (s, r) => s + (r.tipo === 'Ingreso' ? r.monto : -r.monto),
          0
        )
      }
    };
  }, [reporte, hoy, viajesConsolidados, cobrosFiltrados, pagosTTOOFiltrados, vencimientosFiltrados, otrosMovimientosFiltrados]);

  return (
    <div className="cal-shell">
      <header className="cal-topbar">
        <div>
          <div className="cal-eyebrow">Tesorería · Inteligencia y Auditoría</div>
          <h2 className="cal-title">
            <FileText size={20} color="var(--primary)" />
            Informes financieros
          </h2>
        </div>

        <div className="cal-topbar-right">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => window.print()}
          >
            <Printer size={14} /> Imprimir / PDF
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={reporteActual.filas.length === 0}
            onClick={() => descargarCSV(reporteActual.archivo, reporteActual.columnas, reporteActual.filas)}
          >
            <Download size={14} /> Exportar CSV ({reporteActual.filas.length})
          </button>
        </div>
      </header>

      {/* 4 KPIs ejecutivos */}
      <div className="cal-kpi-strip" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="cal-kpi-cell cal-kpi-cell--hero">
          <div className="cal-kpi-label">
            <span>Facturación (Ventas)</span>
            <Plane size={14} />
          </div>
          <div className="cal-kpi-value">{formatearMonto(kpis.ventas, 'USD')}</div>
          <div className="cal-kpi-sub">{viajesConsolidados.length} viaje(s) en el período</div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">
            <span>Margen bruto estimado</span>
            <TrendingUp size={14} color="var(--success)" />
          </div>
          <div className="cal-kpi-value" style={{ color: kpis.margen >= 0 ? 'var(--success)' : '#dc2626' }}>
            {formatearMonto(kpis.margen, 'USD')}
          </div>
          <div className="cal-kpi-sub">
            Neto TTOO: {formatearMonto(kpis.costos, 'USD')} · {kpis.margenPct.toFixed(1)}%
          </div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">
            <span>Flujo real de caja</span>
            <Wallet size={14} color="var(--primary)" />
          </div>
          <div className="cal-kpi-value" style={{ color: 'var(--jure-navy)', fontSize: '1.08rem' }}>
            +{formatearMonto(kpis.cobradoReal, 'USD')}
          </div>
          <div className="cal-kpi-sub">
            Pagado TTOO: -{formatearMonto(kpis.pagadoReal, 'USD')}
          </div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">
            <span>Cartera pendiente</span>
            <Building2 size={14} />
          </div>
          <div className="cal-kpi-value" style={{ color: 'var(--primary)', fontSize: '1.08rem' }}>
            {formatearMonto(kpis.porCobrar, 'USD')}
          </div>
          <div className="cal-kpi-sub">
            Por pagar a TTOO: {formatearMonto(kpis.porPagar, 'USD')}
          </div>
        </div>
      </div>

      {/* Selector de informe + filtros de período y búsqueda */}
      <div className="cal-toolbar">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
          {TIPOS_REPORTE.map((t) => {
            const Icon = t.Icon;
            const activo = reporte === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`btn btn-sm ${activo ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setReporte(t.id)}
              >
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="cal-toolbar-head" style={{ gap: '10px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              Período:
            </span>
            {PERIODOS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`btn btn-sm ${periodo === p.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setPeriodo(p.id)}
              >
                {p.label}
              </button>
            ))}
            {periodo === 'personalizado' && (
              <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center', marginLeft: '4px' }}>
                <input
                  type="date"
                  className="input-field"
                  style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                  value={desdeCustom}
                  onChange={(e) => setDesdeCustom(e.target.value)}
                />
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>a</span>
                <input
                  type="date"
                  className="input-field"
                  style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                  value={hastaCustom}
                  onChange={(e) => setHastaCustom(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="bil-search" style={{ maxWidth: '280px', flex: '1 1 220px' }}>
            <Search size={14} />
            <input
              type="text"
              className="input-field"
              placeholder="Buscar cliente, proveedor o ticket..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Tabla de vista previa en vivo */}
      <div className="cal-surface" style={{ padding: '1rem 1.2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h3 className="card-title" style={{ margin: 0 }}>{reporteActual.titulo}</h3>
            <p className="card-subtitle" style={{ margin: 0 }}>{reporteActual.subtitulo}</p>
          </div>
        </div>

        {reporteActual.filas.length === 0 ? (
          <div className="empty-state" style={{ padding: '32px 12px' }}>
            <div className="empty-state-icon"><FileText size={24} /></div>
            <h3>Sin registros para este informe</h3>
            <p>Probá cambiando el período o limpiando el buscador.</p>
          </div>
        ) : (
          <div className="jf-table-wrap">
            <table className="jf-table">
              <thead>
                <tr>
                  {reporteActual.columnas.map((col) => (
                    <th key={col.key} scope="col" style={{ textAlign: col.align || 'left' }}>
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {reporteActual.filas.map((fila, idx) => (
                  <tr key={fila.id || fila.clave || idx}>
                    {reporteActual.columnas.map((col) => {
                      const val = fila[col.key];
                      if (col.key === 'ticket' && fila.cotizacionId && val !== '—') {
                        return (
                          <td key={col.key}>
                            <button
                              type="button"
                              className="badge badge-neutral mono jf-link"
                              onClick={() => onAbrirFicha?.(fila.cotizacionId)}
                            >
                              {val}
                            </button>
                          </td>
                        );
                      }
                      if (col.key === 'fecha') {
                        return <td key={col.key} className="mono">{formatFechaCorta(val)}</td>;
                      }
                      if (col.key === 'estadoLabel' || col.key === 'tipo') {
                        const cls =
                          val === 'Pagado' || val === 'Ingreso'
                            ? 'badge-success'
                            : val === 'Vencido' || val === 'Egreso'
                              ? 'badge-danger'
                              : val === 'Parcial'
                                ? 'badge-warning'
                                : 'badge-info';
                        return (
                          <td key={col.key}>
                            <span className={`badge ${cls}`}>{val}</span>
                          </td>
                        );
                      }
                      if (col.money) {
                        const color =
                          col.key === 'margen'
                            ? Number(val) >= 0 ? 'var(--success)' : '#dc2626'
                            : col.key === 'saldoCliente' || col.key === 'saldo' || col.key === 'saldoTTOO'
                              ? Number(val) > 0.005 ? '#dc2626' : 'var(--success)'
                              : undefined;
                        return (
                          <td key={col.key} className="mono" style={{ textAlign: 'right', fontWeight: 600, color }}>
                            {formatearMonto(val, fila.moneda || 'USD')}
                          </td>
                        );
                      }
                      return <td key={col.key}>{val ?? '—'}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: 'var(--bg-subtle)', fontWeight: 700 }}>
                  {reporteActual.columnas.map((col, i) => {
                    if (i === 0) return <td key={col.key}>TOTAL ({reporteActual.filas.length})</td>;
                    if (col.money && Object.prototype.hasOwnProperty.call(reporteActual.totales, col.key)) {
                      return (
                        <td key={col.key} className="mono" style={{ textAlign: 'right', color: 'var(--jure-navy)' }}>
                          {formatearMonto(reporteActual.totales[col.key], 'USD')}
                        </td>
                      );
                    }
                    return <td key={col.key} />;
                  })}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
