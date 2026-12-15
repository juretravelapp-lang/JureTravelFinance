// RegistrarCobroModal.jsx — Alta de cobros de clientes con análisis en vivo.
//
// El formulario se apoya en dos funciones puras de `cobroService`:
//   · `construirPagosDesdeBorrador` genera exactamente lo que se va a guardar.
//   · `analizarRegistroCobro` simula esos pagos con la MISMA imputación que se
//     usa al guardar, para que la proyección y el resultado final coincidan.
// El panel derecho muestra deuda, progreso, impacto por viaje y alertas antes
// de confirmar, de modo que no se pueda cargar un pago "fantasma" sin querer.

import React, { useId, useMemo, useRef, useState } from 'react';
import {
  Info, CheckCircle2, TrendingUp, ReceiptText, CreditCard, AlertTriangle
} from 'lucide-react';
import {
  analizarRegistroCobro,
  imputarPagosPorViaje,
  MEDIOS_COBRO
} from '../../services/cobroService';
import { formatearMonto, formatFechaLarga, hoyISO } from '../../services/calendarioService';
import { calcularAdelantosYRecuperaciones } from '../../services/cajaService';
import { recalcularCuotas, aplicacionesDesdePagos } from '../../services/planCobroService';
import { useModalA11y } from '../../hooks/useModalA11y';

function generarComprobanteAutomatico(pagosClientes = [], fecha = hoyISO()) {
  const f = String(fecha || hoyISO()).replace(/-/g, '').slice(2);
  const seq = String((pagosClientes || []).length + 1).padStart(3, '0');
  return `REC-${f}-${seq}`;
}

const pagoVacio = (numeroOperacion = '') => ({
  cliente: '',
  clienteId: '',
  tipo: 'paquete',
  cotizacionId: '',
  codigoTicket: '',
  cuotaId: '',
  cuotaIds: [],
  cuotaConcepto: '',
  monto: '',
  moneda: 'USD',
  equivalente: '',
  fecha: hoyISO(),
  medio: 'Transferencia',
  numeroOperacion,
  nota: '',
  enCaja: true
});

function crearFormInicial(cobro, clienteInicial, pagosClientes = []) {
  const numComp = generarComprobanteAutomatico(pagosClientes, hoyISO());
  const base = pagoVacio(numComp);
  if (cobro) {
    return {
      ...base,
      cliente: cobro.cliente,
      clienteId: cobro.clienteId || '',
      tipo: 'paquete',
      cotizacionId: cobro.cotizacionId,
      codigoTicket: cobro.codigoTicket || (cobro.cotizacionId ? String(cobro.cotizacionId).replace(/^COT-/, 'TK-') : ''),
      cuotaId: cobro.cuotaId || '',
      cuotaIds: cobro.cuotaId ? [cobro.cuotaId] : [],
      cuotaConcepto: cobro.cuotaConcepto || '',
      monto: String(Math.round(Math.max(Number(cobro.saldo) || 0, 0) * 100) / 100),
      moneda: 'USD'
    };
  }
  return { ...base, cliente: clienteInicial || '' };
}

const COLOR_ALERTA = {
  danger: { color: 'var(--danger)', bg: 'var(--danger-bg)', border: 'var(--danger-border)', Icon: AlertTriangle },
  warning: { color: 'var(--warning)', bg: 'var(--warning-bg)', border: 'var(--warning-border)', Icon: AlertTriangle },
  info: { color: 'var(--primary)', bg: 'var(--bg-subtle)', border: 'var(--border)', Icon: Info },
  ok: { color: 'var(--success)', bg: 'var(--bg-subtle)', border: 'var(--border)', Icon: CheckCircle2 }
};

export default function RegistrarCobroModal({
  cobro = null,
  clienteInicial = '',
  clientesUnicos = [],
  cobros = [],
  pagosClientes = [],
  pagosTTOO = [],
  cotizaciones = [],
  planesCobro = [],
  cajas = [],
  onCerrar,
  onGuardar
}) {
  // El componente se monta con una `key` nueva cada vez que se abre (lo hace la
  // vista), así que estos estados iniciales ya traen el cobro/viaje correcto y
  // no hace falta sincronizar con un effect.
  const uid = useId();
  const rootRef = useRef(null);
  const titleId = `${uid}-titulo`;
  useModalA11y(true, onCerrar, rootRef);

  const [form, setForm] = useState(() => crearFormInicial(cobro, clienteInicial, pagosClientes));

  const cobrosImputados = useMemo(
    () => imputarPagosPorViaje(cobros, pagosClientes),
    [cobros, pagosClientes]
  );
  const viajesDelCliente = useMemo(
    () => cobrosImputados.filter((c) => c.cliente === form.cliente),
    [cobrosImputados, form.cliente]
  );
  const viajeSeleccionado = useMemo(
    () => viajesDelCliente.find((c) => c.cotizacionId === form.cotizacionId) || null,
    [viajesDelCliente, form.cotizacionId]
  );

  const planDelViaje = useMemo(
    () => (form.cotizacionId ? (planesCobro || []).find((p) => p.ventaId === form.cotizacionId) || null : null),
    [planesCobro, form.cotizacionId]
  );

  const todasCuotasPlan = useMemo(() => {
    if (!planDelViaje || !Array.isArray(planDelViaje.cuotas)) return [];
    const apps = aplicacionesDesdePagos(pagosClientes, form.cotizacionId);
    return recalcularCuotas(planDelViaje.cuotas, apps).filter(
      (c) => c.estado !== 'dividida' && c.estado !== 'cancelada'
    );
  }, [planDelViaje, pagosClientes, form.cotizacionId]);

  const cuotasDelViaje = useMemo(
    () => todasCuotasPlan.filter((c) => Number(c.saldoPendiente) > 0.005),
    [todasCuotasPlan]
  );

  const cuotaReferencia = useMemo(
    () => cuotasDelViaje.find((c) => c.id === form.cuotaId) || null,
    [cuotasDelViaje, form.cuotaId]
  );

  const cuotasSeleccionadas = useMemo(() => {
    const ids = Array.isArray(form.cuotaIds) && form.cuotaIds.length > 0
      ? form.cuotaIds
      : (form.cuotaId ? [form.cuotaId] : []);
    if (ids.length === 0) return [];
    const seleccionadas = cuotasDelViaje.filter((c) => ids.includes(c.id));
    let restante = Math.max(Number(form.monto) || 0, 0);
    return seleccionadas.map((cuota) => {
      const saldoCuota = Math.max(Number(cuota.saldoPendiente) || 0, 0);
      const asignado = Math.round(Math.min(restante, saldoCuota) * 100) / 100;
      restante = Math.max(0, Math.round((restante - asignado) * 100) / 100);
      return {
        cuotaId: cuota.id,
        concepto: cuota.concepto || `Cuota ${cuota.numero}`,
        monto: asignado
      };
    }).filter((cs) => cs.monto > 0);
  }, [form.cuotaIds, form.cuotaId, form.monto, cuotasDelViaje]);

  const borrador = useMemo(
    () => ({ ...form, cuotasSeleccionadas, lineasServicio: [] }),
    [form, cuotasSeleccionadas]
  );
  const analisis = useMemo(
    () => analizarRegistroCobro(borrador, { cobros, pagosClientes, cotizaciones }),
    [borrador, cobros, pagosClientes, cotizaciones]
  );

  const cambiarForm = (campo, valor) => {
    setForm((prev) => {
      const next = { ...prev, [campo]: valor };
      if (campo === 'cliente') {
        const primerViaje = cobrosImputados.find((c) => c.cliente === valor && c.saldo > 0.005)
          || cobrosImputados.find((c) => c.cliente === valor)
          || null;
        next.cotizacionId = primerViaje?.cotizacionId || '';
        next.codigoTicket = primerViaje?.codigoTicket || (primerViaje?.cotizacionId ? String(primerViaje.cotizacionId).replace(/^COT-/, 'TK-') : '');
        next.clienteId = primerViaje?.clienteId || '';
        next.cuotaId = '';
        next.cuotaIds = [];
        next.cuotaConcepto = '';
        next.monto = primerViaje ? String(Math.round(Math.max(Number(primerViaje.saldo) || 0, 0) * 100) / 100) : '';
      }
      if (campo === 'cotizacionId') {
        const viaje = viajesDelCliente.find((c) => c.cotizacionId === valor);
        next.cuotaId = '';
        next.cuotaIds = [];
        next.cuotaConcepto = '';
        if (viaje) {
          next.moneda = 'USD';
          next.codigoTicket = viaje.codigoTicket || (viaje.cotizacionId ? String(viaje.cotizacionId).replace(/^COT-/, 'TK-') : '');
          next.clienteId = viaje.clienteId || prev.clienteId || '';
          next.monto = String(Math.round(Math.max(Number(viaje.saldo) || 0, 0) * 100) / 100);
        }
      }
      if (campo === 'cuotaId') {
        const cuota = cuotasDelViaje.find((c) => c.id === valor);
        if (cuota) {
          next.cuotaIds = [cuota.id];
          next.cuotaConcepto = cuota.concepto || `Cuota ${cuota.numero}`;
          next.monto = String(Math.round(Math.max(Number(cuota.saldoPendiente) || 0, 0) * 100) / 100);
        } else {
          next.cuotaIds = [];
          next.cuotaConcepto = '';
          if (viajeSeleccionado) {
            next.monto = String(Math.round(Math.max(Number(viajeSeleccionado.saldo) || 0, 0) * 100) / 100);
          }
        }
      }
      if (campo === 'cuotaIds') {
        const ids = Array.isArray(valor) ? valor : [];
        const sel = cuotasDelViaje.filter((c) => ids.includes(c.id));
        next.cuotaId = sel.length === 1 ? sel[0].id : '';
        next.cuotaConcepto = sel.map((c) => c.concepto || `Cuota ${c.numero}`).join(' + ');
        if (sel.length > 0) {
          const suma = sel.reduce((acc, c) => acc + Math.max(Number(c.saldoPendiente) || 0, 0), 0);
          next.monto = String(Math.round(suma * 100) / 100);
        } else if (viajeSeleccionado) {
          next.monto = String(Math.round(Math.max(Number(viajeSeleccionado.saldo) || 0, 0) * 100) / 100);
        }
      }
      return next;
    });
  };

  const [cajaId] = useState(() => {
    const activas = (cajas || []).filter((c) => c.activa !== false);
    const usd = activas.find((c) => c.moneda === 'USD');
    return usd?.id || activas[0]?.id || '';
  });
  const [recuperacionSel, setRecuperacionSel] = useState({});

  const adelantosPendientesViaje = useMemo(() => {
    if (!form.cotizacionId) return [];
    return calcularAdelantosYRecuperaciones({
      cotizacionId: form.cotizacionId,
      pagosTTOO,
      pagosClientes,
      cajas
    }).adelantos.filter((a) => a.pendiente > 0.005);
  }, [form.cotizacionId, pagosTTOO, pagosClientes, cajas]);

  const guardar = () => {
    if (!analisis.listoParaGuardar || analisis.pagos.length === 0) return;
    const recList = Object.entries(recuperacionSel)
      .filter(([, m]) => Number(m) > 0)
      .map(([pagoTTOOId, monto]) => ({ pagoTTOOId, monto: Number(monto) }));
    // Se usan los pagos YA construidos por el análisis, adjuntando cajaId y recuperación analítica.
    const pagosConCaja = analisis.pagos.map((p, idx) => ({
      ...p,
      ...(cajaId ? { cajaId } : {}),
      ...(idx === 0 && recList.length > 0 ? { recuperacionesAdelanto: recList } : {})
    }));
    onGuardar(pagosConCaja);
    onCerrar();
  };

  const { resumenCliente } = analisis;
  const baseTotal = viajeSeleccionado ? Number(viajeSeleccionado.montoTotal) || 0 : resumenCliente.total;
  const basePagado = viajeSeleccionado ? Number(viajeSeleccionado.pagado) || 0 : resumenCliente.pagado;
  const baseSaldo = viajeSeleccionado ? Math.max(Number(viajeSeleccionado.saldo) || 0, 0) : resumenCliente.saldo;
  const progreso = baseTotal > 0 ? Math.min(100, (basePagado / baseTotal) * 100) : 0;
  const montoIngresado = Math.max(Number(form.monto) || 0, 0);
  const progresoProyectado = baseTotal > 0 ? Math.min(100, ((basePagado + montoIngresado) / baseTotal) * 100) : 0;
  const montoValido = Number(form.monto) > 0;
  const puedeGuardar = Boolean(form.cliente) && Boolean(form.cotizacionId) && montoValido && analisis.listoParaGuardar;
  const inicialesCliente = (form.cliente || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || '?';

  return (
    <div className="modal-backdrop" onClick={onCerrar}>
      <div
        ref={rootRef}
        className="modal-content jf-cobro-modal"
        style={{ maxWidth: '1000px' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-header">
          <div className="card-title-group" style={{ flexWrap: 'wrap', gap: '10px' }}>
            <div className="card-icon" style={{ background: 'var(--jure-navy)', color: '#fff' }}>
              <CreditCard size={18} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h3 id={titleId} className="card-title" style={{ margin: 0 }}>Registrar cobro del cliente</h3>
                <span className="badge badge-neutral mono" style={{ fontSize: '0.72rem' }}>
                  <ReceiptText size={11} style={{ marginRight: 4 }} />
                  {form.numeroOperacion}
                </span>
                {form.codigoTicket && (
                  <span className="badge badge-info mono" style={{ fontSize: '0.72rem' }}>
                    {form.codigoTicket}
                  </span>
                )}
              </div>
              <p className="card-subtitle" style={{ marginTop: 2 }}>
                Completá el cobro en USD y verificá en tiempo real cómo queda la deuda del cliente.
              </p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onCerrar} title="Cerrar" aria-label="Cerrar registro de cobro">×</button>
        </div>

        <div className="modal-body jf-cobro-body">
          {/* -------------------- Formulario (3 pasos claros) -------------------- */}
          <div className="jf-cobro-form">
            {/* PASO 01: CLIENTE, VIAJE Y CUOTA */}
            <div className="jf-cobro-step">
              <div className="jf-cobro-step-head">
                <div className="jf-cobro-step-title">
                  <span className="jf-cobro-step-num">01</span>
                  <span>¿Quién paga y qué viaje?</span>
                </div>
              </div>

              {cobro ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '10px', background: 'rgba(29, 78, 216, 0.04)', border: '1px solid rgba(29, 78, 216, 0.16)' }}>
                  <div style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--jure-navy)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.78rem', flexShrink: 0 }}>
                    {inicialesCliente}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--jure-navy)' }}>{form.cliente}</div>
                    {viajeSeleccionado && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '1px' }}>
                        {viajeSeleccionado.concepto} · <span className="mono">{viajeSeleccionado.cotizacionId}</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="jf-cobro-grid">
                  <div>
                    <label htmlFor={`${uid}-cliente`} className="form-label">Cliente</label>
                    <select id={`${uid}-cliente`} className="select-field" value={form.cliente} onChange={(e) => cambiarForm('cliente', e.target.value)}>
                      <option value="">Seleccionar cliente...</option>
                      {clientesUnicos.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>

                  <div>
                    <label htmlFor={`${uid}-viaje`} className="form-label">Viaje / Ticket</label>
                    <select id={`${uid}-viaje`} className="select-field" value={form.cotizacionId} onChange={(e) => cambiarForm('cotizacionId', e.target.value)}>
                      <option value="">Seleccionar viaje...</option>
                      {viajesDelCliente.map((c) => (
                        <option key={c.cotizacionId} value={c.cotizacionId}>
                          {c.codigoTicket ? `[${c.codigoTicket}] ` : ''}{c.concepto} — saldo {formatearMonto(c.saldo, 'USD')}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {cuotasDelViaje.length > 0 && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                    <label className="form-label" style={{ margin: 0 }}>
                      Cuotas a pagar o adelantar ({(form.cuotaIds || []).length} seleccionada(s))
                    </label>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                        onClick={() => cambiarForm('cuotaIds', cuotasDelViaje.map((c) => c.id))}
                      >
                        Todas
                      </button>
                      {(form.cuotaIds || []).length > 0 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                          onClick={() => cambiarForm('cuotaIds', [])}
                        >
                          Ninguna (general)
                        </button>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '170px', overflowY: 'auto', paddingRight: '2px' }}>
                    {cuotasDelViaje.map((cuota) => {
                      const fechaC = cuota.fechaPactada || cuota.fechaVencimiento || '';
                      const hoy = hoyISO();
                      const marcada = (form.cuotaIds || []).includes(cuota.id);
                      const esVencida = Boolean(fechaC && fechaC < hoy);
                      const esAdelanto = Boolean(fechaC && fechaC > hoy);
                      return (
                        <label
                          key={cuota.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '8px 10px',
                            borderRadius: '8px',
                            border: `1px solid ${marcada ? 'var(--primary)' : 'var(--border)'}`,
                            background: marcada ? 'rgba(29, 78, 216, 0.05)' : '#fff',
                            cursor: 'pointer',
                            fontSize: '0.82rem'
                          }}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                            <input
                              type="checkbox"
                              checked={marcada}
                              onChange={() => {
                                const actuales = form.cuotaIds || [];
                                const nextIds = marcada
                                  ? actuales.filter((id) => id !== cuota.id)
                                  : [...actuales, cuota.id];
                                cambiarForm('cuotaIds', nextIds);
                              }}
                            />
                            <strong style={{ color: 'var(--jure-navy)' }}>
                              {cuota.concepto || `Cuota ${cuota.numero}`}
                            </strong>
                            <span style={{ color: 'var(--text-secondary)' }}>
                              vence {fechaC ? fechaC.split('-').reverse().join('/') : 'sin fecha'}
                            </span>
                            {esVencida ? (
                              <span className="badge badge-danger" style={{ fontSize: '0.68rem' }}>Vencida</span>
                            ) : esAdelanto ? (
                              <span className="badge badge-info" style={{ fontSize: '0.68rem' }}>Adelanto</span>
                            ) : (
                              <span className="badge badge-warning" style={{ fontSize: '0.68rem' }}>Hoy</span>
                            )}
                          </span>
                          <strong className="mono" style={{ color: marcada ? 'var(--primary)' : 'var(--text-primary)', flexShrink: 0 }}>
                            {formatearMonto(cuota.saldoPendiente, 'USD')}
                          </strong>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* PASO 02: MONTO, MEDIO Y CAJA */}
            <div className="jf-cobro-step">
              <div className="jf-cobro-step-head">
                <div className="jf-cobro-step-title">
                  <span className="jf-cobro-step-num" style={{ background: 'var(--primary)' }}>02</span>
                  <span>¿Cuánto paga y cómo?</span>
                </div>
                <span className="badge badge-info mono">USD</span>
              </div>

              <div className="jf-cobro-amount-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                  <label htmlFor={`${uid}-monto`} className="form-label" style={{ margin: 0, fontWeight: 700, color: 'var(--jure-navy)' }}>
                    Importe recibido del cliente
                  </label>
                  {(cuotaReferencia || baseSaldo > 0) && (
                    <div className="jf-cobro-quick-chips">
                      {cuotaReferencia && (
                        <button
                          type="button"
                          className="jf-cobro-quick-chip"
                          onClick={() => cambiarForm('monto', String(Math.round(Math.max(Number(cuotaReferencia.saldoPendiente) || 0, 0) * 100) / 100))}
                        >
                          Cuota {cuotaReferencia.numero}: {formatearMonto(cuotaReferencia.saldoPendiente, 'USD')}
                        </button>
                      )}
                      {baseSaldo > 0 && (
                        <button
                          type="button"
                          className="jf-cobro-quick-chip"
                          onClick={() => cambiarForm('monto', String(Math.round(baseSaldo * 100) / 100))}
                        >
                          Saldo total: {formatearMonto(baseSaldo, 'USD')}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className="mono" style={{ fontWeight: 800, fontSize: '1.15rem', color: 'var(--primary)' }}>US$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    id={`${uid}-monto`}
                    className={`input-field mono ${Number(form.monto) > 0 && analisis.nivel === 'danger' ? 'jf-cobro-invalid' : ''}`}
                    style={{ fontSize: '1.25rem', fontWeight: 800 }}
                    value={form.monto}
                    onChange={(e) => cambiarForm('monto', e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div className="jf-cobro-grid">
                <div>
                  <label htmlFor={`${uid}-medio`} className="form-label">Medio de pago</label>
                  <select id={`${uid}-medio`} className="select-field" value={form.medio} onChange={(e) => cambiarForm('medio', e.target.value)}>
                    {MEDIOS_COBRO.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>

                <div>
                  <label htmlFor={`${uid}-fecha`} className="form-label">Fecha de cobro (automática)</label>
                  <input
                    id={`${uid}-fecha`}
                    type="date"
                    className="input-field"
                    value={form.fecha}
                    readOnly
                    title="La fecha del cobro se registra automáticamente con el día de hoy"
                  />
                </div>
              </div>
            </div>

            {/* PASO 03: DETALLE Y OPCIONES */}
            <div className="jf-cobro-step">
              <div className="jf-cobro-step-head">
                <div className="jf-cobro-step-title">
                  <span className="jf-cobro-step-num" style={{ background: 'var(--success)' }}>03</span>
                  <span>Observación y registro en caja</span>
                </div>
              </div>

              {adelantosPendientesViaje.length > 0 && (
                <div className="panel-inset" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--primary)' }}>
                    ¿Este cobro recupera dinero adelantado por la agencia?
                  </div>
                  {adelantosPendientesViaje.map((ad) => {
                    const checked = Boolean(recuperacionSel[ad.id]);
                    return (
                      <label key={ad.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', fontSize: '0.78rem', cursor: 'pointer' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const maxRec = Math.min(ad.pendiente, Number(form.monto) || ad.pendiente);
                              setRecuperacionSel((prev) => {
                                const next = { ...prev };
                                if (e.target.checked) next[ad.id] = maxRec;
                                else delete next[ad.id];
                                return next;
                              });
                            }}
                          />
                          <span>{ad.proveedor} · {ad.servicio}</span>
                        </span>
                        <strong className="mono" style={{ color: 'var(--warning)' }}>
                          Pend. {formatearMonto(ad.pendiente, ad.moneda)}
                        </strong>
                      </label>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="form-label">Nota / observación (opcional)</label>
                <textarea
                  className="input-field"
                  rows="2"
                  value={form.nota}
                  onChange={(e) => cambiarForm('nota', e.target.value)}
                  placeholder="Ej. Pagó cuota por transferencia bancaria…"
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <label className="jf-cobro-check">
                  <input type="checkbox" checked={form.enCaja} onChange={(e) => cambiarForm('enCaja', e.target.checked)} />
                  <span>Impactar en caja (dinero real ingresado hoy)</span>
                </label>
                <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', paddingLeft: '22px' }}>
                  Siempre actualiza la cuenta corriente y las cuotas del cliente.
                </span>
              </div>
            </div>
          </div>

          {/* -------------------- Panel derecho: Antes → Después en vivo -------------------- */}
          <aside className="jf-cobro-analisis">
            <div className="jf-cobro-analisis-titulo">
              <TrendingUp size={16} color="var(--primary)" />
              <strong>Análisis del cobro</strong>
              <span className={`jf-cobro-punto nivel-${analisis.nivel}`} />
            </div>

            {/* Tarjeta 1: Situación del cliente */}
            <div className="jf-cobro-navy-card">
              <div className="jf-cobro-navy-head">
                <div style={{ fontSize: '0.69rem', textTransform: 'uppercase', letterSpacing: '0.06em', opacity: 0.78, fontWeight: 700 }}>
                  Situación del cliente · USD
                </div>
                <div style={{ fontSize: '0.95rem', fontWeight: 700, marginTop: '2px' }}>
                  {form.cliente || 'Seleccioná un cliente'}
                </div>
                {viajeSeleccionado && (
                  <div style={{ fontSize: '0.76rem', opacity: 0.85, marginTop: '2px' }}>
                    {viajeSeleccionado.concepto}
                    {todasCuotasPlan.length > 0
                      ? ` · ${todasCuotasPlan.filter((c) => c.estado === 'pagada' || Number(c.saldoPendiente) <= 0.005).length}/${todasCuotasPlan.length} cuotas pagas`
                      : ' · Pago único'}
                  </div>
                )}
              </div>

              <div style={{ padding: '12px 14px' }}>
                <div className="jf-cobro-saldos">
                  <div>
                    <span>Total viaje</span>
                    <strong className="mono">{formatearMonto(baseTotal, 'USD')}</strong>
                  </div>
                  <div>
                    <span>Ya cobrado</span>
                    <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(basePagado, 'USD')}</strong>
                  </div>
                  <div>
                    <span>Debe hoy</span>
                    <strong className="mono" style={{ color: baseSaldo > 0 ? 'var(--danger)' : 'var(--success)' }}>
                      {formatearMonto(baseSaldo, 'USD')}
                    </strong>
                  </div>
                </div>

                {/* Barra Antes -> Después */}
                <div className="jf-cobro-barra" style={{ position: 'relative' }} title={`${progresoProyectado.toFixed(0)}% proyectado`}>
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: `${progresoProyectado}%`,
                      background: 'rgba(29, 78, 216, 0.35)',
                      borderRadius: '999px',
                      transition: 'width 0.25s ease'
                    }}
                  />
                  <div className="jf-cobro-barra-fill" style={{ width: `${progreso}%`, position: 'relative', zIndex: 1 }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 6 }}>
                  <span>Cobrado: <strong>{progreso.toFixed(0)}%</strong></span>
                  {montoIngresado > 0 && (
                    <span style={{ color: 'var(--primary)', fontWeight: 700 }}>
                      Con este cobro: {progresoProyectado.toFixed(0)}%
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Tarjeta 2: Proyección de este cobro (Antes → Después) */}
            <div className="jf-cobro-step" style={{ gap: '8px' }}>
              <div className="jf-cobro-label" style={{ marginBottom: 0 }}>Proyección de este cobro</div>
              {analisis.impacto.length === 0 ? (
                <p className="jf-cobro-vacio">
                  Completá cliente, viaje y monto para ver cuánto quedará debiendo.
                </p>
              ) : (
                <>
                  <div className="jf-cobro-impactos">
                    {analisis.impacto.map((v) => {
                      const saldado = v.saldoProyectado <= 0.005;
                      return (
                        <div
                          key={v.cotizacionId}
                          className="jf-cobro-impacto"
                          style={{
                            background: saldado ? '#ecfdf5' : 'var(--bg-surface-elevated)',
                            borderColor: saldado ? 'rgba(16, 185, 129, 0.3)' : 'var(--border)'
                          }}
                        >
                          <div className="jf-cobro-impacto-head">
                            <strong>{v.concepto}</strong>
                            <span className="mono" style={{ color: '#059669', fontWeight: 700 }}>+{formatearMonto(v.delta, 'USD')}</span>
                          </div>
                          <div className="jf-cobro-impacto-detalle" style={{ marginTop: 4 }}>
                            Saldo: {formatearMonto(v.saldo, 'USD')} →{' '}
                            <strong style={{ color: saldado ? '#059669' : 'var(--jure-navy)' }}>
                              {saldado ? 'US$ 0,00 (Saldado)' : `${formatearMonto(v.saldoProyectado, 'USD')} pendiente`}
                            </strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {cuotaReferencia && (
                    <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'rgba(29, 78, 216, 0.04)', border: '1px solid rgba(29, 78, 216, 0.16)', fontSize: '0.78rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong>{cuotaReferencia.concepto || `Cuota ${cuotaReferencia.numero}`}</strong>
                        <span className="mono" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                          Vto {formatFechaLarga(cuotaReferencia.fechaPactada || cuotaReferencia.fechaVencimiento)}
                        </span>
                      </div>
                      <div style={{ marginTop: 3, color: 'var(--text-secondary)' }}>
                        Cuota: {formatearMonto(cuotaReferencia.saldoPendiente, 'USD')} →{' '}
                        <strong className="mono">
                          {formatearMonto(Math.max(0, Number(cuotaReferencia.saldoPendiente) - montoIngresado), 'USD')}
                        </strong>
                      </div>
                    </div>
                  )}

                  <div className="jf-cobro-total" style={{ marginTop: '4px', paddingTop: '8px' }}>
                    <span>Se imputará a saldos</span>
                    <strong className="mono" style={{ color: 'var(--jure-navy)' }}>{formatearMonto(analisis.totalImputado, 'USD')}</strong>
                  </div>
                </>
              )}
            </div>

            {/* Tarjeta 3: Estado / Alertas */}
            {analisis.advertencias.length > 0 ? (
              <div className="jf-cobro-alertas">
                {analisis.advertencias.map((a, idx) => {
                  const estilo = COLOR_ALERTA[a.nivel] || COLOR_ALERTA.info;
                  const Icon = estilo.Icon;
                  return (
                    <div
                      key={`${a.nivel}-${idx}`}
                      className="jf-cobro-alerta"
                      style={{ color: estilo.color, background: estilo.bg, borderColor: estilo.border }}
                    >
                      <Icon size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                      <span>{a.texto}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="jf-cobro-alerta" style={{ color: '#065f46', background: '#ecfdf5', borderColor: 'rgba(16, 185, 129, 0.3)' }}>
                <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                <span>Todo consistente: el cobro se imputará sin excedentes.</span>
              </div>
            )}
          </aside>
        </div>

        <div className="modal-footer">
          <div className="jf-cobro-footer-resumen">
            {analisis.pagos.length > 0 && (
              <>
                <span>
                  Se registran{' '}
                  <strong className="mono">
                    {Object.entries(
                      analisis.pagos.reduce((acc, p) => {
                        const moneda = p.moneda || 'USD';
                        acc[moneda] = (acc[moneda] || 0) + (Number(p.monto) || 0);
                        return acc;
                      }, {})
                    ).map(([moneda, total]) => formatearMonto(total, moneda)).join(' + ')}
                  </strong>
                </span>
                <span>·</span>
                <span>Se imputan <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(analisis.totalImputado, resumenCliente.moneda)}</strong></span>
              </>
            )}
          </div>
          <button className="btn btn-secondary btn-sm" onClick={onCerrar}>Cancelar</button>
          <button className="btn btn-primary btn-sm" disabled={!puedeGuardar} onClick={guardar}>
            <CreditCard size={13} /> Registrar cobro
          </button>
        </div>
      </div>
    </div>
  );
}
