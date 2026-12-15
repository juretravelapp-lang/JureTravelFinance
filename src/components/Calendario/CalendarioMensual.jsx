// CalendarioMensual.jsx - Grilla calendario reutilizable (Pagos y Cobros)
// Soporta vistas Mensual, Semanal y Diaria, con semáforo por nivel temporal,
// totales diarios separados por moneda y selección de fecha para ver el detalle.
import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMesLabel, shiftMes, sumarDiasISO } from '../../services/ttoService';
import { hoyISO, mesDeISO, formatearMonto, formatFechaLarga } from '../../services/calendarioService';

const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function lunesDeSemanaISO(iso) {
  const [anio, mm, dd] = String(iso || hoyISO()).split('-').map(Number);
  const d = new Date(anio, mm - 1, dd);
  const diffLunes = (d.getDay() + 6) % 7;
  return sumarDiasISO(iso, -diffLunes);
}

function totalesDiaPorMoneda(evs = [], monedaDefault = 'USD') {
  const mapa = new Map();
  evs.forEach((e) => {
    const mon = (e?.moneda || monedaDefault || 'USD').toUpperCase();
    const pend = Number(e?.monto) || 0;
    const bruto = Number(e?.importeTotal ?? e?.monto) || 0;
    const prev = mapa.get(mon) || { pendiente: 0, bruto: 0 };
    prev.pendiente += pend;
    prev.bruto += bruto;
    mapa.set(mon, prev);
  });
  return Array.from(mapa.entries()).map(([mon, v]) => ({
    moneda: mon,
    total: v.pendiente > 0.005 ? v.pendiente : v.bruto
  }));
}

export default function CalendarioMensual({
  mes,
  onCambiarMes,
  eventos = [],
  diaSeleccionado,
  onSeleccionarDia,
  moneda = 'USD',
  resumenVencidoHoy = []
}) {
  const hoy = hoyISO();
  const mesActual = mesDeISO(hoy);
  const [modoVista, setModoVista] = useState('mensual'); // 'mensual' | 'semanal' | 'diaria'

  const fechaFoco = diaSeleccionado || (mes === mesActual ? hoy : `${mes}-01`);

  // Agrupar eventos por fecha (normalizada YYYY-MM-DD)
  const porDia = {};
  (eventos || []).forEach((ev) => {
    const f = ev?.fecha ? String(ev.fecha).slice(0, 10) : '';
    if (!f) return;
    if (!porDia[f]) porDia[f] = [];
    porDia[f].push(ev);
  });

  const navegarPeriodo = (delta) => {
    if (modoVista === 'mensual') {
      onCambiarMes(shiftMes(mes, delta));
      return;
    }
    const paso = modoVista === 'semanal' ? delta * 7 : delta;
    const nueva = sumarDiasISO(fechaFoco, paso);
    if (!nueva) return;
    const nuevoMes = mesDeISO(nueva);
    if (nuevoMes !== mes) onCambiarMes(nuevoMes);
    onSeleccionarDia(nueva);
  };

  const irAHoy = () => {
    if (mes !== mesActual) onCambiarMes(mesActual);
    if (modoVista !== 'mensual') onSeleccionarDia(hoy);
  };

  // Celdas según modoVista
  let celdas = [];
  let tituloPeriodo = formatMesLabel(mes);

  if (modoVista === 'mensual') {
    const [anio, mesNum] = mes.split('-').map(Number);
    const offset = (new Date(anio, mesNum - 1, 1).getDay() + 6) % 7;
    const diasDelMes = new Date(anio, mesNum, 0).getDate();
    for (let i = 0; i < offset; i++) celdas.push(null);
    for (let d = 1; d <= diasDelMes; d++) {
      celdas.push(`${mes}-${String(d).padStart(2, '0')}`);
    }
    while (celdas.length % 7 !== 0) celdas.push(null);
  } else if (modoVista === 'semanal') {
    const lunes = lunesDeSemanaISO(fechaFoco);
    celdas = Array.from({ length: 7 }, (_, i) => sumarDiasISO(lunes, i));
    const domingo = celdas[6];
    tituloPeriodo = `Semana ${formatFechaLarga(lunes)} – ${formatFechaLarga(domingo)}`;
  } else {
    celdas = [fechaFoco];
    tituloPeriodo = formatFechaLarga(fechaFoco);
  }

  return (
    <div>
      {/* Selector de vista Mensual / Semanal / Diaria + Navegación */}
      <div className="cal-header" style={{ flexWrap: 'wrap', gap: '8px' }}>
        <div className="cal-header-left">
          <button
            type="button"
            className="btn btn-secondary btn-sm btn-icon-only"
            onClick={() => navegarPeriodo(-1)}
            title="Período anterior"
          >
            <ChevronLeft size={15} />
          </button>
          <strong className="cal-title" style={{ fontSize: modoVista === 'semanal' ? '0.86rem' : undefined }}>
            {tituloPeriodo}
          </strong>
          <button
            type="button"
            className="btn btn-secondary btn-sm btn-icon-only"
            onClick={() => navegarPeriodo(1)}
            title="Período siguiente"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'inline-flex', gap: '4px' }}>
            {[
              { id: 'mensual', label: 'Mensual' },
              { id: 'semanal', label: 'Semanal' },
              { id: 'diaria', label: 'Diaria' }
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                className={`btn btn-sm ${modoVista === v.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setModoVista(v.id);
                  if (v.id !== 'mensual' && !diaSeleccionado) {
                    onSeleccionarDia(mes === mesActual ? hoy : `${mes}-01`);
                  }
                }}
              >
                {v.label}
              </button>
            ))}
          </div>

          {(mes !== mesActual || (modoVista !== 'mensual' && fechaFoco !== hoy)) && (
            <button type="button" className="btn btn-outline btn-sm" onClick={irAHoy}>
              {modoVista === 'mensual' ? 'Ir al mes actual' : 'Ir a hoy'}
            </button>
          )}
        </div>
      </div>

      {modoVista !== 'diaria' && (
        <div className="cal-weekdays">
          {DIAS_SEMANA.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
      )}

      <div
        className="cal-grid"
        style={
          modoVista === 'diaria'
            ? { gridTemplateColumns: '1fr' }
            : undefined
        }
      >
        {celdas.map((fechaISO, idx) => {
          if (!fechaISO) {
            return <div key={`v-${idx}`} className="cal-cell is-empty" aria-hidden="true" />;
          }

          const evs = porDia[fechaISO] || [];
          const totalesMon = totalesDiaPorMoneda(evs, moneda);
          const niveles = [...new Set(evs.map((e) => e.nivel || 'futuro'))];
          const esHoy = fechaISO === hoy;
          const seleccionado = fechaISO === diaSeleccionado;
          const diaNum = Number(fechaISO.slice(8, 10));
          const nivelPrincipal = niveles.includes('vencido')
            ? 'vencido'
            : niveles.includes('hoy')
              ? 'hoy'
              : niveles.includes('proximo')
                ? 'proximo'
                : niveles.includes('pagado')
                  ? 'pagado'
                  : '';
          const tieneVencidoHoy = esHoy && Array.isArray(resumenVencidoHoy) && resumenVencidoHoy.length > 0;
          const semaforoStyle = (!evs.length && !tieneVencidoHoy)
            ? undefined
            : (nivelPrincipal === 'vencido' || (!evs.length && tieneVencidoHoy))
              ? { background: 'rgba(220, 38, 38, 0.08)', borderColor: 'rgba(220, 38, 38, 0.35)' }
              : nivelPrincipal === 'hoy'
                ? { background: 'rgba(245, 158, 11, 0.11)', borderColor: 'rgba(245, 158, 11, 0.42)' }
                : nivelPrincipal === 'proximo'
                  ? { background: 'rgba(14, 165, 233, 0.08)', borderColor: 'rgba(14, 165, 233, 0.32)' }
                  : nivelPrincipal === 'pagado'
                    ? { background: 'rgba(16, 185, 129, 0.08)', borderColor: 'rgba(16, 185, 129, 0.32)' }
                    : undefined;

          return (
            <div
              key={fechaISO}
              role="button"
              tabIndex={0}
              className={`cal-cell ${esHoy ? 'is-today' : ''} ${
                seleccionado ? 'is-selected' : ''
              } ${evs.length ? 'has-events' : ''}`}
              style={{
                ...(semaforoStyle || {}),
                ...(modoVista === 'diaria' ? { minHeight: '92px', padding: '12px 14px' } : {})
              }}
              onClick={() => onSeleccionarDia(fechaISO)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSeleccionarDia(fechaISO);
                }
              }}
            >
              <div className="cal-day-top" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="cal-day-num">
                  {modoVista === 'diaria' ? formatFechaLarga(fechaISO) : diaNum}
                </span>
                {evs.length > 0 && (
                  <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                    {evs.length} {modoVista === 'diaria' ? 'mov(s)' : ''}
                  </span>
                )}
              </div>
              {(evs.length > 0 || tieneVencidoHoy) && (
                <>
                  {evs.length > 0 && (
                    <div className="cal-dots">
                      {niveles.slice(0, 4).map((nivel) => (
                        <span key={nivel} className={`cal-dot nivel-${nivel}`} />
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1px' }}>
                    {totalesMon.map((tm) => (
                      <span key={tm.moneda} className="cal-day-amount">
                        {formatearMonto(tm.total, tm.moneda)}
                      </span>
                    ))}
                    {tieneVencidoHoy && resumenVencidoHoy.map((rv) => (
                      <span
                        key={`venc-${rv.moneda}`}
                        style={{
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          color: '#dc2626',
                          lineHeight: 1.15
                        }}
                        title="Deuda vencida acumulada de días anteriores"
                      >
                        + {formatearMonto(rv.total, rv.moneda)} venc.
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="cal-legend">
        <span className="cal-legend-item">
          <span className="cal-dot nivel-vencido" /> Vencido
        </span>
        <span className="cal-legend-item">
          <span className="cal-dot nivel-hoy" /> Vence hoy
        </span>
        <span className="cal-legend-item">
          <span className="cal-dot nivel-proximo" /> Próximos 7 días
        </span>
        <span className="cal-legend-item">
          <span className="cal-dot nivel-pagado" /> Pagado / Cobrado
        </span>
      </div>
    </div>
  );
}
