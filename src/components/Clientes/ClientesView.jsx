// ClientesView.jsx - CRM completo de clientes: ficha, viajes, saldos, cuotas y envío por WhatsApp / Email.
import React, { useState, useMemo } from 'react';
import {
  Users,
  Plus,
  Search,
  Edit2,
  Trash2,
  Save,
  X,
  Mail,
  MessageCircle,
  Copy,
  Check,
  Plane,
  CalendarClock,
  Eye,
  MapPin,
  FileText,
  ExternalLink
} from 'lucide-react';
import { crearClienteVacio, normalizarCliente, guardarClientes } from '../../services/clientesService';
import { ccCliente } from '../../services/cuentaCorrienteService';
import { formatearMonto, formatFechaLarga, hoyISO } from '../../services/calendarioService';

function limpiarTelefonoWhatsApp(tel = '') {
  const digits = String(tel || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('54') || digits.length >= 11) return digits;
  return `549${digits}`;
}

function armarMensajePlantilla(tipo, { cliente, resumen }) {
  const nombre = cliente?.nombre || 'Cliente';
  const proxCuota = resumen?.cuotasPendientes?.[0] || null;
  const viaje = resumen?.movimientos?.[0] || null;
  const saldoTotal = resumen?.totales?.saldo || 0;

  switch (tipo) {
    case 'vencida': {
      const cuoTxt = proxCuota
        ? `${proxCuota.concepto} de ${formatearMonto(proxCuota.saldo, proxCuota.moneda || 'USD')} (vencida el ${formatFechaLarga(proxCuota.fecha)})`
        : `saldo pendiente de ${formatearMonto(saldoTotal, 'USD')}`;
      return {
        asunto: `Recordatorio de pago · ${viaje?.codigoTicket || 'Jure Travel'}`,
        cuerpo: `Hola ${nombre}, ¿cómo estás? Te escribimos de Jure Travel para recordarte que tenés pendiente ${cuoTxt}${viaje ? ` por tu viaje a ${viaje.destino} (${viaje.codigoTicket})` : ''}. Avisanos cualquier consulta o envianos el comprobante por acá. ¡Muchas gracias!`
      };
    }
    case 'itinerario':
      return {
        asunto: `Detalle de tu viaje ${viaje?.destino || ''} · ${viaje?.codigoTicket || 'Jure Travel'}`,
        cuerpo: `Hola ${nombre}, te compartimos el resumen de tu reserva${viaje ? ` a ${viaje.destino} (${viaje.codigoTicket})` : ''}. Total del paquete: ${formatearMonto(resumen?.totales?.totalVenta || 0, 'USD')} · Abonado a la fecha: ${formatearMonto(resumen?.totales?.cobrado || 0, 'USD')} · Saldo pendiente: ${formatearMonto(saldoTotal, 'USD')}. ¡Estamos a disposición para lo que necesites!`
      };
    case 'libre':
      return {
        asunto: `Contacto Jure Travel · ${nombre}`,
        cuerpo: `Hola ${nombre}, nos comunicamos desde Jure Travel. `
      };
    case 'proxima':
    default: {
      const cuoTxt = proxCuota
        ? `${proxCuota.concepto} por ${formatearMonto(proxCuota.saldo, proxCuota.moneda || 'USD')} con vencimiento el ${formatFechaLarga(proxCuota.fecha)}`
        : `saldo de ${formatearMonto(saldoTotal, 'USD')}`;
      return {
        asunto: `Próximo vencimiento de cuota · ${viaje?.codigoTicket || 'Jure Travel'}`,
        cuerpo: `Hola ${nombre}, te recordamos desde Jure Travel que tu próximo pago es ${cuoTxt}${viaje ? ` correspondiente a ${viaje.destino} (${viaje.codigoTicket})` : ''}. ¡Cualquier consulta estamos a tu disposición!`
      };
    }
  }
}

export default function ClientesView({
  clientes = [],
  onPersistClientes,
  cotizaciones = [],
  pagosClientes = [],
  planesCobro = [],
  onAbrirFicha
}) {
  const [lista, setLista] = useState(clientes || []);
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('todos'); // 'todos' | 'activo' | 'conSaldo' | 'vencido' | 'inactivo'
  const [editando, setEditando] = useState(null);
  const [nuevo, setNuevo] = useState(null);
  const [clienteDetalleId, setClienteDetalleId] = useState(null);
  const [modalMensaje, setModalMensaje] = useState(null); // { cliente, resumen, canal, plantilla, asunto, cuerpo }
  const [copiado, setCopiado] = useState(false);

  const hoy = hoyISO();

  React.useEffect(() => {
    setLista(clientes || []);
  }, [clientes]);

  const persistir = (nuevaLista) => {
    setLista(nuevaLista);
    guardarClientes(nuevaLista);
    if (onPersistClientes) onPersistClientes(nuevaLista);
  };

  // Enriquecer cada cliente con sus viajes, montos, saldo y cuotas
  const clientesEnriquecidos = useMemo(() => {
    return (lista || []).map((c) => {
      const resumen = ccCliente({
        cliente: c.nombre,
        clienteId: c.id,
        cotizaciones,
        pagosClientes,
        planesCobro
      });
      const proximaCuota = resumen.cuotasPendientes[0] || null;
      return {
        cliente: c,
        resumen,
        viajesCount: resumen.movimientos.length,
        totalVenta: resumen.totales.totalVenta,
        cobrado: resumen.totales.cobrado,
        saldo: resumen.totales.saldo,
        vencidas: resumen.vencidas,
        proximaCuota
      };
    });
  }, [lista, cotizaciones, pagosClientes, planesCobro]);

  const kpis = useMemo(() => {
    let activos = 0;
    let conViajes = 0;
    let conSaldo = 0;
    let conVencidas = 0;
    let totalVendido = 0;
    let totalSaldo = 0;
    clientesEnriquecidos.forEach((item) => {
      if (item.cliente.estado === 'activo') activos += 1;
      if (item.viajesCount > 0) conViajes += 1;
      if (item.saldo > 0.005) conSaldo += 1;
      if (item.vencidas > 0) conVencidas += 1;
      totalVendido += item.totalVenta;
      totalSaldo += item.saldo;
    });
    return {
      total: clientesEnriquecidos.length,
      activos,
      conViajes,
      conSaldo,
      conVencidas,
      totalVendido,
      totalSaldo
    };
  }, [clientesEnriquecidos]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return clientesEnriquecidos.filter((item) => {
      const c = item.cliente;
      if (filtroEstado === 'activo' && c.estado !== 'activo') return false;
      if (filtroEstado === 'inactivo' && c.estado !== 'inactivo') return false;
      if (filtroEstado === 'conSaldo' && item.saldo <= 0.005) return false;
      if (filtroEstado === 'vencido' && item.vencidas <= 0) return false;
      if (q) {
        const destinos = item.resumen.movimientos.map((m) => `${m.destino} ${m.codigoTicket}`).join(' ');
        const texto = `${c.nombre} ${c.documento} ${c.email} ${c.telefono} ${c.domicilio} ${destinos}`.toLowerCase();
        if (!texto.includes(q)) return false;
      }
      return true;
    });
  }, [clientesEnriquecidos, filtroEstado, busqueda]);

  const detalleActivo = useMemo(
    () => (clienteDetalleId ? clientesEnriquecidos.find((x) => x.cliente.id === clienteDetalleId) || null : null),
    [clientesEnriquecidos, clienteDetalleId]
  );

  const guardarEdicion = () => {
    if (!editando) return;
    const norm = normalizarCliente(editando);
    if (!norm.nombre) return;
    const existe = lista.some((c) => c.id === norm.id);
    const nuevaLista = existe ? lista.map((c) => (c.id === norm.id ? norm : c)) : [norm, ...lista];
    persistir(nuevaLista);
    setEditando(null);
  };

  const eliminar = (id) => {
    if (!window.confirm('¿Eliminar este cliente del maestro?')) return;
    persistir(lista.filter((c) => c.id !== id));
    if (clienteDetalleId === id) setClienteDetalleId(null);
  };

  const iniciarNuevo = () => {
    setNuevo(crearClienteVacio());
    setEditando(null);
  };

  const abrirComunicacion = (item, canal = 'whatsapp') => {
    const tipoInicial = item.vencidas > 0 ? 'vencida' : item.proximaCuota ? 'proxima' : 'itinerario';
    const tpl = armarMensajePlantilla(tipoInicial, item);
    setModalMensaje({
      cliente: item.cliente,
      resumen: item.resumen,
      canal,
      plantilla: tipoInicial,
      asunto: tpl.asunto,
      cuerpo: tpl.cuerpo
    });
    setCopiado(false);
  };

  const cambiarPlantilla = (nuevaPlantilla) => {
    if (!modalMensaje) return;
    const tpl = armarMensajePlantilla(nuevaPlantilla, modalMensaje);
    setModalMensaje((prev) => ({
      ...prev,
      plantilla: nuevaPlantilla,
      asunto: tpl.asunto,
      cuerpo: tpl.cuerpo
    }));
  };

  const enviarPorWhatsApp = () => {
    if (!modalMensaje) return;
    const tel = limpiarTelefonoWhatsApp(modalMensaje.cliente.telefono);
    if (!tel) {
      window.alert('Este cliente no tiene teléfono cargado. Editá su ficha para agregarlo.');
      return;
    }
    const url = `https://wa.me/${tel}?text=${encodeURIComponent(modalMensaje.cuerpo)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const enviarPorEmail = () => {
    if (!modalMensaje) return;
    const mail = (modalMensaje.cliente.email || '').trim();
    if (!mail) {
      window.alert('Este cliente no tiene correo cargado. Editá su ficha para agregarlo.');
      return;
    }
    const url = `mailto:${encodeURIComponent(mail)}?subject=${encodeURIComponent(modalMensaje.asunto)}&body=${encodeURIComponent(modalMensaje.cuerpo)}`;
    window.open(url, '_self');
  };

  const copiarMensaje = async () => {
    if (!modalMensaje) return;
    try {
      await navigator.clipboard.writeText(modalMensaje.cuerpo);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      /* fallback silencioso */
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Encabezado */}
      <div className="view-header" style={{ marginBottom: 0 }}>
        <div className="section-heading">
          <Users size={16} />
          <span>Clientes & Comunicación</span>
        </div>
        <button className="btn btn-primary btn-sm" onClick={iniciarNuevo}>
          <Plus size={15} /> Nuevo cliente
        </button>
      </div>

      {/* KPIs */}
      <div className="metrics-strip">
        <div className="metric-card">
          <div className="metric-label">Total Clientes</div>
          <div className="metric-value">{kpis.total}</div>
          <div className="metric-sub">{kpis.activos} activo(s) · {kpis.conViajes} con viajes</div>
        </div>
        <div className="metric-card">
          <div className="metric-label">Cartera Vendida</div>
          <div className="metric-value">{formatearMonto(kpis.totalVendido, 'USD')}</div>
          <div className="metric-sub">Suma total de operaciones</div>
        </div>
        <div className="metric-card highlight-profit">
          <div className="metric-label">Saldo por Cobrar</div>
          <div className="metric-value" style={{ color: kpis.totalSaldo > 0 ? 'var(--danger)' : 'var(--success)' }}>
            {formatearMonto(kpis.totalSaldo, 'USD')}
          </div>
          <div className="metric-sub">{kpis.conSaldo} cliente(s) con saldo</div>
        </div>
        <div className="metric-card highlight-warning">
          <div className="metric-label">Con Cuotas Vencidas</div>
          <div className="metric-value" style={{ color: kpis.conVencidas > 0 ? 'var(--danger)' : 'var(--success)' }}>
            {kpis.conVencidas}
          </div>
          <div className="metric-sub">Listos para recordar por WA / Email</div>
        </div>
      </div>

      {/* Filtros y buscador */}
      <div className="card" style={{ padding: '14px 16px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginBottom: '10px' }}>
          {[
            { value: 'todos', label: `Todos (${kpis.total})` },
            { value: 'activo', label: `Activos (${kpis.activos})` },
            { value: 'conSaldo', label: `Con saldo (${kpis.conSaldo})` },
            { value: 'vencido', label: `Cuota vencida (${kpis.conVencidas})` },
            { value: 'inactivo', label: 'Inactivos' }
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`btn btn-sm ${filtroEstado === opt.value ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFiltroEstado(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div style={{ position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            className="input-field"
            style={{ paddingLeft: '34px' }}
            placeholder="Buscar por nombre, DNI, correo, teléfono, destino o ticket (TK-...)..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>
      </div>

      {/* Grilla de clientes + ficha lateral si hay uno seleccionado */}
      <div className={detalleActivo ? 'cal-layout' : ''}>
        <div className="card" style={{ minWidth: 0 }}>
          <div className="card-header">
            <div className="card-title-group">
              <div className="card-icon"><Users size={18} /></div>
              <div>
                <h3 className="card-title">Directorio de Clientes ({filtrados.length})</h3>
                <p className="card-subtitle">Hacé clic en WhatsApp o Correo para enviar un recordatorio o detalle prearmado</p>
              </div>
            </div>
          </div>

          <div className="jf-table-wrap">
            <table className="jf-table">
              <thead>
                <tr>
                  <th>Cliente / DNI</th>
                  <th>Contacto</th>
                  <th>Viajes</th>
                  <th style={{ textAlign: 'right' }}>Vendido</th>
                  <th style={{ textAlign: 'right' }}>Saldo</th>
                  <th>Comunicación y acciones</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '24px' }}>
                      Sin clientes que coincidan con el filtro.
                    </td>
                  </tr>
                ) : (
                  filtrados.map((item) => {
                    const c = item.cliente;
                    const seleccionado = clienteDetalleId === c.id;
                    return (
                      <tr key={c.id} style={seleccionado ? { background: 'rgba(13, 148, 136, 0.06)' } : undefined}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="jf-link"
                              style={{ fontWeight: 700 }}
                              onClick={() => setClienteDetalleId(seleccionado ? null : c.id)}
                            >
                              {c.nombre}
                            </button>
                            {item.vencidas > 0 && (
                              <span className="badge badge-danger" style={{ fontSize: '0.7rem' }}>
                                {item.vencidas} vencida(s)
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                            {c.documento ? `DNI ${c.documento}` : 'Sin DNI'}
                            {c.domicilio ? ` · ${c.domicilio}` : ''}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: '0.8rem' }}>{c.email || '—'}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{c.telefono || '—'}</div>
                        </td>
                        <td>
                          <span className="badge badge-neutral">{item.viajesCount} viaje(s)</span>
                          {item.proximaCuota?.fecha && (
                            <div style={{ fontSize: '0.72rem', color: item.proximaCuota.fecha < hoy ? '#b91c1c' : 'var(--text-muted)', marginTop: '2px' }}>
                              Próx: {formatFechaLarga(item.proximaCuota.fecha)}
                            </div>
                          )}
                        </td>
                        <td className="mono" style={{ textAlign: 'right' }}>
                          {formatearMonto(item.totalVenta, 'USD')}
                        </td>
                        <td
                          className="mono"
                          style={{
                            textAlign: 'right',
                            fontWeight: 700,
                            color: item.saldo > 0 ? 'var(--danger)' : 'var(--success)'
                          }}
                        >
                          {formatearMonto(item.saldo, 'USD')}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ background: '#16a34a', color: '#fff', border: 'none' }}
                              onClick={() => abrirComunicacion(item, 'whatsapp')}
                              title="Enviar mensaje por WhatsApp"
                            >
                              <MessageCircle size={13} /> WA
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => abrirComunicacion(item, 'email')}
                              title="Enviar correo electrónico"
                            >
                              <Mail size={13} /> Mail
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm btn-icon-only"
                              onClick={() => setClienteDetalleId(seleccionado ? null : c.id)}
                              title="Ver ficha completa"
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm btn-icon-only"
                              onClick={() => setEditando(c)}
                              title="Editar"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm btn-icon-only"
                              onClick={() => eliminar(c.id)}
                              title="Eliminar"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Panel lateral de ficha completa del cliente */}
        {detalleActivo && (
          <div className="card" style={{ minWidth: 0 }}>
            <div className="card-header">
              <div className="card-title-group">
                <div className="card-icon"><FileText size={18} /></div>
                <div>
                  <h3 className="card-title">{detalleActivo.cliente.nombre}</h3>
                  <p className="card-subtitle">
                    {detalleActivo.cliente.documento ? `DNI ${detalleActivo.cliente.documento} · ` : ''}
                    Alta {detalleActivo.cliente.fechaAlta ? formatFechaLarga(detalleActivo.cliente.fechaAlta) : '—'}
                  </p>
                </div>
              </div>
              <button className="btn btn-secondary btn-sm btn-icon-only" onClick={() => setClienteDetalleId(null)} title="Cerrar ficha">
                <X size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="panel-inset" style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div><strong>Email:</strong> {detalleActivo.cliente.email || 'No cargado'}</div>
                <div><strong>Teléfono:</strong> {detalleActivo.cliente.telefono || 'No cargado'}</div>
                {detalleActivo.cliente.domicilio && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <MapPin size={13} /> {detalleActivo.cliente.domicilio}
                  </div>
                )}
                {detalleActivo.cliente.observaciones && (
                  <div style={{ color: 'var(--text-muted)', marginTop: '4px' }}>{detalleActivo.cliente.observaciones}</div>
                )}
                <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-sm"
                    style={{ background: '#16a34a', color: '#fff', border: 'none' }}
                    onClick={() => abrirComunicacion(detalleActivo, 'whatsapp')}
                  >
                    <MessageCircle size={13} /> Enviar WhatsApp
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => abrirComunicacion(detalleActivo, 'email')}>
                    <Mail size={13} /> Enviar Correo
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setEditando(detalleActivo.cliente)}>
                    <Edit2 size={13} /> Editar datos
                  </button>
                </div>
              </div>

              <div>
                <h4 style={{ fontSize: '0.86rem', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Plane size={14} /> Viajes y Paquetes ({detalleActivo.viajesCount})
                </h4>
                {detalleActivo.resumen.movimientos.length === 0 ? (
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Sin viajes registrados.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {detalleActivo.resumen.movimientos.map((m) => (
                      <div key={m.ventaId} className="row-soft" style={{ fontSize: '0.8rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                          <div>
                            <span className="badge badge-neutral mono" style={{ marginRight: '6px' }}>{m.codigoTicket}</span>
                            <strong>{m.destino}</strong>
                          </div>
                          {onAbrirFicha && (
                            <button className="btn btn-secondary btn-sm" onClick={() => onAbrirFicha(m.ventaId, 'datos')}>
                              <ExternalLink size={12} /> Ficha
                            </button>
                          )}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', gap: '8px', flexWrap: 'wrap' }}>
                          <span>Total: <strong className="mono">{formatearMonto(m.totalVenta, m.moneda)}</strong></span>
                          <span>Cobrado: <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(m.cobrado, m.moneda)}</strong></span>
                          <span>Saldo: <strong className="mono" style={{ color: m.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}>{formatearMonto(m.saldo, m.moneda)}</strong></span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {detalleActivo.resumen.cuotasPendientes.length > 0 && (
                <div>
                  <h4 style={{ fontSize: '0.86rem', margin: '0 0 8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <CalendarClock size={14} /> Próximas cuotas pendientes ({detalleActivo.resumen.cuotasPendientes.length})
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {detalleActivo.resumen.cuotasPendientes.slice(0, 5).map((cuo) => (
                      <div key={cuo.id} className="row-soft" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.78rem' }}>
                        <div>
                          <strong>{cuo.concepto}</strong> · {cuo.destino}
                          <div style={{ color: cuo.fecha && cuo.fecha < hoy ? '#b91c1c' : 'var(--text-muted)' }}>
                            Vence {cuo.fecha ? formatFechaLarga(cuo.fecha) : 'Sin fecha'}
                          </div>
                        </div>
                        <strong className="mono">{formatearMonto(cuo.saldo, cuo.moneda)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal Crear / Editar cliente */}
      {(nuevo || editando) && (
        <div className="modal-backdrop" onClick={() => { setEditando(null); setNuevo(null); }}>
          <div className="modal-content" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="card-title" style={{ margin: 0 }}>{editando ? 'Editar cliente' : 'Nuevo cliente'}</h3>
              <button className="modal-close-btn" onClick={() => { setEditando(null); setNuevo(null); }}>×</button>
            </div>
            <div className="modal-body">
              {(() => {
                const c = editando || nuevo;
                const setC = editando ? setEditando : setNuevo;
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div>
                      <label className="form-label">Nombre / Razón social</label>
                      <input type="text" className="input-field" value={c.nombre} onChange={(e) => setC({ ...c, nombre: e.target.value })} />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label className="form-label">Documento / DNI</label>
                        <input type="text" className="input-field" value={c.documento} onChange={(e) => setC({ ...c, documento: e.target.value })} />
                      </div>
                      <div>
                        <label className="form-label">Estado</label>
                        <select className="select-field" value={c.estado} onChange={(e) => setC({ ...c, estado: e.target.value })}>
                          <option value="activo">Activo</option>
                          <option value="inactivo">Inactivo</option>
                        </select>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label className="form-label">Email</label>
                        <input type="email" className="input-field" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} />
                      </div>
                      <div>
                        <label className="form-label">Teléfono / WhatsApp</label>
                        <input type="text" className="input-field" value={c.telefono} onChange={(e) => setC({ ...c, telefono: e.target.value })} />
                      </div>
                    </div>
                    <div>
                      <label className="form-label">Domicilio</label>
                      <input type="text" className="input-field" value={c.domicilio} onChange={(e) => setC({ ...c, domicilio: e.target.value })} />
                    </div>
                    <div>
                      <label className="form-label">Observaciones</label>
                      <textarea className="input-field" value={c.observaciones} onChange={(e) => setC({ ...c, observaciones: e.target.value })} rows={3} />
                    </div>
                  </div>
                );
              })()}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary btn-sm" onClick={() => { setEditando(null); setNuevo(null); }}>
                <X size={14} /> Cancelar
              </button>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  if (editando) guardarEdicion();
                  else {
                    const norm = normalizarCliente(nuevo);
                    if (norm.nombre) {
                      persistir([norm, ...lista]);
                      setNuevo(null);
                    }
                  }
                }}
              >
                <Save size={14} /> Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Enviar WhatsApp / Correo */}
      {modalMensaje && (
        <div className="modal-backdrop" onClick={() => setModalMensaje(null)}>
          <div className="modal-content" style={{ maxWidth: '600px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div className="card-title-group">
                <div className="card-icon">
                  {modalMensaje.canal === 'whatsapp' ? <MessageCircle size={18} /> : <Mail size={18} />}
                </div>
                <div>
                  <h3 className="card-title">Contactar a {modalMensaje.cliente.nombre}</h3>
                  <p className="card-subtitle">
                    Tel: {modalMensaje.cliente.telefono || 'Sin teléfono'} · Email: {modalMensaje.cliente.email || 'Sin correo'}
                  </p>
                </div>
              </div>
              <button className="modal-close-btn" onClick={() => setModalMensaje(null)}>×</button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label className="form-label">Plantilla rápida</label>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  {[
                    { id: 'proxima', label: 'Próxima cuota' },
                    { id: 'vencida', label: 'Cuota vencida' },
                    { id: 'itinerario', label: 'Resumen del viaje' },
                    { id: 'libre', label: 'Mensaje libre' }
                  ].map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      className={`btn btn-sm ${modalMensaje.plantilla === tpl.id ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => cambiarPlantilla(tpl.id)}
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="form-label">Asunto (para correo)</label>
                <input
                  type="text"
                  className="input-field"
                  value={modalMensaje.asunto}
                  onChange={(e) => setModalMensaje((p) => ({ ...p, asunto: e.target.value }))}
                />
              </div>

              <div>
                <label className="form-label">Mensaje</label>
                <textarea
                  className="input-field"
                  rows={5}
                  value={modalMensaje.cuerpo}
                  onChange={(e) => setModalMensaje((p) => ({ ...p, cuerpo: e.target.value }))}
                />
              </div>
            </div>
            <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copiarMensaje}>
                {copiado ? <><Check size={14} /> Copiado</> : <><Copy size={14} /> Copiar texto</>}
              </button>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={enviarPorEmail}>
                  <Mail size={14} /> Enviar por Correo
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#16a34a', color: '#fff', border: 'none' }}
                  onClick={enviarPorWhatsApp}
                >
                  <MessageCircle size={14} /> Abrir en WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
