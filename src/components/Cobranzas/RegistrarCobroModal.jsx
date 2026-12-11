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
  cotizaciones = [],
  planesCobro = [],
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
  const monedaDelViaje = 'USD';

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

  const borrador = useMemo(() => ({ ...form, lineasServicio: [] }), [form]);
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
        next.cuotaConcepto = '';
        next.monto = primerViaje ? String(Math.round(Math.max(Number(primerViaje.saldo) || 0, 0) * 100) / 100) : '';
      }
      if (campo === 'cotizacionId') {
        const viaje = viajesDelCliente.find((c) => c.cotizacionId === valor);
        next.cuotaId = '';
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
          next.cuotaConcepto = cuota.concepto || `Cuota ${cuota.numero}`;
          next.monto = String(Math.round(Math.max(Number(cuota.saldoPendiente) || 0, 0) * 100) / 100);
        } else {
          next.cuotaConcepto = '';
          if (viajeSeleccionado) {
            next.monto = String(Math.round(Math.max(Number(viajeSeleccionado.saldo) || 0, 0) * 100) / 100);
          }
        }
      }
      return next;
    });
  };

  const guardar = () => {
    if (!analisis.listoParaGuardar || analisis.pagos.length === 0) return;
    // Se usan los pagos YA construidos por el análisis: idénticos al preview.
    onGuardar(analisis.pagos);
    onCerrar();
  };

  const { resumenCliente } = analisis;
  const baseTotal = viajeSeleccionado ? Number(viajeSeleccionado.montoTotal) || 0 : resumenCliente.total;
  const basePagado = viajeSeleccionado ? Number(viajeSeleccionado.pagado) || 0 : resumenCliente.pagado;
  const baseSaldo = viajeSeleccionado ? Math.max(Number(viajeSeleccionado.saldo) || 0, 0) : resumenCliente.saldo;
  const progreso = baseTotal > 0 ? Math.min(100, (basePagado / baseTotal) * 100) : 0;
  const montoValido = Number(form.monto) > 0;
  const puedeGuardar = Boolean(form.cliente) && Boolean(form.cotizacionId) && montoValido && analisis.listoParaGuardar;

  return (
    <div className="modal-backdrop" onClick={onCerrar}>
      <div
        ref={rootRef}
        className="modal-content jf-cobro-modal"
        style={{ maxWidth: '980px' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="modal-header">
          <div className="card-title-group">
            <div className="card-icon"><CreditCard size={18} /></div>
            <div>
              <h3 id={titleId} className="card-title">Registrar cobro del cliente</h3>
              <p className="card-subtitle">Anotá el pago y mirá en vivo cómo se imputa a cada viaje</p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onCerrar} title="Cerrar" aria-label="Cerrar registro de cobro">×</button>
        </div>

        <div className="modal-body jf-cobro-body">
          {/* -------------------- Formulario -------------------- */}
          <div className="jf-cobro-form">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', padding: '8px 12px', borderRadius: '8px', background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <ReceiptText size={15} style={{ color: 'var(--primary)' }} />
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Comprobante automático:</span>
                <strong className="mono" style={{ fontSize: '0.84rem' }}>{form.numeroOperacion}</strong>
              </div>
              {form.codigoTicket && (
                <span className="badge badge-neutral mono">Ticket {form.codigoTicket}</span>
              )}
            </div>

            {cobro ? (
              <div style={{ padding: '10px 12px', borderRadius: '8px', background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Cliente y paquete seleccionado
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.96rem', marginTop: '2px' }}>{form.cliente}</div>
                {viajeSeleccionado && (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {viajeSeleccionado.concepto} · <span className="mono">{viajeSeleccionado.cotizacionId}</span>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor={`${uid}-cliente`} className="form-label">Cliente</label>
                  <select id={`${uid}-cliente`} className="select-field" value={form.cliente} onChange={(e) => cambiarForm('cliente', e.target.value)}>
                    <option value="">Seleccionar cliente...</option>
                    {clientesUnicos.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div>
                  <label htmlFor={`${uid}-viaje`} className="form-label">Paquete / Ticket asociado</label>
                  <select id={`${uid}-viaje`} className="select-field" value={form.cotizacionId} onChange={(e) => cambiarForm('cotizacionId', e.target.value)}>
                    <option value="">Seleccionar viaje...</option>
                    {viajesDelCliente.map((c) => (
                      <option key={c.cotizacionId} value={c.cotizacionId}>
                        {c.codigoTicket ? `[${c.codigoTicket}] ` : ''}{c.concepto} — saldo {formatearMonto(c.saldo, 'USD')}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {cuotasDelViaje.length > 0 && (
              <div>
                <label htmlFor={`${uid}-cuota`} className="form-label">Cuota a la que corresponde este pago</label>
                <select id={`${uid}-cuota`} className="select-field" value={form.cuotaId} onChange={(e) => cambiarForm('cuotaId', e.target.value)}>
                  <option value="">Pago general al saldo del viaje (sin cuota específica)</option>
                  {cuotasDelViaje.map((cuota) => (
                    <option key={cuota.id} value={cuota.id}>
                      {cuota.concepto || `Cuota ${cuota.numero}`} · vence {(cuota.fechaPactada || cuota.fechaVencimiento || '').split('-').reverse().join('/')} · saldo {formatearMonto(cuota.saldoPendiente, 'USD')}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Cuadro destacado de monto en USD */}
            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                border: '1.5px solid rgba(13, 148, 136, 0.35)',
                background: 'rgba(13, 148, 136, 0.05)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label htmlFor={`${uid}-monto`} className="form-label" style={{ margin: 0, fontWeight: 700, color: '#0f766e' }}>
                  Monto que paga el cliente
                </label>
                <span className="badge badge-info mono">USD (Dólares)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span className="mono" style={{ fontWeight: 700, fontSize: '1.1rem', color: '#0f766e' }}>US$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  id={`${uid}-monto`}
                  className={`input-field mono ${Number(form.monto) > 0 && analisis.nivel === 'danger' ? 'jf-cobro-invalid' : ''}`}
                  style={{ fontSize: '1.2rem', fontWeight: 700 }}
                  value={form.monto}
                  onChange={(e) => cambiarForm('monto', e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="jf-cobro-grid">
              <div>
                <label htmlFor={`${uid}-fecha`} className="form-label">Fecha de pago (hoy)</label>
                <input
                  id={`${uid}-fecha`}
                  type="date"
                  className="input-field"
                  value={form.fecha}
                  readOnly
                  title="La fecha del cobro se registra automáticamente con el día de hoy"
                />
              </div>
              <div>
                <label htmlFor={`${uid}-medio`} className="form-label">Medio de pago</label>
                <select id={`${uid}-medio`} className="select-field" value={form.medio} onChange={(e) => cambiarForm('medio', e.target.value)}>
                  {MEDIOS_COBRO.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="form-label">Nota / observación</label>
              <textarea
                className="input-field"
                rows="2"
                value={form.nota}
                onChange={(e) => cambiarForm('nota', e.target.value)}
                placeholder="Ej. Pagó cuota por transferencia bancaria…"
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <label className="jf-cobro-check">
                <input type="checkbox" checked={form.enCaja} onChange={(e) => cambiarForm('enCaja', e.target.checked)} />
                Impactar en caja (dinero ingresado en caja)
              </label>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', paddingLeft: '22px' }}>
                Este cobro siempre impacta en la contabilidad, saldos y plan de cuotas del cliente.
              </span>
            </div>
          </div>

          {/* -------------------- Panel de análisis -------------------- */}
          <aside className="jf-cobro-analisis">
            <div className="jf-cobro-analisis-titulo">
              <TrendingUp size={16} />
              <strong>Análisis del cobro</strong>
              <span className={`jf-cobro-punto nivel-${analisis.nivel}`} />
            </div>

            <div className="panel-inset">
              <div className="jf-cobro-label">
                Situación del cliente · {form.cliente || 'Sin seleccionar'} · USD
              </div>
              {viajeSeleccionado && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '8px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <div>
                    <strong>{viajeSeleccionado.concepto}</strong>
                    {form.codigoTicket && <span className="mono" style={{ marginLeft: '6px', color: 'var(--text-muted)' }}>({form.codigoTicket})</span>}
                  </div>
                  <div>
                    Forma de pago:{' '}
                    <strong>
                      {todasCuotasPlan.length > 0
                        ? `Plan de ${todasCuotasPlan.length} cuotas (${todasCuotasPlan.filter((c) => c.estado === 'pagada' || Number(c.saldoPendiente) <= 0.005).length}/${todasCuotasPlan.length} pagas)`
                        : 'Pago único del paquete (sin cuotas)'}
                    </strong>
                  </div>
                </div>
              )}
              <div className="jf-cobro-saldos">
                <div>
                  <span>Total viaje</span>
                  <strong className="mono">{formatearMonto(baseTotal, 'USD')}</strong>
                </div>
                <div>
                  <span>Ya pagado</span>
                  <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(basePagado, 'USD')}</strong>
                </div>
                <div>
                  <span>Le falta</span>
                  <strong className="mono" style={{ color: baseSaldo > 0 ? 'var(--danger)' : 'var(--success)' }}>
                    {formatearMonto(baseSaldo, 'USD')}
                  </strong>
                </div>
              </div>
              <div className="jf-cobro-barra" title={`${progreso.toFixed(0)}% cobrado`}>
                <div className="jf-cobro-barra-fill" style={{ width: `${progreso}%` }} />
              </div>
              <div className="jf-cobro-label" style={{ marginTop: 6 }}>{progreso.toFixed(0)}% del paquete cobrado</div>
            </div>

            {/* Referencia explícita al pago / cuota actual */}
            {form.cotizacionId && (
              <div
                className="panel-inset"
                style={{
                  borderColor: cuotaReferencia ? 'rgba(13, 148, 136, 0.35)' : undefined,
                  background: cuotaReferencia ? 'rgba(13, 148, 136, 0.05)' : undefined
                }}
              >
                <div className="jf-cobro-label">Referencia de este pago</div>
                {cuotaReferencia ? (
                  <div style={{ fontSize: '0.84rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <strong>{cuotaReferencia.concepto || `Cuota ${cuotaReferencia.numero}`}</strong>
                      <span className="badge badge-info mono">
                        Vto {formatFechaLarga(cuotaReferencia.fechaPactada || cuotaReferencia.fechaVencimiento)}
                      </span>
                    </div>
                    <div style={{ marginTop: '4px', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                      Saldo de la cuota: <strong className="mono">{formatearMonto(cuotaReferencia.saldoPendiente, 'USD')}</strong>
                      {' → '}
                      quedará{' '}
                      <strong className="mono" style={{ color: Math.max(0, Number(cuotaReferencia.saldoPendiente) - (Number(form.monto) || 0)) <= 0.005 ? 'var(--success)' : 'var(--text-main)' }}>
                        {formatearMonto(Math.max(0, Number(cuotaReferencia.saldoPendiente) - (Number(form.monto) || 0)), 'USD')}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {todasCuotasPlan.length > 0
                      ? 'Abono general al saldo del viaje (sin cuota específica seleccionada).'
                      : 'Pago al saldo total del paquete completo.'}
                  </div>
                )}
              </div>
            )}

            <div className="panel-inset">
              <div className="jf-cobro-label">Proyección de este cobro</div>
              {analisis.impacto.length === 0 ? (
                <p className="jf-cobro-vacio">
                  Completá el cliente, paquete y monto para proyectar el impacto contable.
                </p>
              ) : (
                <>
                  <div className="jf-cobro-impactos">
                    {analisis.impacto.map((v) => (
                      <div key={v.cotizacionId} className="jf-cobro-impacto">
                        <div className="jf-cobro-impacto-head">
                          <strong>{v.concepto}</strong>
                          <span className="mono" style={{ color: 'var(--success)' }}>+{formatearMonto(v.delta, 'USD')}</span>
                        </div>
                        <div className="jf-cobro-impacto-detalle">
                          {formatearMonto(v.saldo, 'USD')} → <strong>{formatearMonto(v.saldoProyectado, 'USD')}</strong> pendiente
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="jf-cobro-total">
                    <span>Se imputará a saldos</span>
                    <strong className="mono">{formatearMonto(analisis.totalImputado, 'USD')}</strong>
                  </div>
                </>
              )}
            </div>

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
              <div className="jf-cobro-alerta" style={{ color: 'var(--success)', background: 'var(--bg-subtle)', borderColor: 'var(--border)' }}>
                <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
                <span>Todo consistente: el pago se imputará sin excedentes.</span>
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
