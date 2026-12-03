// ClientQuotePreviewModal.jsx - Propuesta e Itinerario en PDF para el Cliente Final.
//
// Documento pensado para enviar al pasajero: muestra el logo de Jure Travel,
// los datos del titular y acompañantes, destino, fechas, servicios incluidos con
// sus precios de venta al cliente e inversión total. Nunca expone costos internos,
// márgenes ni nombres de operadores mayoristas.
import React, { useRef } from 'react';
import {
  X,
  Printer,
  Plane,
  Hotel,
  ShieldCheck,
  Car,
  Calendar,
  Users,
  MapPin,
  Sparkles,
  CheckCircle2
} from 'lucide-react';
import jureLogo from '../../assets/jure-travel-logo.png';
import {
  normalizarServicios,
  SECCION_LABEL,
  totalVentaItems
} from '../../services/serviciosService';
import { formatFechaLarga } from '../../services/calendarioService';
import { useModalA11y } from '../../hooks/useModalA11y';

const ESTILO_POR_TIPO = {
  aereo: { Icono: Plane, fondo: '#eff6ff', color: '#1d4ed8', label: 'Vuelos' },
  hotel: { Icono: Hotel, fondo: '#fff7ed', color: '#ea580c', label: 'Alojamiento' },
  traslados: { Icono: Car, fondo: '#ecfdf5', color: '#059669', label: 'Traslados' },
  asistencia: { Icono: ShieldCheck, fondo: '#f0f9ff', color: '#0284c7', label: 'Asistencia al Viajero' },
  extra: { Icono: Sparkles, fondo: '#f8fafc', color: '#0a2240', label: 'Servicios Adicionales' }
};

const formato = (moneda, valor) =>
  `${moneda || 'USD'} $${Number(valor || 0).toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

export default function ClientQuotePreviewModal({ quote, onClose }) {
  const rootRef = useRef(null);
  useModalA11y(Boolean(quote), onClose, rootRef);

  if (!quote) return null;

  const {
    destino,
    fechaViajeInicio,
    fechaViajeFin,
    fechaCotizacion,
    pax,
    pasajeros,
    pasajerosDetalle,
    moneda,
    notas
  } = quote;
  const cliente = quote.cliente;
  const paxCount = Math.max(1, Number(pax) || 1);

  const items = normalizarServicios(quote.servicios, { pax }).filter((item) => item.activo);
  const totalVenta = Number(quote.totalVenta || quote.precioVentaTotalManual || totalVentaItems(items)) || 0;
  const valorPorPax = paxCount > 0 ? totalVenta / paxCount : totalVenta;

  const nombresPasajeros =
    Array.isArray(pasajeros) && pasajeros.length > 0
      ? pasajeros
      : Array.isArray(pasajerosDetalle)
        ? pasajerosDetalle
            .map((p) => [p.nombre, p.apellido].filter(Boolean).join(' ').trim())
            .filter(Boolean)
        : [];

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        ref={rootRef}
        className="modal-content"
        style={{ maxWidth: '900px', background: '#ffffff', color: '#0a2240' }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Propuesta de viaje para el cliente"
        tabIndex={-1}
      >
        {/* Barra superior del modal (oculta al imprimir) */}
        <div className="modal-header" style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                padding: '3px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <img src={jureLogo} alt="Jure Travel" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.02rem', color: '#0a2240', margin: 0 }}>
                Propuesta e Itinerario para el Cliente (PDF)
              </h3>
              <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                Documento comercial con itinerario de servicios incluidos, precio final y logo de Jure Travel
              </span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button data-testid="sab-imprimir-cliente" className="btn btn-primary btn-sm" onClick={handlePrint}>
              <Printer size={15} />
              <span>Imprimir / Guardar PDF</span>
            </button>
            <button onClick={onClose} className="modal-close-btn" aria-label="Cerrar propuesta" title="Cerrar">
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Documento imprimible para el cliente */}
        <div className="modal-body printable-quote" style={{ padding: '0', background: '#ffffff' }}>
          {/* Cabecera Hero Jure Travel */}
          <div
            style={{
              background: 'linear-gradient(135deg, #0a2240 0%, #1d4ed8 100%)',
              color: '#ffffff',
              padding: '28px 36px',
              borderBottom: '4px solid #f07c22',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '20px',
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div
                style={{
                  width: '68px',
                  height: '68px',
                  borderRadius: '16px',
                  background: '#ffffff',
                  padding: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 8px 20px rgba(0, 0, 0, 0.18)',
                  flexShrink: 0
                }}
              >
                <img src={jureLogo} alt="Jure Travel" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
              </div>
              <div>
                <div
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    letterSpacing: '0.12em',
                    textTransform: 'uppercase',
                    color: '#fdba74',
                    marginBottom: '2px'
                  }}
                >
                  Jure Travel · Propuesta de Viaje
                </div>
                <h2
                  style={{
                    margin: 0,
                    fontSize: '1.65rem',
                    fontWeight: 800,
                    color: '#ffffff',
                    letterSpacing: '-0.02em'
                  }}
                >
                  {destino || 'Tu próximo viaje'}
                </h2>
                <div style={{ fontSize: '0.84rem', color: 'rgba(255,255,255,0.85)', marginTop: '3px' }}>
                  Itinerario y detalle de servicios seleccionados especialmente para vos
                </div>
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  display: 'inline-block',
                  padding: '4px 12px',
                  borderRadius: '999px',
                  background: 'rgba(255,255,255,0.14)',
                  border: '1px solid rgba(255,255,255,0.22)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  marginBottom: '6px'
                }}
              >
                Ticket {quote.codigoTicket || (quote.id ? String(quote.id).replace(/^COT-/, 'TK-') : 'NUEVO')} · {quote.id || 'COT-NUEVA'}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.82)' }}>
                Emitido el {formatFechaLarga(fechaCotizacion || new Date().toISOString().split('T')[0])}
              </div>
            </div>
          </div>

          <div style={{ padding: '28px 36px 34px' }}>
            {/* Datos principales del viaje y pasajeros */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '14px',
                padding: '18px 20px',
                borderRadius: '14px',
                background: '#f4f7fc',
                border: '1px solid #e2e8f0',
                marginBottom: '24px'
              }}
            >
              <div>
                <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 700, color: '#64748b', letterSpacing: '0.06em' }}>
                  Pasajero Titular
                </div>
                <div style={{ fontSize: '1.02rem', fontWeight: 800, color: '#0a2240', marginTop: '3px' }}>
                  {cliente || 'Cliente'}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 700, color: '#64748b', letterSpacing: '0.06em' }}>
                  Destino
                </div>
                <div style={{ fontSize: '0.96rem', fontWeight: 700, color: '#0a2240', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <MapPin size={15} color="#f07c22" />
                  <span>{destino || 'A convenir'}</span>
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 700, color: '#64748b', letterSpacing: '0.06em' }}>
                  Fechas del Viaje
                </div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0a2240', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Calendar size={15} color="#1d4ed8" />
                  <span>
                    {fechaViajeInicio ? formatFechaLarga(fechaViajeInicio) : '—'} al{' '}
                    {fechaViajeFin ? formatFechaLarga(fechaViajeFin) : '—'}
                  </span>
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', fontWeight: 700, color: '#64748b', letterSpacing: '0.06em' }}>
                  Pasajeros
                </div>
                <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#0a2240', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Users size={15} color="#1d4ed8" />
                  <span>{paxCount} {paxCount === 1 ? 'pasajero' : 'pasajeros'}</span>
                </div>
                {nombresPasajeros.length > 0 && (
                  <div style={{ fontSize: '0.74rem', color: '#475569', marginTop: '2px' }}>
                    {nombresPasajeros.join(' · ')}
                  </div>
                )}
              </div>
            </div>

            {/* Itinerario y servicios incluidos */}
            <div style={{ marginBottom: '24px' }}>
              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: '#0a2240',
                  marginBottom: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <CheckCircle2 size={16} color="#059669" />
                <span>Servicios incluidos en tu itinerario</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {items.map((item, idx) => {
                  const est = ESTILO_POR_TIPO[item.tipo] || ESTILO_POR_TIPO.extra;
                  const { Icono } = est;
                  const politica =
                    item.politicaReembolso ||
                    item.ofertas?.find((o) => o.id === item.ofertaCompraId)?.politicaReembolso ||
                    '';

                  return (
                    <div
                      key={item.id || idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '14px',
                        padding: '14px 16px',
                        borderRadius: '12px',
                        border: '1px solid #e2e8f0',
                        background: '#ffffff'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                        <div
                          style={{
                            width: '38px',
                            height: '38px',
                            borderRadius: '10px',
                            background: est.fondo,
                            color: est.color,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0
                          }}
                        >
                          <Icono size={18} />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                textTransform: 'uppercase',
                                color: est.color,
                                letterSpacing: '0.05em'
                              }}
                            >
                              {SECCION_LABEL[item.tipo] || est.label}
                            </span>
                            {politica && (
                              <span
                                style={{
                                  fontSize: '0.68rem',
                                  padding: '1px 8px',
                                  borderRadius: '999px',
                                  background: '#f1f5f9',
                                  color: '#475569',
                                  fontWeight: 600
                                }}
                              >
                                {politica}
                              </span>
                            )}
                          </div>
                          <div style={{ fontWeight: 700, fontSize: '0.96rem', color: '#0a2240', marginTop: '2px' }}>
                            {item.nombre || SECCION_LABEL[item.tipo] || 'Servicio'}
                          </div>
                          {item.detalles && item.detalles !== item.nombre && (
                            <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
                              {item.detalles}
                            </div>
                          )}
                        </div>
                      </div>

                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          color: '#059669',
                          background: '#ecfdf5',
                          border: '1px solid #a7f3d0',
                          padding: '4px 10px',
                          borderRadius: '999px',
                          flexShrink: 0
                        }}
                      >
                        Incluido
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Inversión Total */}
            <div
              style={{
                borderRadius: '16px',
                background: 'linear-gradient(135deg, #0a2240 0%, #163a6b 100%)',
                color: '#ffffff',
                padding: '20px 24px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '16px',
                flexWrap: 'wrap',
                marginBottom: '20px'
              }}
            >
              <div>
                <div style={{ fontSize: '0.74rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#fdba74', fontWeight: 700 }}>
                  Inversión total del viaje
                </div>
                <div style={{ fontSize: '0.84rem', color: 'rgba(255,255,255,0.82)', marginTop: '3px' }}>
                  {items.length === 1
                    ? 'Incluye 1 servicio detallado arriba'
                    : `Incluye los ${items.length} servicios detallados arriba`}{' '}
                  para {paxCount} {paxCount === 1 ? 'pasajero' : 'pasajeros'}
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <div className="mono" style={{ fontSize: '1.75rem', fontWeight: 800, color: '#ffffff', lineHeight: 1.1 }}>
                  {formato(moneda, totalVenta)}
                </div>
                {paxCount > 1 && (
                  <div className="mono" style={{ fontSize: '0.82rem', color: '#93c5fd', marginTop: '4px', fontWeight: 600 }}>
                    {formato(moneda, valorPorPax)} promedio por pasajero
                  </div>
                )}
              </div>
            </div>

            {/* Notas para el cliente */}
            {notas && (
              <div
                style={{
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: '#fff7ed',
                  border: '1px solid #fed7aa',
                  marginBottom: '18px'
                }}
              >
                <div style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', color: '#c2410c', marginBottom: '4px' }}>
                  Observaciones importantes
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem', color: '#334155', lineHeight: 1.5 }}>{notas}</p>
              </div>
            )}

            {/* Pie comercial */}
            <div
              style={{
                borderTop: '1px solid #e2e8f0',
                paddingTop: '14px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap',
                fontSize: '0.76rem',
                color: '#64748b'
              }}
            >
              <span>
                Tarifas expresadas en {moneda || 'USD'}, sujetas a disponibilidad y emisión al momento de la confirmación.
              </span>
              <strong style={{ color: '#0a2240' }}>Jure Travel · Tu próximo destino</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
