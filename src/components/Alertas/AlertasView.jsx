// AlertasView.jsx - Centro de Control minimalista: Salud financiera, alertas prioritarias y agenda ordenada
import React, { useMemo, useState } from 'react';
import {
  Bell,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Wallet,
  ArrowDownCircle,
  ArrowUpCircle,
  Building2,
  Users,
  ArrowRight
} from 'lucide-react';
import '../Cobranzas/calendarios.css';
import { generarAlertas } from '../../services/alertasService';
import { cargarConfigGeneral } from '../../services/configGeneralService';
import {
  construirAgendaPagos,
  formatearMonto,
  hoyISO,
  diasHasta
} from '../../services/calendarioService';
import {
  derivarCobrosDesdeCotizaciones,
  imputarPagosPorViaje,
  ventaTotalCotizacion
} from '../../services/cobroService';
import { recalcularCuotas, aplicacionesDesdePagos } from '../../services/planCobroService';
import {
  construirMovimientosConsolidados,
  calcularSaldosCajas,
  calcularAdelantosYRecuperaciones
} from '../../services/cajaService';

function formatFechaCorta(iso) {
  if (!iso) return 'Sin fecha';
  const f = String(iso).slice(0, 10);
  return f.includes('-') ? f.split('-').reverse().join('/') : f;
}

function ticketDe(cotizacionId, codigoTicket) {
  if (codigoTicket) return codigoTicket;
  if (!cotizacionId) return '';
  return String(cotizacionId).replace(/^COT-/, 'TK-');
}

function RadarSaludSVG({ ejes = [], score = 100 }) {
  const cx = 145;
  const cy = 108;
  const rMax = 62;
  const n = ejes.length || 5;
  const punto = (idx, ratio) => {
    const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
    return [cx + Math.cos(ang) * rMax * ratio, cy + Math.sin(ang) * rMax * ratio];
  };
  const poly = (ratios) =>
    ratios.map((rt, i) => punto(i, rt).map((v) => v.toFixed(1)).join(',')).join(' ');

  return (
    <svg viewBox="0 0 290 216" style={{ width: '100%', maxWidth: '270px', height: 'auto', display: 'block', margin: '0 auto' }}>
      {[0.25, 0.5, 0.75, 1].map((lv) => (
        <polygon
          key={lv}
          points={poly(Array(n).fill(lv))}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="1"
        />
      ))}
      {ejes.map((_, i) => {
        const [x, y] = punto(i, 1);
        return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#e2e8f0" strokeWidth="1" />;
      })}
      <polygon
        points={poly(ejes.map((e) => Math.max(0.08, Math.min(1, e.valor / 100))))}
        fill="rgba(29, 78, 216, 0.16)"
        stroke="#1d4ed8"
        strokeWidth="2"
      />
      {ejes.map((e, i) => {
        const [px, py] = punto(i, Math.max(0.08, Math.min(1, e.valor / 100)));
        const [lx, ly] = punto(i, 1.24);
        const anchor = Math.abs(lx - cx) < 10 ? 'middle' : lx > cx ? 'start' : 'end';
        return (
          <g key={e.label}>
            <circle cx={px} cy={py} r="3.2" fill="#1d4ed8" />
            <text x={lx} y={ly} textAnchor={anchor} dominantBaseline="middle" fontSize="9.5" fill="#475569" fontWeight="600">
              {e.label}
            </text>
          </g>
        );
      })}
      <text x={cx} y={cy - 2} textAnchor="middle" fontSize="15" fontWeight="800" fill="#0f172a">
        {score}
      </text>
      <text x={cx} y={cy + 11} textAnchor="middle" fontSize="8.5" fill="#64748b" fontWeight="600">
        / 100
      </text>
    </svg>
  );
}

function DonutCarteraSVG({ segmentos = [] }) {
  const total = segmentos.reduce((s, x) => s + Math.max(0, x.valor), 0);
  const r = 52;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <svg viewBox="0 0 140 140" style={{ width: '132px', height: '132px', flexShrink: 0 }}>
      <circle cx="70" cy="70" r={r} fill="none" stroke="#f1f5f9" strokeWidth="18" />
      {total > 0 && segmentos.map((seg) => {
        const val = Math.max(0, seg.valor);
        if (val <= 0) return null;
        const dash = (val / total) * c;
        const dashOffset = -offset;
        offset += dash;
        return (
          <circle
            key={seg.label}
            cx="70"
            cy="70"
            r={r}
            fill="none"
            stroke={seg.color}
            strokeWidth="18"
            strokeDasharray={`${dash} ${c - dash}`}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 70 70)"
          />
        );
      })}
      <text x="70" y="67" textAnchor="middle" fontSize="10" fill="#64748b" fontWeight="600">
        Movimiento
      </text>
      <text x="70" y="81" textAnchor="middle" fontSize="11.5" fill="#0f172a" fontWeight="800">
        {total > 0 ? `${Math.round(total / 1000 * 10) / 10}k` : '0'}
      </text>
    </svg>
  );
}

export default function AlertasView({
  cotizaciones = [],
  configMensual = [],
  pagosTTOO = [],
  pagosTTOOManuales = [],
  pagosClientes = [],
  planesCobro = [],
  cajas = [],
  movimientosCaja = [],
  onAbrirFicha,
  onIrACalendarioCobros,
  onIrACalendarioPagos,
  onIrACajas
}) {
  const hoy = hoyISO();
  const cfg = cargarConfigGeneral();
  const anticipacion = Number(cfg.anticipacionAlertasDias) || 3;
  const [seccion, setSeccion] = useState('resumen'); // 'resumen' | 'pagar' | 'cobrar'

  // 1. Caja real disponible
  const { saldoRealUSD } = useMemo(() => {
    const ttooTodos = [...(pagosTTOO || []), ...(pagosTTOOManuales || [])];
    const movs = construirMovimientosConsolidados({
      cajas,
      pagosClientes,
      pagosTTOO: ttooTodos,
      movimientosCaja
    });
    const saldos = calcularSaldosCajas({ cajas, movimientos: movs });
    const totalUSD = saldos.porCaja
      .filter((c) => (c.moneda || 'USD').toUpperCase() === 'USD')
      .reduce((s, c) => s + (Number(c.saldoActual) || 0), 0);
    return { saldoRealUSD: totalUSD };
  }, [cajas, pagosClientes, pagosTTOO, pagosTTOOManuales, movimientosCaja]);

  // 2. Obligaciones a proveedores (TTOO)
  const agendaTTOO = useMemo(() => {
    try {
      return construirAgendaPagos({ cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO }) || [];
    } catch {
      return [];
    }
  }, [cotizaciones, configMensual, pagosTTOOManuales, pagosTTOO]);

  // 3. Cobros y cuotas de clientes
  const cobrosImputados = useMemo(() => {
    const base = derivarCobrosDesdeCotizaciones(cotizaciones);
    return imputarPagosPorViaje(base, pagosClientes);
  }, [cotizaciones, pagosClientes]);

  const cobroPorViajeMap = useMemo(() => {
    const map = new Map();
    cobrosImputados.forEach((c) => map.set(c.cotizacionId, c));
    return map;
  }, [cobrosImputados]);

  const cuotasPorVenta = useMemo(() => {
    const mapa = new Map();
    (planesCobro || []).forEach((plan) => {
      if (!plan?.ventaId || !Array.isArray(plan.cuotas)) return;
      const apps = aplicacionesDesdePagos(pagosClientes, plan.ventaId);
      const activas = recalcularCuotas(plan.cuotas, apps).filter(
        (cuota) => cuota.estado !== 'dividida' && cuota.estado !== 'cancelada'
      );
      if (activas.length > 0) mapa.set(plan.ventaId, activas);
    });
    return mapa;
  }, [planesCobro, pagosClientes]);

  // 4. Pagos pendientes a TTOO
  const {
    pagosPendientes,
    pagosVencidosTotal,
    pagosEnPlazoTotal,
    pagos7DiasTotal,
    pagosTotal
  } = useMemo(() => {
    const lista = [];
    let venc = 0;
    let plazo = 0;
    let p7 = 0;

    agendaTTOO.forEach((p) => {
      const saldo = Math.max(Number(p.saldo) || 0, 0);
      if (p.estado === 'Pagado' || saldo <= 0.005) return;
      const fecha = p.fechaVencimiento ? String(p.fechaVencimiento).slice(0, 10) : '';
      const d = fecha ? diasHasta(fecha, hoy) : null;
      const esVencido = d !== null && d < 0;
      if (esVencido) venc += saldo;
      else plazo += saldo;
      if (d !== null && d >= 0 && d <= 7) p7 += saldo;

      const cobroCli = p.cotizacionId ? cobroPorViajeMap.get(p.cotizacionId) : null;
      lista.push({
        ...p,
        fecha,
        saldo,
        dias: d,
        esVencido,
        ticket: ticketDe(p.cotizacionId, p.codigoTicket),
        saldoCliente: cobroCli ? Math.max(Number(cobroCli.saldo) || 0, 0) : 0
      });
    });

    lista.sort((a, b) => (a.fecha || '9999-12-31').localeCompare(b.fecha || '9999-12-31'));
    return {
      pagosPendientes: lista,
      pagosVencidosTotal: venc,
      pagosEnPlazoTotal: plazo,
      pagos7DiasTotal: p7,
      pagosTotal: venc + plazo
    };
  }, [agendaTTOO, hoy, cobroPorViajeMap]);

  // 5. Cuotas/cobros pendientes de clientes
  const {
    cobrosPendientes,
    cobrosVencidosTotal,
    cobrosEnPlazoTotal,
    cobros7DiasTotal,
    cobrosTotal
  } = useMemo(() => {
    const lista = [];
    let venc = 0;
    let plazo = 0;
    let c7 = 0;

    cobrosImputados.forEach((c) => {
      const cuotasPlan = cuotasPorVenta.get(c.cotizacionId) || [];
      const ticket = ticketDe(c.cotizacionId, c.codigoTicket);

      if (cuotasPlan.length > 0) {
        cuotasPlan.forEach((cuo) => {
          const saldo = Math.max(Number(cuo.saldoPendiente) || 0, 0);
          if (cuo.estado === 'pagada' || saldo <= 0.005) return;
          const fecha = String(cuo.fechaPactada || cuo.fechaVencimiento || c.fechaReferencia || '').slice(0, 10);
          const d = fecha ? diasHasta(fecha, hoy) : null;
          const esVencido = d !== null && d < 0;
          if (esVencido) venc += saldo;
          else plazo += saldo;
          if (d !== null && d >= 0 && d <= 7) c7 += saldo;

          lista.push({
            clave: `${c.clave}::${cuo.id}`,
            cotizacionId: c.cotizacionId,
            cliente: c.cliente,
            destino: c.concepto,
            ticket,
            cuotaLabel: `Cuota ${cuo.numero} de ${cuotasPlan.length}`,
            fecha,
            dias: d,
            esVencido,
            saldo,
            moneda: c.moneda || 'USD'
          });
        });
      } else {
        const saldo = Math.max(Number(c.saldo) || 0, 0);
        if (saldo <= 0.005) return;
        const fecha = String(c.fechaReferencia || '').slice(0, 10);
        const d = fecha ? diasHasta(fecha, hoy) : null;
        const esVencido = d !== null && d < 0;
        if (esVencido) venc += saldo;
        else plazo += saldo;
        if (d !== null && d >= 0 && d <= 7) c7 += saldo;

        lista.push({
          clave: c.clave,
          cotizacionId: c.cotizacionId,
          cliente: c.cliente,
          destino: c.concepto,
          ticket,
          cuotaLabel: 'Pago único',
          fecha,
          dias: d,
          esVencido,
          saldo,
          moneda: c.moneda || 'USD'
        });
      }
    });

    lista.sort((a, b) => (a.fecha || '9999-12-31').localeCompare(b.fecha || '9999-12-31'));
    return {
      cobrosPendientes: lista,
      cobrosVencidosTotal: venc,
      cobrosEnPlazoTotal: plazo,
      cobros7DiasTotal: c7,
      cobrosTotal: venc + plazo
    };
  }, [cobrosImputados, cuotasPorVenta, hoy]);

  // 6. Capital adelantado y margen bruto total
  const { adelantosPendientes, margenBrutoTotal } = useMemo(() => {
    const adel = calcularAdelantosYRecuperaciones({
      pagosTTOO: [...(pagosTTOO || []), ...(pagosTTOOManuales || [])],
      pagosClientes,
      cajas
    })?.totalPendiente || 0;

    const netoPorViaje = new Map();
    agendaTTOO.forEach((o) => {
      if (!o.cotizacionId) return;
      netoPorViaje.set(o.cotizacionId, (netoPorViaje.get(o.cotizacionId) || 0) + (Number(o.montoTotal) || 0));
    });
    const ventasTotales = (cotizaciones || []).reduce((s, q) => s + ventaTotalCotizacion(q), 0);
    const margen = ventasTotales - (cotizaciones || []).reduce((s, q) => s + (netoPorViaje.get(q.id) || 0), 0);
    return { adelantosPendientes: adel, margenBrutoTotal: margen, ventasTotales };
  }, [pagosTTOO, pagosTTOOManuales, pagosClientes, cajas, agendaTTOO, cotizaciones]);

  const { adelantosPendientes: _adelRef, margenBrutoTotal: _mRef, ventasTotales } = useMemo(
    () => ({ adelantosPendientes, margenBrutoTotal, ventasTotales: (cotizaciones || []).reduce((s, q) => s + ventaTotalCotizacion(q), 0) }),
    [adelantosPendientes, margenBrutoTotal, cotizaciones]
  );

  // 7. Balance proyectado y semáforo global (basado en vencimientos reales, sin alarmas ficticias)
  const balanceProyectado = saldoRealUSD + cobrosTotal - pagosTotal;
  const saludGlobal = useMemo(() => {
    if (pagosVencidosTotal > 0) {
      return {
        label: 'Requiere atención',
        badge: 'badge-danger',
        detalle: 'Tenés pagos a proveedores vencidos por resolver.'
      };
    }
    if (cobrosVencidosTotal > 0) {
      return {
        label: 'En seguimiento',
        badge: 'badge-warning',
        detalle: 'Hay cuotas de clientes vencidas para recordar.'
      };
    }
    return {
      label: 'Saludable',
      badge: 'badge-success',
      detalle: 'Todas las operaciones están al día, sin cobros ni pagos vencidos.'
    };
  }, [pagosVencidosTotal, cobrosVencidosTotal]);

  // 8. Alertas accionables
  const alertas = useMemo(() => {
    const base = generarAlertas({
      cotizaciones,
      planesCobro,
      configMensual,
      pagosTTOO,
      pagosTTOOManuales,
      pagosClientes,
      anticipacion
    });
    const extra = [];
    if (adelantosPendientes > 0.005) {
      extra.push({
        id: 'adelantos-pend',
        tipo: 'proximo_cobro',
        mensaje: `Capital adelantado pendiente de recuperar: ${formatearMonto(adelantosPendientes, 'USD')}.`,
        fecha: hoy,
        accionSugerida: 'Asociar próximos cobros de clientes.',
        importe: adelantosPendientes,
        moneda: 'USD',
        destinoTab: 'cajas'
      });
    }
    return [...extra, ...base];
  }, [cotizaciones, planesCobro, configMensual, pagosTTOO, pagosTTOOManuales, pagosClientes, anticipacion, adelantosPendientes, hoy]);

  const flujoEntra7d = cobros7DiasTotal;
  const flujoSale7d = pagos7DiasTotal + pagosVencidosTotal;

  // Datos para los 3 gráficos ejecutivos (Radar, Barras 4 semanas, Donut)
  const { ejesRadar, indiceSalud, semanasFlujo, segmentosDonut } = useMemo(() => {
    const liq = flujoSale7d > 0 ? Math.min(100, Math.round(((saldoRealUSD + cobros7DiasTotal) / flujoSale7d) * 75)) : 100;
    const cobDia = cobrosTotal > 0 ? Math.round((cobrosEnPlazoTotal / cobrosTotal) * 100) : 100;
    const pagDia = pagosTotal > 0 ? Math.round((pagosEnPlazoTotal / pagosTotal) * 100) : 100;
    const marg = ventasTotales > 0 ? Math.min(100, Math.max(0, Math.round((margenBrutoTotal / ventasTotales) * 400))) : 80;
    const capLibre = saldoRealUSD > 0
      ? Math.max(0, Math.round(((saldoRealUSD - Math.min(saldoRealUSD, adelantosPendientes)) / saldoRealUSD) * 100))
      : (adelantosPendientes > 0 ? 25 : 100);

    const ejes = [
      { label: 'Liquidez', valor: liq },
      { label: 'Cobros', valor: cobDia },
      { label: 'Pagos', valor: pagDia },
      { label: 'Margen', valor: marg },
      { label: 'Caja libre', valor: capLibre }
    ];
    const score = Math.round(ejes.reduce((s, e) => s + e.valor, 0) / ejes.length);

    const rangos = [
      { label: 'Sem 1 (0-7d)', min: 0, max: 7 },
      { label: 'Sem 2 (8-14d)', min: 8, max: 14 },
      { label: 'Sem 3 (15-21d)', min: 15, max: 21 },
      { label: 'Sem 4 (22-30d)', min: 22, max: 30 }
    ];
    const semanas = rangos.map((rg) => {
      const entra = cobrosPendientes
        .filter((c) => c.dias !== null && c.dias >= rg.min && c.dias <= rg.max)
        .reduce((s, c) => s + c.saldo, 0);
      const sale = pagosPendientes
        .filter((p) => p.dias !== null && p.dias >= rg.min && p.dias <= rg.max)
        .reduce((s, p) => s + p.saldo, 0);
      return { label: rg.label, entra, sale };
    });

    const segs = [
      { label: 'Caja real', valor: Math.max(0, saldoRealUSD), color: '#10b981' },
      { label: 'Por cobrar', valor: cobrosTotal, color: '#3b82f6' },
      { label: 'Por pagar TTOO', valor: pagosTotal, color: '#ef4444' },
      { label: 'Adelantos', valor: adelantosPendientes, color: '#f59e0b' }
    ];

    return { ejesRadar: ejes, indiceSalud: score, semanasFlujo: semanas, segmentosDonut: segs };
  }, [
    flujoSale7d, saldoRealUSD, cobros7DiasTotal, cobrosTotal, cobrosEnPlazoTotal,
    pagosTotal, pagosEnPlazoTotal, ventasTotales, margenBrutoTotal, adelantosPendientes,
    cobrosPendientes, pagosPendientes
  ]);

  return (
    <div className="cal-shell" style={{ gap: '20px' }}>
      {/* Cabecera minimalista */}
      <header className="cal-topbar" style={{ paddingBottom: '12px', borderBottom: '1px solid var(--border)' }}>
        <div>
          <div className="cal-eyebrow">Centro de Control</div>
          <h2 className="cal-title" style={{ gap: '10px' }}>
            <span>Salud financiera</span>
            <span className={`badge ${saludGlobal.badge}`}>{saludGlobal.label}</span>
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
            {saludGlobal.detalle}
          </p>
        </div>

        <div className="cal-topbar-right">
          {onIrACajas && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onIrACajas}>
              <Wallet size={14} /> Caja
            </button>
          )}
          {onIrACalendarioCobros && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onIrACalendarioCobros}>
              Cobros
            </button>
          )}
          {onIrACalendarioPagos && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onIrACalendarioPagos}>
              Pagos TTOO
            </button>
          )}
        </div>
      </header>

      {/* 4 KPIs limpios y aireados */}
      <div className="cal-kpi-strip" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">Caja real disponible</div>
          <div className="cal-kpi-value" style={{ color: 'var(--jure-navy)' }}>
            {formatearMonto(saldoRealUSD, 'USD')}
          </div>
          <div className="cal-kpi-sub">
            Margen viajes: {formatearMonto(margenBrutoTotal, 'USD')}
          </div>
        </div>

        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">Balance proyectado</div>
          <div
            className="cal-kpi-value"
            style={{ color: balanceProyectado >= 0 ? '#059669' : '#dc2626' }}
          >
            {formatearMonto(balanceProyectado, 'USD')}
          </div>
          <div className="cal-kpi-sub">Caja + por cobrar − por pagar</div>
        </div>

        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">Por cobrar a clientes</div>
          <div className="cal-kpi-value" style={{ color: 'var(--jure-navy)' }}>
            {formatearMonto(cobrosTotal, 'USD')}
          </div>
          <div className="cal-kpi-sub">
            {cobrosVencidosTotal > 0
              ? <span style={{ color: '#dc2626' }}>Vencido: {formatearMonto(cobrosVencidosTotal, 'USD')}</span>
              : `En plazo: ${formatearMonto(cobrosEnPlazoTotal, 'USD')}`}
          </div>
        </div>

        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">Por pagar a TTOO</div>
          <div
            className="cal-kpi-value"
            style={{ color: pagosVencidosTotal > 0 ? '#dc2626' : 'var(--jure-navy)' }}
          >
            {formatearMonto(pagosTotal, 'USD')}
          </div>
          <div className="cal-kpi-sub">
            {pagosVencidosTotal > 0
              ? <span style={{ color: '#dc2626' }}>Vencido: {formatearMonto(pagosVencidosTotal, 'USD')}</span>
              : `En plazo: ${formatearMonto(pagosEnPlazoTotal, 'USD')}`}
          </div>
        </div>
      </div>

      {/* Selector de sección ordenado (evita sobrecarga visual) */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'inline-flex', gap: '4px', background: 'var(--bg-muted, #f1f5f9)', padding: '4px', borderRadius: '10px' }}>
          {[
            { id: 'resumen', label: `Resumen y Alertas (${alertas.length})` },
            { id: 'pagar', label: `A quién pagar (${pagosPendientes.length})` },
            { id: 'cobrar', label: `A quién cobrar (${cobrosPendientes.length})` }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`btn btn-sm ${seccion === tab.id ? 'btn-primary' : 'btn-secondary'}`}
              style={{ border: 'none' }}
              onClick={() => setSeccion(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECCIÓN 1: Resumen, Gráficos y Alertas */}
      {seccion === 'resumen' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Grilla de 3 gráficos ejecutivos: Radar + Barras 4 semanas + Donut */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '16px' }}>
            {/* 1. Radar de Salud */}
            <div className="cal-surface" style={{ padding: '1rem 1.2rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <strong style={{ fontSize: '0.92rem', color: 'var(--jure-navy)' }}>Índice de salud</strong>
                <span className={`badge ${indiceSalud >= 75 ? 'badge-success' : indiceSalud >= 50 ? 'badge-warning' : 'badge-danger'}`}>
                  {indiceSalud} / 100
                </span>
              </div>
              <RadarSaludSVG ejes={ejesRadar} score={indiceSalud} />
            </div>

            {/* 2. Barras: Flujo proyectado próximas 4 semanas */}
            <div className="cal-surface" style={{ padding: '1rem 1.2rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '6px' }}>
                <strong style={{ fontSize: '0.92rem', color: 'var(--jure-navy)' }}>Flujo 30 días (Cobros vs. Pagos)</strong>
                <div style={{ display: 'flex', gap: '10px', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: '#10b981' }} /> Entra
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: '#ef4444' }} /> Sale
                  </span>
                </div>
              </div>
              {(() => {
                const maxBar = Math.max(...semanasFlujo.flatMap((s) => [s.entra, s.sale]), 1);
                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '10px', alignItems: 'end', height: '148px', paddingTop: '14px' }}>
                    {semanasFlujo.map((sem) => (
                      <div key={sem.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', height: '100%' }}>
                        <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '5px' }}>
                          <div
                            title={`Entra: ${formatearMonto(sem.entra, 'USD')}`}
                            style={{
                              width: '16px',
                              height: `${Math.max(4, Math.round((sem.entra / maxBar) * 100))}%`,
                              background: '#10b981',
                              borderRadius: '4px 4px 0 0'
                            }}
                          />
                          <div
                            title={`Sale: ${formatearMonto(sem.sale, 'USD')}`}
                            style={{
                              width: '16px',
                              height: `${Math.max(4, Math.round((sem.sale / maxBar) * 100))}%`,
                              background: '#ef4444',
                              borderRadius: '4px 4px 0 0'
                            }}
                          />
                        </div>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textAlign: 'center', whiteSpace: 'nowrap' }}>
                          {sem.label.split(' ')[0]} {sem.label.split(' ')[1]}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
              <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                <span>Próx. 7d: <strong style={{ color: '#059669' }}>+{formatearMonto(flujoEntra7d, 'USD')}</strong></span>
                <span><strong style={{ color: '#dc2626' }}>-{formatearMonto(flujoSale7d, 'USD')}</strong></span>
              </div>
            </div>

            {/* 3. Donut: Composición financiera */}
            <div className="cal-surface" style={{ padding: '1rem 1.2rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <strong style={{ fontSize: '0.92rem', color: 'var(--jure-navy)', marginBottom: '10px' }}>
                Composición financiera
              </strong>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
                <DonutCarteraSVG segmentos={segmentosDonut} />
                <div style={{ flex: 1, minWidth: '130px', display: 'flex', flexDirection: 'column', gap: '7px' }}>
                  {segmentosDonut.map((seg) => (
                    <div key={seg.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem', gap: '6px' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--text-secondary)' }}>
                        <span style={{ width: 9, height: 9, borderRadius: '50%', background: seg.color, flexShrink: 0 }} />
                        {seg.label}
                      </span>
                      <strong className="mono" style={{ color: 'var(--jure-navy)' }}>
                        {formatearMonto(seg.valor, 'USD')}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Alertas prioritarias */}
          <div className="cal-surface" style={{ padding: '1rem 1.2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Bell size={16} color="var(--text-secondary)" />
                <strong style={{ fontSize: '0.95rem', color: 'var(--jure-navy)' }}>
                  Alertas prioritarias
                </strong>
              </div>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                Anticipación: {anticipacion} días
              </span>
            </div>

            {alertas.length === 0 ? (
              <div style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                <CheckCircle2 size={24} color="#059669" style={{ marginBottom: '6px' }} />
                <div style={{ fontWeight: 600, color: '#059669' }}>Todo en orden</div>
                <div style={{ fontSize: '0.82rem', marginTop: '2px' }}>
                  No hay vencimientos críticos ni brechas de caja.
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {alertas.slice(0, 6).map((a) => {
                  const esCritica = String(a.tipo || '').includes('vencido');
                  const esCobro = String(a.tipo || '').includes('cobro') || a.destinoTab === 'cobros';
                  const esCaja = a.destinoTab === 'cajas';
                  return (
                    <div
                      key={a.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: '1px solid var(--border)',
                        background: esCritica ? 'rgba(220, 38, 38, 0.03)' : 'var(--bg-subtle, #f8fafc)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', minWidth: 0 }}>
                        {esCritica
                          ? <AlertTriangle size={16} color="#dc2626" style={{ flexShrink: 0, marginTop: '2px' }} />
                          : <Clock size={16} color="#d97706" style={{ flexShrink: 0, marginTop: '2px' }} />}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--jure-navy)' }}>
                            {a.mensaje}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            {formatFechaCorta(a.fecha)} · {a.accionSugerida}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                        {a.importe != null && (
                          <strong className="mono" style={{ fontSize: '0.88rem', color: esCritica ? '#dc2626' : 'var(--jure-navy)' }}>
                            {formatearMonto(a.importe, a.moneda || 'USD')}
                          </strong>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            if (esCaja) onIrACajas?.();
                            else if (esCobro) onIrACalendarioCobros?.();
                            else onIrACalendarioPagos?.();
                          }}
                        >
                          Ver <ArrowRight size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECCIÓN 2: A quién debo pagar */}
      {seccion === 'pagar' && (
        <div className="cal-surface" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Building2 size={16} color="var(--text-secondary)" />
              <strong style={{ fontSize: '0.96rem', color: 'var(--jure-navy)' }}>
                Obligaciones pendientes con proveedores ({pagosPendientes.length})
              </strong>
            </div>
            {onIrACalendarioPagos && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onIrACalendarioPagos}>
                Abrir calendario de pagos <ArrowRight size={13} />
              </button>
            )}
          </div>

          {pagosPendientes.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 12px' }}>
              <CheckCircle2 size={24} color="#059669" />
              <p style={{ margin: '6px 0 0' }}>Sin pagos pendientes a proveedores.</p>
            </div>
          ) : (
            <div className="bil-list">
              {pagosPendientes.map((p) => (
                <div
                  key={p.clave}
                  className="bil-row"
                  style={{ gridTemplateColumns: 'minmax(0, 1fr) auto', padding: '0.8rem 1rem' }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="bil-row-title">
                      <strong>{p.proveedor || 'Proveedor'}</strong>
                      {p.ticket && (
                        <button
                          type="button"
                          className="badge badge-neutral mono jf-link"
                          onClick={() => p.cotizacionId && onAbrirFicha?.(p.cotizacionId, 'pagos')}
                        >
                          {p.ticket}
                        </button>
                      )}
                      {p.esVencido ? (
                        <span className="badge badge-danger">Vencido ({Math.abs(p.dias)} d)</span>
                      ) : p.dias === 0 ? (
                        <span className="badge badge-warning">Hoy</span>
                      ) : (
                        <span className="badge badge-neutral">{formatFechaCorta(p.fecha)}</span>
                      )}
                    </div>
                    <div className="bil-row-meta">
                      <span>{p.seccionLabel || p.concepto}</span>
                      {p.cliente && <span>· {p.cliente}</span>}
                    </div>
                  </div>
                  <strong className="bil-row-amount" style={{ color: p.esVencido ? '#dc2626' : 'var(--jure-navy)' }}>
                    {formatearMonto(p.saldo, p.moneda)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SECCIÓN 3: A quién debo cobrar */}
      {seccion === 'cobrar' && (
        <div className="cal-surface" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={16} color="var(--text-secondary)" />
              <strong style={{ fontSize: '0.96rem', color: 'var(--jure-navy)' }}>
                Cuotas pendientes de clientes ({cobrosPendientes.length})
              </strong>
            </div>
            {onIrACalendarioCobros && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onIrACalendarioCobros}>
                Abrir calendario de cobros <ArrowRight size={13} />
              </button>
            )}
          </div>

          {cobrosPendientes.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 12px' }}>
              <CheckCircle2 size={24} color="#059669" />
              <p style={{ margin: '6px 0 0' }}>Sin cuotas pendientes de cobro.</p>
            </div>
          ) : (
            <div className="bil-list">
              {cobrosPendientes.map((c) => (
                <div
                  key={c.clave}
                  className="bil-row"
                  style={{ gridTemplateColumns: 'minmax(0, 1fr) auto', padding: '0.8rem 1rem' }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="bil-row-title">
                      <button
                        type="button"
                        className="jf-link"
                        style={{ fontWeight: 700 }}
                        onClick={() => c.cotizacionId && onAbrirFicha?.(c.cotizacionId, 'cobros')}
                      >
                        {c.cliente}
                      </button>
                      {c.ticket && <span className="badge badge-neutral mono">{c.ticket}</span>}
                      {c.esVencido ? (
                        <span className="badge badge-danger">Vencida ({Math.abs(c.dias)} d)</span>
                      ) : c.dias === 0 ? (
                        <span className="badge badge-warning">Hoy</span>
                      ) : (
                        <span className="badge badge-neutral">{formatFechaCorta(c.fecha)}</span>
                      )}
                    </div>
                    <div className="bil-row-meta">
                      <strong>{c.cuotaLabel}</strong>
                      {c.destino && <span>· {c.destino}</span>}
                    </div>
                  </div>
                  <strong className="bil-row-amount" style={{ color: c.esVencido ? '#dc2626' : 'var(--jure-navy)' }}>
                    {formatearMonto(c.saldo, c.moneda)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
