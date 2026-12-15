// FichaViaje.jsx - Una sola pantalla con todo lo que el dueño necesita saber de
// un viaje: datos, cuánto le deben, cuándo paga a cada proveedor y los papeles
// guardados en Drive. Se abre desde cualquier módulo y al cerrar se vuelve al
// módulo de origen (es un overlay montado arriba de la vista activa).
import React, { useMemo, useRef, useState } from 'react';
import {
  Wallet,
  FileText,
  FolderOpen,
  Printer,
  CreditCard,
  Building2,
  TrendingUp,
  Upload,
  ExternalLink,
  MapPin,
  Users,
  CalendarDays,
  Plane,
  Hotel,
  Car,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  FileSpreadsheet,
  Image as ImageIcon,
  File as FileIcon,
  Calendar,
  Scale,
  History
} from 'lucide-react';
import './ficha.css';
import QuotePreviewModal from '../Cotizador/QuotePreviewModal';
import RegistrarCobroModal from '../Cobranzas/RegistrarCobroModal';
import RegistrarPagoLiquidacionModal from '../Common/RegistrarPagoLiquidacionModal';
import ConfirmDialog from '../Common/ConfirmDialog';
import { calcularAdelantosYRecuperaciones } from '../../services/cajaService';
import { planDeVenta, recalcularCuotas, aplicacionesDesdePagos } from '../../services/planCobroService';
import {
  normalizarServicios,
  generarDescripcionItinerario,
  SECCION_LABEL,
  totalCostoItems,
  totalVentaItems,
  precioVentaItem,
  costoCompraItem,
  costoBasePresupuestoItem,
  proveedorCompraItem,
  proveedorBasePresupuestoItem,
  ahorroArbitrajeItem
} from '../../services/serviciosService';
import {
  construirAgendaPagos,
  liquidacionesPorProveedorYFecha,
  formatearMonto,
  formatFechaLarga,
  diasHasta
} from '../../services/calendarioService';
import {
  derivarCobrosDesdeCotizaciones,
  imputarPagosPorViaje
} from '../../services/cobroService';
import { getFilesForClient, uploadFileToTargetFolder, TARGET_DRIVE_URL } from '../../services/driveService';
import EstadoCuentaModal from '../Clientes/EstadoCuentaModal';
import { imprimirReciboCobro } from '../../services/reciboPrintService';

const ESTADOS = ['Borrador', 'Enviada', 'Aceptada', 'Pagada', 'Vencida'];

const TABS = [
  { id: 'datos', label: 'Datos', Icono: FileText },
  { id: 'plan', label: 'Plan de cobro', Icono: Calendar },
  { id: 'cobros', label: 'Cobros', Icono: Wallet },
  { id: 'pagos', label: 'Pagos a proveedores', Icono: CreditCard },
  { id: 'financiamiento', label: 'Financiamiento agencia', Icono: Scale },
  { id: 'historial_fin', label: 'Historial financiero', Icono: History },
  { id: 'documentos', label: 'Documentos', Icono: FolderOpen }
];

const ICONO_TIPO = {
  aereo: Plane,
  hotel: Hotel,
  traslados: Car,
  asistencia: ShieldCheck,
  extra: Sparkles
};

function tipoArchivo(archivo) {
  const tipo = String(archivo?.tipo || '').toLowerCase();
  const nombre = String(archivo?.nombre || '').toLowerCase();
  if (tipo === 'pdf' || nombre.endsWith('.pdf')) return 'pdf';
  if (['image', 'img', 'jpg', 'jpeg', 'png', 'webp'].includes(tipo) || /\.(jpg|jpeg|png|webp)$/.test(nombre)) return 'imagen';
  if (['excel', 'xls', 'xlsx'].includes(tipo) || /\.(xlsx|xls)$/.test(nombre)) return 'planilla';
  if (['docx', 'doc', 'word'].includes(tipo) || /\.(docx|doc)$/.test(nombre)) return 'texto';
  return 'otro';
}

const GRUPOS_ARCHIVOS = [
  { id: 'pdf', label: '📄 Pasajes & Vouchers (PDF)', Icono: FileText },
  { id: 'imagen', label: '🖼️ Fotos & DNI', Icono: ImageIcon },
  { id: 'planilla', label: '📊 Planillas', Icono: FileSpreadsheet },
  { id: 'texto', label: '📝 Textos', Icono: FileText },
  { id: 'otro', label: '📎 Otros archivos', Icono: FileIcon }
];

export default function FichaViaje({
  quote,
  tabInicial = 'datos',
  onClose,
  cotizaciones = [],
  configMensual = [],
  pagosTTOO = [],
  pagosClientes = [],
  planesCobro = [],
  cajas = [],
  onRegistrarCobrosClientesLote,
  onRegistrarPagosLote,
  onGuardarCotizacion,
  onEditarCotizacion
}) {
  const [tab, setTab] = useState(tabInicial);
  const [modalCobro, setModalCobro] = useState(false);
  const [liquidacionActiva, setLiquidacionActiva] = useState(null);
  const [mostrarEstadoCuenta, setMostrarEstadoCuenta] = useState(false);
  const [confirmarPagada, setConfirmarPagada] = useState(false);
  const [, setRevisionDrive] = useState(0);
  const fileInputRef = useRef(null);

  const moneda = quote?.moneda || 'USD';
  const items = useMemo(
    () => normalizarServicios(quote?.servicios, { pax: quote?.pax }).filter((i) => i.activo),
    [quote]
  );

  const cuotasPlan = useMemo(() => {
    const plan = planDeVenta(planesCobro, quote?.id);
    if (!plan || !Array.isArray(plan.cuotas)) return [];
    const apps = aplicacionesDesdePagos(pagosClientes, quote?.id);
    return recalcularCuotas(plan.cuotas, apps).filter((c) => c.estado !== 'dividida');
  }, [planesCobro, pagosClientes, quote?.id]);

  const financiamientoViaje = useMemo(
    () =>
      calcularAdelantosYRecuperaciones({
        cotizacionId: quote?.id || '',
        pagosTTOO,
        pagosClientes,
        cajas
      }),
    [quote?.id, pagosTTOO, pagosClientes, cajas]
  );

  const historialFinanciero = useMemo(() => {
    const mapaCajas = new Map((cajas || []).map((c) => [c.id, c.nombre]));
    const evs = [];
    (pagosClientes || [])
      .filter((p) => (p.ventaId || p.cotizacionId) === quote?.id)
      .forEach((p) => {
        evs.push({
          id: `COB-${p.id}`,
          fecha: p.fecha || '',
          tipo: 'Cobro cliente',
          badge: 'badge-success',
          detalle: `${p.medio || 'Transferencia'}${p.cuotaConcepto ? ` · ${p.cuotaConcepto}` : ''}${p.nota ? ` · ${p.nota}` : ''}`,
          caja: mapaCajas.get(p.cajaId) || p.cajaId || 'Caja',
          monto: Number(p.monto) || 0,
          moneda: p.moneda || moneda,
          signo: '+'
        });
        if (Array.isArray(p.recuperacionesAdelanto)) {
          p.recuperacionesAdelanto.forEach((rec, i) => {
            evs.push({
              id: `REC-${p.id}-${i}`,
              fecha: p.fecha || '',
              tipo: 'Recuperación de capital (analítico)',
              badge: 'badge-info',
              detalle: `Vinculado a cobro ${p.numeroOperacion || p.id}`,
              caja: mapaCajas.get(p.cajaId) || p.cajaId || 'Caja',
              monto: Number(rec.monto) || 0,
              moneda: p.moneda || moneda,
              signo: '•'
            });
          });
        }
      });

    (pagosTTOO || [])
      .filter((p) => p.cotizacionId === quote?.id)
      .forEach((p) => {
        evs.push({
          id: `TTOO-${p.id}`,
          fecha: p.fecha || '',
          tipo: p.esAdelantoAgencia ? 'Pago a proveedor (Adelanto agencia)' : 'Pago a proveedor',
          badge: p.esAdelantoAgencia ? 'badge-warning' : 'badge-danger',
          detalle: `${p.proveedor || 'TTOO'} · ${p.concepto || ''}${p.nota ? ` · ${p.nota}` : ''}`,
          caja: mapaCajas.get(p.cajaId) || p.cajaId || 'Caja',
          monto: Number(p.monto) || 0,
          moneda: p.moneda || moneda,
          signo: '-'
        });
      });

    return evs.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  }, [pagosClientes, pagosTTOO, cajas, quote?.id, moneda]);
  const venta = Number(quote?.precioVentaTotalManual) > 0
    ? Number(quote.precioVentaTotalManual)
    : totalVentaItems(items);
  const costo = totalCostoItems(items);
  const ganancia = venta - costo;
  const margen = venta > 0 ? (ganancia / venta) * 100 : 0;

  // Cobros: deriva la deuda del viaje y le imputa los pagos registrados.
  const cobro = useMemo(() => {
    const derivados = quote ? derivarCobrosDesdeCotizaciones([quote]) : [];
    const imputados = imputarPagosPorViaje(derivados, pagosClientes);
    return imputados[0] || {
      montoTotal: venta,
      pagado: 0,
      saldo: venta,
      moneda,
      estado: 'Pendiente',
      aplicacionesPago: []
    };
  }, [quote, pagosClientes, venta, moneda]);

  const pagosDelViaje = useMemo(
    () => (pagosClientes || []).filter(
      (p) => p.cotizacionId === quote?.id || (p.aplicaciones || []).some((a) => a.cotizacionId === quote?.id)
    ),
    [pagosClientes, quote?.id]
  );

  // Pagos a proveedores: sólo las obligaciones automáticas de ESTE viaje.
  const liquidaciones = useMemo(() => {
    const agenda = construirAgendaPagos({
      cotizaciones: quote ? [quote] : [],
      configMensual,
      pagosTTOOManuales: [],
      pagosTTOO
    }).filter((p) => p.origen === 'auto');
    return liquidacionesPorProveedorYFecha(agenda, configMensual);
  }, [quote, configMensual, pagosTTOO]);

  const fechaCobro = quote?.fechaCobro || quote?.fechaCotizacion || '';
  const diasCobro = fechaCobro ? diasHasta(fechaCobro) : null;
  const textoVencimientoCobro = diasCobro === null
    ? 'Sin fecha de cobro'
    : diasCobro < 0
      ? `Vencida hace ${Math.abs(diasCobro)} día${Math.abs(diasCobro) === 1 ? '' : 's'}`
      : diasCobro === 0
        ? 'Vence hoy'
        : `Vence en ${diasCobro} día${diasCobro === 1 ? '' : 's'}`;

  // Documentos de Drive del cliente de este viaje. Se lee la caché en cada render
  // y un cambio de revisionDrive fuerza una nueva lectura después de subir un archivo.
  const clienteData = quote ? getFilesForClient(quote.cliente) : null;
  const archivos = clienteData?.archivos || clienteData?.todosLosArchivos || [];
  const gruposArchivos = { pdf: [], imagen: [], planilla: [], texto: [], otro: [] };
  archivos.forEach((archivo) => gruposArchivos[tipoArchivo(archivo)].push(archivo));
  const archivosPorTipo = gruposArchivos;

  if (!quote) return null;

  const guardarCampo = (cambios) => onGuardarCotizacion?.({ ...quote, ...cambios });

  const cambiarEstado = (nuevoEstado) => {
    if (nuevoEstado === 'Pagada' && Number(cobro.saldo) > 0.005) {
      setConfirmarPagada(true);
      return;
    }
    guardarCampo({ estado: nuevoEstado });
  };

  const subirArchivo = async (evento) => {
    const archivo = evento.target.files?.[0];
    if (!archivo) return;
    try {
      await uploadFileToTargetFolder(
        clienteData?.driveFolderId || '',
        quote.cliente,
        { nombre: archivo.nombre || archivo.name, categoria: 'Expediente' },
        archivo
      );
      setRevisionDrive((n) => n + 1);
    } catch (error) {
      console.error('No se pudo subir el archivo a Drive', error);
    }
    evento.target.value = '';
  };

  return (
    <div
      className="modal-backdrop jf-ficha-backdrop"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
    >
      <div className="jf-ficha" role="dialog" aria-modal="true" aria-label={`Ficha del viaje de ${quote.cliente}`}>
        {/* ------------------------------ Cabecera ------------------------------ */}
        <header className="jf-ficha-header">
          <div className="jf-ficha-top">
            <div style={{ minWidth: 0 }}>
              <div className="jf-ficha-sub" style={{ marginBottom: 4 }}>
                <span
                  className="mono"
                  style={{
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '999px',
                    fontSize: '0.75rem'
                  }}
                >
                  {quote.codigoTicket || quote.id}
                </span>
                <span>·</span>
                <span>Ficha del Viaje</span>
                {quote.dniCliente && (
                  <>
                    <span>·</span>
                    <span>DNI {quote.dniCliente}</span>
                  </>
                )}
              </div>
              <h2 className="jf-ficha-titulo">
                {quote.cliente || 'Sin cliente'}
                {quote.destino && (
                  <span style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-secondary)', marginLeft: 10 }}>
                    <MapPin size={14} style={{ verticalAlign: 'middle' }} /> {quote.destino}
                  </span>
                )}
              </h2>
              <div className="jf-ficha-sub">
                <span>
                  <CalendarDays size={13} />{' '}
                  {quote.fechaViajeInicio ? formatFechaLarga(quote.fechaViajeInicio) : '—'} →{' '}
                  {quote.fechaViajeFin ? formatFechaLarga(quote.fechaViajeFin) : '—'}
                </span>
                <span><Users size={13} /> {quote.pax || 1} pasajero(s)</span>
                <span className="mono">{moneda}</span>
                <select
                  className="select-field"
                  style={{ padding: '3px 8px', fontSize: '0.78rem', width: 'auto' }}
                  value={quote.estado || 'Borrador'}
                  onChange={(e) => cambiarEstado(e.target.value)}
                  aria-label="Estado de la cotización"
                >
                  {ESTADOS.map((estado) => <option key={estado} value={estado}>{estado}</option>)}
                </select>
                {Number(cobro.saldo) > 0.005 && diasCobro !== null && diasCobro < 0 && (
                  <span className="badge badge-danger">Cobro vencido</span>
                )}
              </div>
            </div>
            <div className="jf-ficha-acciones">
              <button className="btn btn-primary btn-sm" onClick={() => setMostrarEstadoCuenta(true)}>
                <Printer size={14} /> Estado de cuenta (PDF)
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => setTab('documentos')}>
                <FolderOpen size={14} /> Ver documentos
              </button>
              <button className="btn btn-secondary btn-sm" onClick={() => onEditarCotizacion?.(quote)}>
                Editar cotización
              </button>
              <button className="modal-close-btn" onClick={onClose} aria-label="Cerrar ficha" title="Cerrar">✕</button>
            </div>
          </div>

          <div className="jf-ficha-tabs" role="tablist" aria-label="Secciones de la ficha">
            {TABS.map(({ id, label, Icono }) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                className={`btn ${tab === id ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                onClick={() => setTab(id)}
              >
                <Icono size={14} /> {label}
              </button>
            ))}
          </div>
        </header>

        <div className="jf-ficha-body">
          {/* ------------------------- Franja de números ------------------------- */}
          <div className="jf-ficha-strip">
            <div className="metric-card">
              <div className="metric-label">Venta al cliente</div>
              <div className="metric-value">{formatearMonto(venta, moneda)}</div>
              <div className="metric-sub">Precio final del paquete</div>
            </div>
            <div className="metric-card">
              <div className="metric-label">Costo neto proveedores</div>
              <div className="metric-value">{formatearMonto(costo, moneda)}</div>
              <div className="metric-sub">Total a pagar a TTOOs</div>
            </div>
            <div className="metric-card highlight-profit">
              <div className="metric-label"><TrendingUp size={14} /> Ganancia bruta</div>
              <div className="metric-value">{formatearMonto(ganancia, moneda)}</div>
              <div className="metric-sub">
                {costo > 0 ? `+${((ganancia / costo) * 100).toFixed(1)}% s/neto · ` : ''}
                {margen.toFixed(1)}% s/venta
              </div>
            </div>
            <div className={`metric-card ${Number(cobro.saldo) > 0.005 ? 'highlight-warning' : ''}`}>
              <div className="metric-label">Estado de cobro</div>
              <div className="metric-value" style={{ color: Number(cobro.saldo) > 0.005 ? 'var(--danger)' : 'var(--success)' }}>
                {Number(cobro.saldo) > 0.005 ? `Falta ${formatearMonto(cobro.saldo, moneda)}` : 'Cobrado'}
              </div>
              <div className="metric-sub">
                {formatearMonto(cobro.pagado, moneda)} de {formatearMonto(cobro.montoTotal, moneda)}
              </div>
            </div>
          </div>

          {/* -------------------------------- Datos ------------------------------- */}
          {tab === 'datos' && (
            <div className="jf-ficha-seccion">
              <div className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <div className="card-icon"><Users size={18} /></div>
                    <div>
                      <h3 className="card-title">Datos del viaje</h3>
                      <p className="card-subtitle">Contacto y pasajeros</p>
                    </div>
                  </div>
                </div>
                <div className="card-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
                  <div><div className="metric-label">Titular</div><div><strong>{quote.cliente || '—'}</strong>{quote.dniCliente ? ` · DNI ${quote.dniCliente}` : ''}</div></div>
                  <div><div className="metric-label">Email</div><div>{quote.emailCliente || '—'}</div></div>
                  <div><div className="metric-label">Teléfono</div><div>{quote.telefonoCliente || '—'}</div></div>
                  <div>
                    <div className="metric-label">Fechas del viaje</div>
                    <div>
                      {quote.fechaViajeInicio ? formatFechaLarga(quote.fechaViajeInicio) : '—'} →{' '}
                      {quote.fechaViajeFin ? formatFechaLarga(quote.fechaViajeFin) : '—'}
                    </div>
                  </div>
                  <div><div className="metric-label">Contratado el</div><div>{quote.fechaCotizacion ? formatFechaLarga(quote.fechaCotizacion) : '—'}</div></div>
                  <div><div className="metric-label">Moneda</div><div className="mono">{moneda}</div></div>
                </div>
              </div>

              {Array.isArray(quote.pasajerosDetalle) && quote.pasajerosDetalle.length > 0 && (
                <div className="card">
                  <div className="card-header">
                    <div className="card-title-group">
                      <div className="card-icon"><Users size={18} /></div>
                      <div><h3 className="card-title">Pasajeros</h3></div>
                    </div>
                  </div>
                  <div className="jf-table-wrap">
                    <table className="jf-table">
                      <thead>
                        <tr>
                          <th>Nombre</th><th>Apellido</th><th>DNI</th><th>Pasaporte</th><th>Nacimiento</th><th>Edad</th><th>Celular</th><th>Correo</th><th>Observaciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {quote.pasajerosDetalle.map((pasajero, indice) => (
                          <tr key={indice}>
                            <td>{pasajero.nombre || '—'}</td>
                            <td>{pasajero.apellido || '—'}</td>
                            <td>{pasajero.dni || '—'}</td>
                            <td>{pasajero.pasaporte || '—'}</td>
                            <td>{pasajero.fechaNacimiento || '—'}</td>
                            <td>{pasajero.edad ? `${pasajero.edad} años` : '—'}</td>
                            <td>{pasajero.celular || '—'}</td>
                            <td>{pasajero.correo || '—'}</td>
                            <td>{pasajero.observaciones || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <div className="card-icon"><Plane size={18} /></div>
                    <div>
                      <h3 className="card-title">Servicios del viaje ({items.length})</h3>
                      <p className="card-subtitle">Composición operativa, proveedores y vencimientos de pago en {moneda}</p>
                    </div>
                  </div>
                </div>
                {items.length === 0 ? (
                  <div className="empty-state">
                    <h3>Sin servicios</h3>
                    <p>Este viaje todavía no tiene servicios cargados.</p>
                  </div>
                ) : (
                  <div className="jf-table-wrap">
                    <table className="jf-table">
                      <thead>
                        <tr>
                          <th>Servicio</th>
                          <th>Detalle / Comentario</th>
                          <th>Proveedor</th>
                          <th>Vencimiento de pago</th>
                          <th style={{ textAlign: 'right' }}>Precio neto</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => {
                          const Icono = ICONO_TIPO[item.tipo] || Sparkles;
                          const partesDetalle = [
                            item.codigoServicio ? `Cód. ${item.codigoServicio}` : '',
                            item.aerolinea || '',
                            item.comentario || item.detalles || '',
                            item.tipo === 'aereo' ? generarDescripcionItinerario(item.tramos) : ''
                          ].filter(Boolean);
                          const ofertaSel = (item.ofertas || []).find((o) => o.id === item.ofertaCompraId) || item.ofertas?.[0];
                          const fechaVto = item.fechaVencimientoPago || item.vencimientoTTOO || ofertaSel?.fechaPago || '';
                          const provNombre = proveedorCompraItem(item) || item.proveedor || item.operador || '—';
                          const costoNeto = Number(item.precioNeto ?? item.montoTotalNeto ?? costoCompraItem(item)) || 0;
                          return (
                            <tr key={item.id}>
                              <td>
                                <strong>{item.nombre || SECCION_LABEL[item.tipo] || item.tipo}</strong>
                                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                                  <Icono size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                                  {item.tipoServicioNombre || SECCION_LABEL[item.tipo] || item.tipo}
                                </div>
                              </td>
                              <td style={{ maxWidth: '300px' }}>
                                <div>{partesDetalle.length > 0 ? partesDetalle.join(' · ') : '—'}</div>
                                {item.fechaEmision && (
                                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                    Emitido el {formatFechaLarga(item.fechaEmision)}
                                  </div>
                                )}
                              </td>
                              <td>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    padding: '2px 9px',
                                    borderRadius: '999px',
                                    background: '#eff6ff',
                                    color: '#1d4ed8',
                                    fontWeight: 600,
                                    fontSize: '0.78rem'
                                  }}
                                >
                                  {provNombre}
                                </span>
                              </td>
                              <td>
                                {fechaVto ? (
                                  <span style={{ fontWeight: 600 }}>{formatFechaLarga(fechaVto)}</span>
                                ) : (
                                  <span style={{ color: 'var(--text-muted)' }}>Sin fecha</span>
                                )}
                              </td>
                              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
                                {formatearMonto(costoNeto, moneda)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                          <td colSpan={4} style={{ textAlign: 'right', color: '#475569' }}>
                            Costo neto total ({items.length} servicios)
                          </td>
                          <td className="mono" style={{ textAlign: 'right', color: '#0f172a', fontSize: '0.95rem' }}>
                            {formatearMonto(costo, moneda)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

              {quote.notas && (
                <div className="panel-inset">
                  <div className="metric-label">Notas del viaje</div>
                  <p className="jf-ficha-nota" style={{ marginBottom: 0 }}>{quote.notas}</p>
                </div>
              )}
            </div>
          )}

          {/* -------------------------------- Cobros ------------------------------ */}
          {tab === 'cobros' && (
            <div className="jf-ficha-seccion">
              <div className="card">
                <div className="card-body">
                  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
                    <div>
                      <div className="metric-label">Saldo a cobrar</div>
                      <div className="metric-value" style={{ color: Number(cobro.saldo) > 0.005 ? 'var(--danger)' : 'var(--success)' }}>
                        {formatearMonto(cobro.saldo, moneda)}
                      </div>
                      <div className="jf-ficha-nota">
                        de {formatearMonto(cobro.montoTotal, moneda)} · {formatearMonto(cobro.pagado, moneda)} cobrados
                      </div>
                    </div>
                    <button className="btn btn-primary" onClick={() => setModalCobro(true)} disabled={Number(cobro.saldo) <= 0.005}>
                      <Wallet size={16} /> Cobrar
                    </button>
                  </div>

                  <div className="jf-ficha-progreso" aria-hidden="true">
                    <span style={{ width: `${cobro.montoTotal > 0 ? Math.min(100, (cobro.pagado / cobro.montoTotal) * 100) : 0}%` }} />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>
                    <label className="form-label" style={{ margin: 0 }} htmlFor="ficha-fecha-cobro">Próxima fecha de cobro</label>
                    <input
                      id="ficha-fecha-cobro"
                      type="date"
                      className="input-field"
                      style={{ width: '170px' }}
                      value={fechaCobro}
                      onChange={(e) => guardarCampo({ fechaCobro: e.target.value })}
                    />
                    <span className={`badge ${diasCobro !== null && diasCobro < 0 ? 'badge-danger' : 'badge-info'}`}>
                      {textoVencimientoCobro}
                    </span>
                    <span className="jf-ficha-nota" style={{ marginLeft: 'auto' }}>
                      Si cobrás a cuenta, el sistema lo reparte entre tus viajes por fecha.
                    </span>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <div className="card-icon"><CheckCircle2 size={18} /></div>
                    <div>
                      <h3 className="card-title">Cobros registrados</h3>
                      <p className="card-subtitle">{pagosDelViaje.length} registro(s) de pago</p>
                    </div>
                  </div>
                </div>
                {pagosDelViaje.length === 0 ? (
                  <div className="empty-state">
                    <h3>Todavía no hay cobros</h3>
                    <p>Registrá la seña o el pago del paquete cuando el cliente te pague.</p>
                  </div>
                ) : (
                  <div className="jf-table-wrap">
                    <table className="jf-table">
                      <thead>
                        <tr><th>Fecha</th><th>Cliente</th><th>Medio</th><th>Nº de operación</th><th style={{ textAlign: 'right' }}>Monto</th><th>Nota</th><th style={{ textAlign: 'right' }}>Recibo</th></tr>
                      </thead>
                      <tbody>
                        {pagosDelViaje.map((pago) => (
                          <tr key={pago.id}>
                            <td>{pago.fecha ? formatFechaLarga(pago.fecha) : '—'}</td>
                            <td>{pago.cliente || '—'}</td>
                            <td>{pago.medio || '—'}</td>
                            <td className="mono">{pago.numeroOperacion || '—'}</td>
                            <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(pago.monto, pago.moneda)}</td>
                            <td>{pago.nota || '—'}</td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                style={{ padding: '2px 8px', fontSize: '0.74rem' }}
                                onClick={() => imprimirReciboCobro({ pago, quote })}
                                title="Imprimir / Reimprimir Recibo X (No válido como factura)"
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
          )}

          {/* -------------------------- Pagos a TTOOs ----------------------------- */}
          {tab === 'pagos' && (
            <div className="jf-ficha-seccion">
              <p className="jf-ficha-nota" style={{ margin: 0 }}>
                Acá figura lo que la agencia debe pagar a cada proveedor por este viaje. Los vuelos se
                liquidan por bloque: todo lo emitido en un rango de días se paga junto en la fecha que fija el proveedor.
              </p>

              {liquidaciones.length === 0 ? (
                <div className="card">
                  <div className="empty-state">
                    <div className="empty-state-icon"><CreditCard size={24} /></div>
                    <h3>Sin pagos a proveedores</h3>
                    <p>
                      Cargá la fecha de emisión de los vuelos (o los vencimientos de los servicios) para
                      ver cuándo hay que pagarle a cada proveedor.
                    </p>
                  </div>
                </div>
              ) : (
                liquidaciones.map((liq) => {
                  const saldoAbierto = Math.max(liq.saldo, 0) > 0.005;
                  return (
                    <div className="card" key={liq.clave}>
                      <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '1rem' }}>{liq.proveedor}</strong>
                          <span className="badge badge-info">
                            {liq.fechaVencimiento ? `Vence ${formatFechaLarga(liq.fechaVencimiento)}` : 'Sin fecha'}
                          </span>
                          {liq.rangoBSP && <span className="jf-ficha-nota">{liq.rangoBSP}</span>}
                          <span className="jf-ficha-nota" style={{ marginLeft: 'auto' }}>
                            {liq.cantidad} obligación(es)
                          </span>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                          <div>
                            <div className="metric-label">Total del bloque</div>
                            <strong className="mono">{formatearMonto(liq.montoTotal, liq.moneda)}</strong>
                          </div>
                          <div>
                            <div className="metric-label">Pagado</div>
                            <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(liq.pagado, liq.moneda)}</strong>
                          </div>
                          <div>
                            <div className="metric-label">Saldo</div>
                            <strong className="mono" style={{ color: saldoAbierto ? 'var(--danger)' : 'var(--success)' }}>
                              {formatearMonto(Math.max(liq.saldo, 0), liq.moneda)}
                            </strong>
                          </div>
                        </div>

                        <details>
                          <summary style={{ cursor: 'pointer', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                            Ver los {liq.items.length} ticket(s) del bloque
                          </summary>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
                            {liq.items.map((ticket) => (
                              <div key={ticket.clave} className="row-soft" style={{ display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
                                <div style={{ fontSize: '0.82rem' }}>
                                  <strong>{ticket.concepto}</strong>
                                  <div style={{ color: 'var(--text-muted)' }}>
                                    {ticket.cliente}
                                    {Array.isArray(ticket.pasajeros) && ticket.pasajeros.length > 0
                                      ? ` · ${ticket.pasajeros.join(', ')}` : ''}
                                    {ticket.fechaEmision ? ` · Emitido ${formatFechaLarga(ticket.fechaEmision)}` : ''}
                                  </div>
                                </div>
                                <div className="mono" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  {formatearMonto(ticket.montoTotal, ticket.moneda)}
                                  {Math.max(ticket.saldo, 0) > 0.005 && (
                                    <div style={{ color: 'var(--danger)', fontSize: '0.74rem' }}>
                                      saldo {formatearMonto(ticket.saldo, ticket.moneda)}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </details>

                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => setLiquidacionActiva(liq)}
                            disabled={!saldoAbierto || !liq.esConsolidable}
                            title={!liq.esConsolidable ? 'Completá la fecha de emisión y la configuración del proveedor' : 'Registrar pago del bloque'}
                          >
                            <CreditCard size={14} /> Registrar pago del bloque
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ----------------------------- Documentos ----------------------------- */}
          {tab === 'documentos' && (
            <div className="jf-ficha-seccion">
              <div className="card">
                <div className="card-header">
                  <div className="card-title-group">
                    <div className="card-icon"><FolderOpen size={18} /></div>
                    <div>
                      <h3 className="card-title">Documentos de {quote.cliente || 'este cliente'}</h3>
                      <p className="card-subtitle">Vouchers, pasajes y documentación guardados en Google Drive</p>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button className="btn btn-secondary btn-sm" onClick={() => fileInputRef.current?.click()}>
                      <Upload size={14} /> Subir archivo
                    </button>
                    <a
                      className="btn btn-outline btn-sm"
                      href={clienteData?.driveFolderUrl || TARGET_DRIVE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink size={14} /> Abrir carpeta en Drive
                    </a>
                  </div>
                  <input ref={fileInputRef} type="file" style={{ display: 'none' }} onChange={subirArchivo} />
                </div>
                <div className="card-body">
                  {archivos.length === 0 ? (
                    <div className="empty-state">
                      <div className="empty-state-icon"><FolderOpen size={24} /></div>
                      <h3>Todavía no hay papeles de este viaje</h3>
                      <p>Subí los vouchers, pasajes o fotos de DNI para tenerlos a mano desde acá.</p>
                      <button className="btn btn-primary btn-sm" onClick={() => fileInputRef.current?.click()}>
                        <Upload size={14} /> Subir primer archivo
                      </button>
                    </div>
                  ) : (
                    GRUPOS_ARCHIVOS.filter((grupo) => archivosPorTipo[grupo.id].length > 0).map((grupo) => (
                      <div key={grupo.id} style={{ marginBottom: '16px' }}>
                        <div className="jf-ficha-seccion-titulo" style={{ marginBottom: '8px' }}>
                          <grupo.Icono size={16} /> {grupo.label} ({archivosPorTipo[grupo.id].length})
                        </div>
                        <div className="jf-ficha-doc-grid">
                          {archivosPorTipo[grupo.id].map((archivo) => (
                            <div className="jf-ficha-doc" key={archivo.id || archivo.nombre}>
                              <div style={{ minWidth: 0 }}>
                                <div className="jf-ficha-doc-nombre" title={archivo.nombre}>{archivo.nombre}</div>
                                <div className="jf-ficha-doc-meta">
                                  {archivo.fechaModificacion || ''} {archivo.tamanio ? `· ${archivo.tamanio}` : ''}
                                </div>
                              </div>
                              <a
                                className="btn btn-secondary btn-sm"
                                href={archivo.urlDescarga && archivo.urlDescarga !== '#'
                                  ? archivo.urlDescarga
                                  : `https://drive.google.com/file/d/${archivo.driveFileId || archivo.id}/view`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Abrir archivo en Google Drive"
                              >
                                <ExternalLink size={14} /> Ver
                              </a>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ----------------------------- Plan de cobro -------------------------- */}
          {tab === 'plan' && (
            <div className="jf-ficha-seccion">
              <div className="card">
                <div className="card-header">
                  <h3 className="card-title">Plan de cobro acordado ({cuotasPlan.length} cuotas)</h3>
                </div>
                <div className="card-body">
                  {cuotasPlan.length === 0 ? (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                      Este viaje aún no tiene un plan de cuotas configurado en Plan de Cobros.
                    </p>
                  ) : (
                    <div className="jf-table-wrap">
                      <table className="jf-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Concepto / Observación</th>
                            <th>Fecha prevista</th>
                            <th style={{ textAlign: 'right' }}>Importe</th>
                            <th style={{ textAlign: 'right' }}>Cobrado</th>
                            <th style={{ textAlign: 'right' }}>Saldo</th>
                            <th>Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {cuotasPlan.map((c, idx) => (
                            <tr key={c.id}>
                              <td><strong>{c.numero || idx + 1}</strong></td>
                              <td>
                                <strong>{c.concepto || `Cuota ${idx + 1}`}</strong>
                                {(c.observacion || c.motivo) && (
                                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{c.observacion || c.motivo}</div>
                                )}
                              </td>
                              <td>{c.fechaPactada ? formatFechaLarga(c.fechaPactada) : '—'}</td>
                              <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(c.importe, moneda)}</td>
                              <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>{formatearMonto(c.importeCobrado, moneda)}</td>
                              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{formatearMonto(c.saldoPendiente, moneda)}</td>
                              <td><span className="badge badge-neutral">{c.estado}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ---------------------- Financiamiento de la agencia ------------------ */}
          {tab === 'financiamiento' && (
            <div className="jf-ficha-seccion" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="metrics-strip">
                <div className="metric-card">
                  <div className="metric-label">Capital adelantado</div>
                  <div className="metric-value" style={{ color: 'var(--warning)' }}>{formatearMonto(financiamientoViaje.totalAdelantado, moneda)}</div>
                </div>
                <div className="metric-card">
                  <div className="metric-label">Capital recuperado</div>
                  <div className="metric-value" style={{ color: 'var(--success)' }}>{formatearMonto(financiamientoViaje.totalRecuperado, moneda)}</div>
                </div>
                <div className="metric-card">
                  <div className="metric-label">Pendiente de recuperar</div>
                  <div className="metric-value" style={{ color: financiamientoViaje.totalPendiente > 0 ? 'var(--danger)' : 'var(--success)' }}>
                    {formatearMonto(financiamientoViaje.totalPendiente, moneda)}
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <h3 className="card-title">Detalle de adelantos y recuperaciones (sin intereses)</h3>
                </div>
                <div className="card-body">
                  {financiamientoViaje.adelantos.length === 0 ? (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                      No se registraron pagos clasificados como &ldquo;Adelanto de fondos propios de la agencia&rdquo; para este viaje.
                    </p>
                  ) : (
                    <div className="jf-table-wrap">
                      <table className="jf-table">
                        <thead>
                          <tr>
                            <th>Fecha</th>
                            <th>Proveedor</th>
                            <th>Servicio</th>
                            <th>Caja origen</th>
                            <th style={{ textAlign: 'right' }}>Adelantado</th>
                            <th style={{ textAlign: 'right' }}>Recuperado</th>
                            <th style={{ textAlign: 'right' }}>Pendiente</th>
                            <th>Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {financiamientoViaje.adelantos.map((a) => (
                            <tr key={a.id}>
                              <td>{formatFechaLarga(a.fecha)}</td>
                              <td><strong>{a.proveedor}</strong></td>
                              <td>{a.servicio}</td>
                              <td>{a.cajaNombre}</td>
                              <td className="mono" style={{ textAlign: 'right' }}>{formatearMonto(a.montoAdelantado, a.moneda)}</td>
                              <td className="mono" style={{ textAlign: 'right', color: 'var(--success)' }}>{formatearMonto(a.recuperado, a.moneda)}</td>
                              <td className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>{formatearMonto(a.pendiente, a.moneda)}</td>
                              <td><span className="badge badge-info">{a.estado}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ---------------------- Historial financiero del viaje ---------------- */}
          {tab === 'historial_fin' && (
            <div className="jf-ficha-seccion">
              <div className="card">
                <div className="card-header">
                  <h3 className="card-title">Historial financiero cronológico del ticket</h3>
                </div>
                <div className="card-body">
                  {historialFinanciero.length === 0 ? (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                      Aún no hay movimientos financieros efectivos registrados para este viaje.
                    </p>
                  ) : (
                    <div className="jf-table-wrap">
                      <table className="jf-table">
                        <thead>
                          <tr>
                            <th>Fecha</th>
                            <th>Operación</th>
                            <th>Detalle</th>
                            <th>Caja</th>
                            <th style={{ textAlign: 'right' }}>Importe</th>
                          </tr>
                        </thead>
                        <tbody>
                          {historialFinanciero.map((h) => (
                            <tr key={h.id}>
                              <td>{formatFechaLarga(h.fecha)}</td>
                              <td><span className={`badge ${h.badge}`}>{h.tipo}</span></td>
                              <td>{h.detalle}</td>
                              <td>{h.caja}</td>
                              <td className="mono" style={{ textAlign: 'right', fontWeight: 700, color: h.signo === '+' ? 'var(--success)' : h.signo === '-' ? 'var(--danger)' : 'var(--primary)' }}>
                                {h.signo} {formatearMonto(h.monto, h.moneda)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* --------------------------- Diálogos anidados --------------------------- */}
      {modalCobro && (
        <RegistrarCobroModal
          key={`cobro-${quote.id}-${pagosClientes.length}`}
          cobro={cobro}
          clienteInicial={quote.cliente}
          clientesUnicos={[...new Set(cotizaciones.map((q) => q.cliente).filter(Boolean))]}
          cobros={derivarCobrosDesdeCotizaciones(cotizaciones)}
          pagosClientes={pagosClientes}
          pagosTTOO={pagosTTOO}
          cotizaciones={cotizaciones}
          planesCobro={planesCobro}
          cajas={cajas}
          onCerrar={() => setModalCobro(false)}
          onGuardar={(pagos) => {
            onRegistrarCobrosClientesLote?.(pagos);
            setModalCobro(false);
          }}
        />
      )}

      {liquidacionActiva && (
        <RegistrarPagoLiquidacionModal
          liquidacion={liquidacionActiva}
          cajas={cajas}
          onClose={() => setLiquidacionActiva(null)}
          onRegistrarLote={onRegistrarPagosLote}
        />
      )}

      {mostrarEstadoCuenta && (
        <EstadoCuentaModal
          quote={quote}
          planesCobro={planesCobro}
          pagosClientes={pagosClientes}
          onClose={() => setMostrarEstadoCuenta(false)}
        />
      )}

      <ConfirmDialog
        open={confirmarPagada}
        title="Marcar como Pagada"
        message={`El viaje todavía tiene ${formatearMonto(cobro.saldo, moneda)} por cobrar. Cambiar el estado no registra el cobro.`}
        warning="Si ya te pagaron, registrá el cobro para que el saldo quede en cero."
        confirmLabel="Marcar de todos modos"
        cancelLabel="Registrar cobro"
        onConfirm={() => {
          guardarCampo({ estado: 'Pagada' });
          setConfirmarPagada(false);
        }}
        onCancel={() => {
          setConfirmarPagada(false);
          setTab('cobros');
          setModalCobro(true);
        }}
      />
    </div>
  );
}
