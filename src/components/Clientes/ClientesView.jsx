// ClientesView.jsx - Directorio y Ficha de Clientes (Master-Detail CRM).
import React, { useState, useMemo } from 'react';
import {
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
  ExternalLink,
  AlertTriangle,
  CreditCard,
  FileText
} from 'lucide-react';
import './clientes.css';
import RegistrarCobroModal from '../Cobranzas/RegistrarCobroModal';
import EstadoCuentaModal from './EstadoCuentaModal';
import {
  derivarCobrosDesdeCotizaciones,
  imputarPagosPorViaje
} from '../../services/cobroService';
import {
  crearClienteVacio,
  normalizarCliente,
  guardarClientes,
  calcularEdad,
  existeClienteConDni,
  normalizarDni
} from '../../services/clientesService';
import {
  crearClienteDB,
  actualizarClienteDB,
  eliminarClienteDB
} from '../../services/clientesSupabaseService';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { ccCliente } from '../../services/cuentaCorrienteService';
import { formatearMonto, formatFechaLarga, hoyISO } from '../../services/calendarioService';

function inicialesDe(nombre = '') {
  const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'CL';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function limpiarTelefonoWhatsApp(tel = '') {
  const digits = String(tel || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('54') || digits.length >= 11) return digits;
  return `549${digits}`;
}

function armarMensajePlantilla(tipo, { cliente, resumen }) {
  const nombre = cliente?.nombrePila || cliente?.nombre || 'Cliente';
  const proxCuota = resumen?.cuotasPendientes?.[0] || null;
  const viaje = resumen?.movimientos?.[0] || null;
  const saldoTotal = resumen?.totales?.saldo || 0;
  const moneda = proxCuota?.moneda || viaje?.moneda || 'USD';

  switch (tipo) {
    case 'vencida': {
      const cuoTxt = proxCuota
        ? `${proxCuota.concepto} de ${formatearMonto(proxCuota.saldo, moneda)} (vencida el ${formatFechaLarga(proxCuota.fecha)})`
        : `saldo pendiente de ${formatearMonto(saldoTotal, moneda)}`;
      return {
        asunto: `Recordatorio de pago · ${viaje?.codigoTicket || 'Jure Travel'}`,
        cuerpo: `Hola ${nombre}, ¿cómo estás? Te escribimos de Jure Travel para recordarte que tenés pendiente ${cuoTxt}${viaje ? ` por tu viaje a ${viaje.destino} (${viaje.codigoTicket})` : ''}. Avisanos cualquier consulta. ¡Muchas gracias!`
      };
    }
    case 'itinerario':
      return {
        asunto: `Detalle de tu viaje ${viaje?.destino || ''} · ${viaje?.codigoTicket || 'Jure Travel'}`,
        cuerpo: `Hola ${nombre}, te compartimos el resumen de tu reserva${viaje ? ` a ${viaje.destino} (${viaje.codigoTicket})` : ''}. Total: ${formatearMonto(viaje?.totalVenta || resumen?.totales?.totalVenta || 0, moneda)} · Abonado: ${formatearMonto(viaje?.cobrado || resumen?.totales?.cobrado || 0, moneda)} · Saldo: ${formatearMonto(viaje?.saldo ?? saldoTotal, moneda)}.`
      };
    case 'libre':
      return {
        asunto: `Contacto Jure Travel · ${cliente?.nombre || nombre}`,
        cuerpo: `Hola ${nombre}, nos comunicamos desde Jure Travel. `
      };
    case 'proxima':
    default: {
      const cuoTxt = proxCuota
        ? `${proxCuota.concepto} por ${formatearMonto(proxCuota.saldo, moneda)} con vencimiento el ${formatFechaLarga(proxCuota.fecha)}`
        : `saldo de ${formatearMonto(saldoTotal, moneda)}`;
      return {
        asunto: `Próximo vencimiento de cuota · ${viaje?.codigoTicket || 'Jure Travel'}`,
        cuerpo: `Hola ${nombre}, te recordamos desde Jure Travel que tu próximo pago es ${cuoTxt}${viaje ? ` correspondiente a ${viaje.destino} (${viaje.codigoTicket})` : ''}.`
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
  pagosTTOO = [],
  cajas = [],
  onRegistrarCobroCliente,
  onAbrirFicha,
  onIniciarViaje
}) {
  const [lista, setLista] = useState(clientes || []);
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('todos'); // todos | activo | conSaldo | vencido
  const [editando, setEditando] = useState(null);
  const [nuevo, setNuevo] = useState(null);
  const [errorForm, setErrorForm] = useState('');
  const [clienteDuplicado, setClienteDuplicado] = useState(null);
  const [clienteDetalleId, setClienteDetalleId] = useState(null);
  const [modalMensaje, setModalMensaje] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const [cobroModalTarget, setCobroModalTarget] = useState(null);

  const hoy = hoyISO();
  const [estadoCuentaQuote, setEstadoCuentaQuote] = useState(null);

  const cobrosImputadosTodos = useMemo(() => {
    const base = derivarCobrosDesdeCotizaciones(cotizaciones);
    return imputarPagosPorViaje(base, pagosClientes);
  }, [cotizaciones, pagosClientes]);

  React.useEffect(() => {
    setLista(clientes || []);
  }, [clientes]);

  const persistir = (nuevaLista) => {
    setLista(nuevaLista);
    guardarClientes(nuevaLista);
    if (onPersistClientes) onPersistClientes(nuevaLista);
  };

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
      const saldosPorMoneda = {};
      resumen.movimientos.forEach((m) => {
        if (m.saldo > 0.005) {
          const mon = (m.moneda || 'USD').toUpperCase();
          saldosPorMoneda[mon] = (saldosPorMoneda[mon] || 0) + m.saldo;
        }
      });
      return {
        cliente: c,
        resumen,
        viajesCount: resumen.movimientos.length,
        saldo: resumen.totales.saldo,
        saldosPorMoneda: Object.entries(saldosPorMoneda),
        vencidas: resumen.vencidas,
        proximaCuota
      };
    });
  }, [lista, cotizaciones, pagosClientes, planesCobro]);

  const contadores = useMemo(() => {
    let activos = 0;
    let conSaldo = 0;
    let conVencidas = 0;
    clientesEnriquecidos.forEach((item) => {
      if (item.cliente.estado === 'activo') activos += 1;
      if (item.saldo > 0.005) conSaldo += 1;
      if (item.vencidas > 0) conVencidas += 1;
    });
    return { total: clientesEnriquecidos.length, activos, conSaldo, conVencidas };
  }, [clientesEnriquecidos]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const qDni = normalizarDni(busqueda);
    return clientesEnriquecidos.filter((item) => {
      const c = item.cliente;
      if (filtroEstado === 'activo' && c.estado !== 'activo') return false;
      if (filtroEstado === 'conSaldo' && item.saldo <= 0.005) return false;
      if (filtroEstado === 'vencido' && item.vencidas <= 0) return false;
      if (q) {
        const destinos = item.resumen.movimientos.map((m) => `${m.destino} ${m.codigoTicket}`).join(' ');
        const nombreCompleto = `${c.nombrePila || ''} ${c.apellido || ''} ${c.nombre || ''}`.toLowerCase();
        const dniMatch = qDni && normalizarDni(c.documento).includes(qDni);
        const texto = `${nombreCompleto} ${c.documento} ${c.email} ${c.telefono} ${destinos}`.toLowerCase();
        if (!dniMatch && !texto.includes(q)) return false;
      }
      return true;
    });
  }, [clientesEnriquecidos, filtroEstado, busqueda]);

  const detalleActivo = useMemo(
    () => (clienteDetalleId ? clientesEnriquecidos.find((x) => x.cliente.id === clienteDetalleId) || null : null),
    [clientesEnriquecidos, clienteDetalleId]
  );

  const iniciarNuevo = (prefill = null) => {
    const q = (typeof prefill === 'string' ? prefill : busqueda).trim();
    const soloDigitos = /^\d+$/.test(normalizarDni(q)) && normalizarDni(q).length >= 5;
    const partes = !soloDigitos && q ? q.split(/\s+/) : [];
    setErrorForm('');
    setClienteDuplicado(null);
    setNuevo(
      crearClienteVacio({
        documento: soloDigitos ? normalizarDni(q) : '',
        nombrePila: partes[0] || '',
        apellido: partes.slice(1).join(' ')
      })
    );
    setEditando(null);
  };

  const validarYGuardarCliente = async (draft, esEdicion) => {
    setErrorForm('');
    setClienteDuplicado(null);
    const norm = normalizarCliente(draft);
    if (!norm.nombrePila && !norm.nombre) {
      setErrorForm('Ingresá el nombre del cliente.');
      return;
    }
    if (norm.documento) {
      const dup = existeClienteConDni(lista, norm.documento, esEdicion ? norm.id : null);
      if (dup) {
        setErrorForm(`Ya existe un cliente registrado con el DNI ${dup.documento}: ${dup.nombre}.`);
        setClienteDuplicado(dup);
        return;
      }
    }
    const existe = lista.some((c) => c.id === norm.id);
    let guardado = norm;
    if (isSupabaseConfigured) {
      try {
        guardado = existe
          ? await actualizarClienteDB(norm.id, norm)
          : await crearClienteDB(norm);
      } catch (err) {
        setErrorForm(err?.message || 'No se pudo guardar el cliente en Supabase.');
        return;
      }
    }
    const nuevaLista = existe
      ? lista.map((c) => (c.id === norm.id ? guardado : c))
      : [guardado, ...lista];
    persistir(nuevaLista);
    setClienteDetalleId(guardado.id);
    setEditando(null);
    setNuevo(null);
  };

  const eliminar = async (id) => {
    if (!window.confirm('¿Eliminar este cliente del directorio?')) return;
    if (isSupabaseConfigured) {
      try {
        await eliminarClienteDB(id);
      } catch (err) {
        window.alert(err?.message || 'No se pudo eliminar el cliente en Supabase.');
        return;
      }
    }
    persistir(lista.filter((c) => c.id !== id));
    if (clienteDetalleId === id) setClienteDetalleId(null);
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
      window.alert('Este cliente no tiene celular cargado.');
      return;
    }
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(modalMensaje.cuerpo)}`, '_blank', 'noopener,noreferrer');
  };

  const enviarPorEmail = () => {
    if (!modalMensaje) return;
    const mail = (modalMensaje.cliente.email || '').trim();
    if (!mail) {
      window.alert('Este cliente no tiene correo electrónico cargado.');
      return;
    }
    window.open(`mailto:${encodeURIComponent(mail)}?subject=${encodeURIComponent(modalMensaje.asunto)}&body=${encodeURIComponent(modalMensaje.cuerpo)}`, '_self');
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

  // Detección instantánea de DNI duplicado mientras el usuario escribe en el modal
  const formActivo = editando || nuevo;
  const dupEnVivo = useMemo(() => {
    if (!formActivo?.documento) return null;
    return existeClienteConDni(lista, formActivo.documento, editando ? formActivo.id : null);
  }, [lista, formActivo?.documento, formActivo?.id, editando]);

  return (
    <div className="cli-shell">
      {/* Cabecera minimalista */}
      <div className="cli-topbar">
        <div className="cli-title-wrap">
          <h2 className="cli-title">Clientes</h2>
          <span className="cli-count">
            {contadores.total === 0
              ? 'Sin registros'
              : `${contadores.total} ${contadores.total === 1 ? 'registrado' : 'registrados'}`}
          </span>
        </div>

        <button type="button" className="btn btn-primary btn-sm" onClick={() => iniciarNuevo('')}>
          <Plus size={15} /> Nuevo cliente
        </button>
      </div>

      {/* Barra unificada: búsqueda por DNI / Nombre + filtros segmentados */}
      <div className="cli-toolbar">
        <div className="cli-search-box">
          <Search size={15} className="cli-search-icon" />
          <input
            type="text"
            className="cli-search-input"
            placeholder="Buscar por DNI, nombre o apellido..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          {busqueda && (
            <button
              type="button"
              className="cli-search-clear"
              onClick={() => setBusqueda('')}
              title="Limpiar búsqueda"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="cli-segments" role="tablist" aria-label="Filtrar clientes">
          {[
            { value: 'todos', label: `Todos (${contadores.total})` },
            { value: 'conSaldo', label: `Con saldo (${contadores.conSaldo})` },
            { value: 'vencido', label: `Vencida (${contadores.conVencidas})` },
            { value: 'activo', label: `Activos (${contadores.activos})` }
          ].map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`cli-seg-btn ${filtroEstado === opt.value ? 'is-active' : ''}`}
              onClick={() => setFiltroEstado(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Workspace Master-Detail */}
      <div className={`cli-workspace ${detalleActivo ? 'has-detail' : ''}`}>
        {/* Tabla principal */}
        <div className="cli-table-surface">
          {filtrados.length === 0 ? (
            <div className="cli-empty">
              <h4>
                {lista.length === 0
                  ? 'Todavía no hay clientes registrados'
                  : 'No encontramos coincidencias'}
              </h4>
              <p>
                {lista.length === 0
                  ? 'Registrá el primer cliente para asociarle viajes, planes de cobro y seguimientos.'
                  : `No hay clientes que coincidan con "${busqueda.trim() || filtroEstado}".`}
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => iniciarNuevo(busqueda)}>
                <Plus size={14} /> {busqueda.trim() ? `Registrar "${busqueda.trim()}"` : 'Nuevo cliente'}
              </button>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="cli-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Contacto</th>
                    <th>Viajes</th>
                    <th style={{ textAlign: 'right' }}>Situación</th>
                  </tr>
                </thead>
                <tbody>
                  {filtrados.map((item) => {
                    const c = item.cliente;
                    const seleccionado = clienteDetalleId === c.id;
                    const dotClass =
                      item.vencidas > 0
                        ? 'danger'
                        : item.saldo > 0.005
                          ? 'warn'
                          : item.viajesCount > 0
                            ? 'ok'
                            : 'muted';
                    return (
                      <tr
                        key={c.id}
                        className={seleccionado ? 'is-selected' : undefined}
                        onClick={() => setClienteDetalleId(seleccionado ? null : c.id)}
                      >
                        <td>
                          <div className="cli-identity">
                            <div className="cli-avatar">{inicialesDe(c.nombre)}</div>
                            <div style={{ minWidth: 0 }}>
                              <div className="cli-name">{c.nombre}</div>
                              <div className="cli-sub mono">
                                {c.documento ? `DNI ${c.documento}` : 'Sin DNI'}
                                {c.edad !== '' && c.edad !== undefined ? ` · ${c.edad} años` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: '0.82rem', color: 'var(--text-main)' }}>{c.telefono || '—'}</div>
                          <div className="cli-sub">{c.email || '—'}</div>
                        </td>
                        <td>
                          <span style={{ fontSize: '0.82rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                            {item.viajesCount === 0
                              ? 'Sin viajes'
                              : `${item.viajesCount} ${item.viajesCount === 1 ? 'viaje' : 'viajes'}`}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {item.saldosPorMoneda.length > 0 ? (
                            <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                              <span className="cli-status-pill" style={{ color: item.vencidas > 0 ? 'var(--danger)' : 'var(--warning)' }}>
                                <span className={`cli-dot ${dotClass}`} />
                                {item.vencidas > 0 ? `${item.vencidas} vencida(s)` : 'Saldo pendiente'}
                              </span>
                              <span className="cli-sub mono">
                                {item.saldosPorMoneda.map(([mon, val]) => formatearMonto(val, mon)).join(' · ')}
                              </span>
                            </div>
                          ) : (
                            <span className="cli-status-pill" style={{ color: item.viajesCount > 0 ? 'var(--success)' : 'var(--text-muted)' }}>
                              <span className={`cli-dot ${dotClass}`} />
                              {item.viajesCount > 0 ? 'Al día' : 'Sin saldo'}
                            </span>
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

        {/* Panel derecho: Ficha del cliente seleccionado */}
        {detalleActivo && (
          <aside className="cli-inspector">
            <div className="cli-inspector-head">
              <div className="cli-inspector-top">
                <div className="cli-identity">
                  <div className="cli-avatar is-lg">{inicialesDe(detalleActivo.cliente.nombre)}</div>
                  <div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-main)' }}>
                      {detalleActivo.cliente.nombre}
                    </div>
                    <div className="cli-sub mono">
                      {detalleActivo.cliente.documento ? `DNI ${detalleActivo.cliente.documento}` : 'Sin DNI'}
                      {detalleActivo.cliente.edad !== '' && detalleActivo.cliente.edad !== undefined
                        ? ` · ${detalleActivo.cliente.edad} años`
                        : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-icon-only"
                  onClick={() => setClienteDetalleId(null)}
                  title="Cerrar ficha"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="cli-inspector-actions">
                {onIniciarViaje && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: '1 1 auto' }}
                    onClick={() => onIniciarViaje(detalleActivo.cliente)}
                  >
                    <Plane size={14} /> Cargar nuevo viaje
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-icon-only"
                  onClick={() => abrirComunicacion(detalleActivo, 'whatsapp')}
                  title="Enviar WhatsApp"
                >
                  <MessageCircle size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-icon-only"
                  onClick={() => abrirComunicacion(detalleActivo, 'email')}
                  title="Enviar Correo"
                >
                  <Mail size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-icon-only"
                  onClick={() => {
                    setErrorForm('');
                    setClienteDuplicado(null);
                    setEditando(detalleActivo.cliente);
                  }}
                  title="Editar datos personales"
                >
                  <Edit2 size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm btn-icon-only"
                  onClick={() => eliminar(detalleActivo.cliente.id)}
                  title="Eliminar cliente"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {/* Datos personales (separados del viaje) */}
            <div className="cli-inspector-section">
              <div className="cli-section-label">
                <span>Datos personales</span>
                <span>Alta {detalleActivo.cliente.fechaAlta ? formatFechaLarga(detalleActivo.cliente.fechaAlta) : '—'}</span>
              </div>
              <div className="cli-kv-grid">
                <div>
                  <div className="cli-kv-label">Nombre</div>
                  <div className="cli-kv-val">{detalleActivo.cliente.nombrePila || '—'}</div>
                </div>
                <div>
                  <div className="cli-kv-label">Apellido</div>
                  <div className="cli-kv-val">{detalleActivo.cliente.apellido || '—'}</div>
                </div>
                <div>
                  <div className="cli-kv-label">DNI</div>
                  <div className="cli-kv-val mono">{detalleActivo.cliente.documento || '—'}</div>
                </div>
                <div>
                  <div className="cli-kv-label">Fecha nac. / Edad</div>
                  <div className="cli-kv-val">
                    {detalleActivo.cliente.fechaNacimiento ? formatFechaLarga(detalleActivo.cliente.fechaNacimiento) : '—'}
                    {detalleActivo.cliente.edad !== '' && detalleActivo.cliente.edad !== undefined
                      ? ` (${detalleActivo.cliente.edad})`
                      : ''}
                  </div>
                </div>
                <div>
                  <div className="cli-kv-label">Celular</div>
                  <div className="cli-kv-val">{detalleActivo.cliente.telefono || '—'}</div>
                </div>
                <div>
                  <div className="cli-kv-label">Correo electrónico</div>
                  <div className="cli-kv-val">{detalleActivo.cliente.email || '—'}</div>
                </div>
                {detalleActivo.cliente.domicilio && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="cli-kv-label">Domicilio</div>
                    <div className="cli-kv-val">{detalleActivo.cliente.domicilio}</div>
                  </div>
                )}
                {detalleActivo.cliente.observaciones && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <div className="cli-kv-label">Observaciones</div>
                    <div className="cli-kv-val" style={{ color: 'var(--text-secondary)' }}>{detalleActivo.cliente.observaciones}</div>
                  </div>
                )}
              </div>
            </div>

            {/* Viajes 1:N */}
            <div className="cli-inspector-section">
              <div className="cli-section-label">
                <span>Viajes contratados ({detalleActivo.viajesCount})</span>
                <span>Responsable de pago</span>
              </div>
              {detalleActivo.resumen.movimientos.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Este cliente todavía no tiene viajes cargados.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {detalleActivo.resumen.movimientos.map((m) => (
                    <div key={m.ventaId} className="cli-trip-row">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <div style={{ minWidth: 0 }}>
                          <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginRight: '6px' }}>
                            {m.codigoTicket}
                          </span>
                          <strong style={{ fontSize: '0.84rem' }}>{m.destino}</strong>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                          {m.saldo > 0.005 && onRegistrarCobroCliente && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                              onClick={() =>
                                setCobroModalTarget({
                                  cliente:
                                    detalleActivo.cliente?.nombre ||
                                    `${detalleActivo.cliente?.nombrePila || ''} ${detalleActivo.cliente?.apellido || ''}`.trim(),
                                  clienteId: detalleActivo.cliente?.id || '',
                                  cotizacionId: m.ventaId,
                                  codigoTicket: m.codigoTicket,
                                  saldo: m.saldo,
                                  moneda: m.moneda || 'USD'
                                })
                              }
                            >
                              <CreditCard size={11} /> Cobrar
                            </button>
                          )}
                          {onAbrirFicha && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                              onClick={() => onAbrirFicha(m.ventaId, 'datos')}
                            >
                              Ticket <ExternalLink size={11} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                            title="Ver estado de cuenta del cliente y exportar PDF"
                            onClick={() => {
                              const q = (cotizaciones || []).find((x) => x.id === m.ventaId);
                              if (q) setEstadoCuentaQuote(q);
                            }}
                          >
                            <FileText size={11} /> Estado cuenta
                          </button>
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.77rem', color: 'var(--text-secondary)' }}>
                        <span>Venta: <strong className="mono">{formatearMonto(m.totalVenta, m.moneda)}</strong></span>
                        <span>Cobrado: <strong className="mono" style={{ color: 'var(--success)' }}>{formatearMonto(m.cobrado, m.moneda)}</strong></span>
                        <span>Saldo: <strong className="mono" style={{ color: m.saldo > 0 ? 'var(--danger)' : 'var(--success)' }}>{formatearMonto(m.saldo, m.moneda)}</strong></span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Próximas cuotas */}
            {detalleActivo.resumen.cuotasPendientes.length > 0 && (
              <div className="cli-inspector-section">
                <div className="cli-section-label">
                  <span>Próximos vencimientos ({detalleActivo.resumen.cuotasPendientes.length})</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {detalleActivo.resumen.cuotasPendientes.slice(0, 4).map((cuo) => (
                    <div
                      key={cuo.id}
                      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.79rem', padding: '6px 0', borderBottom: '1px dashed var(--border)' }}
                    >
                      <div>
                        <strong>{cuo.concepto}</strong>
                        <div style={{ fontSize: '0.73rem', color: cuo.fecha && cuo.fecha < hoy ? 'var(--danger)' : 'var(--text-muted)' }}>
                          {cuo.fecha ? formatFechaLarga(cuo.fecha) : 'Sin fecha'} · {cuo.destino}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        <strong className="mono">{formatearMonto(cuo.saldo, cuo.moneda)}</strong>
                        {onRegistrarCobroCliente && cuo.saldo > 0.005 && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                            onClick={() =>
                              setCobroModalTarget({
                                cliente:
                                  detalleActivo.cliente?.nombre ||
                                  `${detalleActivo.cliente?.nombrePila || ''} ${detalleActivo.cliente?.apellido || ''}`.trim(),
                                clienteId: detalleActivo.cliente?.id || '',
                                cotizacionId: cuo.ventaId,
                                codigoTicket: cuo.codigoTicket || (cuo.ventaId ? String(cuo.ventaId).replace(/^COT-/, 'TK-') : ''),
                                cuotaId: cuo.id,
                                cuotaConcepto: cuo.concepto,
                                saldo: cuo.saldo,
                                moneda: cuo.moneda || 'USD'
                              })
                            }
                          >
                            Cobrar
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Modal Alta / Edición de Cliente */}
      {formActivo && (
        <div className="modal-backdrop" onClick={() => { setEditando(null); setNuevo(null); }}>
          <div className="modal-content" style={{ maxWidth: '520px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="card-title" style={{ margin: 0 }}>{editando ? 'Editar cliente' : 'Nuevo cliente'}</h3>
              <button type="button" className="modal-close-btn" onClick={() => { setEditando(null); setNuevo(null); }}>×</button>
            </div>
            <div className="modal-body">
              {(() => {
                const c = formActivo;
                const setC = editando ? setEditando : setNuevo;
                const edadCalculada = calcularEdad(c.fechaNacimiento);
                const avisoDup = dupEnVivo;
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {(errorForm || avisoDup) && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: '8px',
                          background: 'var(--danger-bg)',
                          border: '1px solid var(--danger-border)',
                          color: 'var(--danger)',
                          fontSize: '0.82rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px'
                        }}
                      >
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <AlertTriangle size={14} />
                          {errorForm || `El DNI ${avisoDup.documento} ya pertenece a ${avisoDup.nombre}.`}
                        </span>
                        {(clienteDuplicado || avisoDup) && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ alignSelf: 'flex-start' }}
                            onClick={() => {
                              const target = clienteDuplicado || avisoDup;
                              setClienteDetalleId(target.id);
                              setEditando(null);
                              setNuevo(null);
                              setErrorForm('');
                              setClienteDuplicado(null);
                            }}
                          >
                            Ver ficha de {(clienteDuplicado || avisoDup).nombre}
                          </button>
                        )}
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label className="form-label">Nombre *</label>
                        <input
                          type="text"
                          className="input-field"
                          value={c.nombrePila ?? ''}
                          onChange={(e) => setC({ ...c, nombrePila: e.target.value, nombre: `${e.target.value} ${c.apellido || ''}`.trim() })}
                        />
                      </div>
                      <div>
                        <label className="form-label">Apellido *</label>
                        <input
                          type="text"
                          className="input-field"
                          value={c.apellido ?? ''}
                          onChange={(e) => setC({ ...c, apellido: e.target.value, nombre: `${c.nombrePila || ''} ${e.target.value}`.trim() })}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 100px', gap: '10px' }}>
                      <div>
                        <label className="form-label">DNI *</label>
                        <input
                          type="text"
                          className="input-field mono"
                          value={c.documento}
                          onChange={(e) => {
                            setErrorForm('');
                            setClienteDuplicado(null);
                            setC({ ...c, documento: e.target.value });
                          }}
                        />
                      </div>
                      <div>
                        <label className="form-label">Fecha de nacimiento</label>
                        <input
                          type="date"
                          className="input-field"
                          value={c.fechaNacimiento || ''}
                          onChange={(e) => setC({ ...c, fechaNacimiento: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="form-label">Edad</label>
                        <input
                          type="text"
                          className="input-field"
                          value={edadCalculada !== '' ? `${edadCalculada} años` : '—'}
                          readOnly
                          disabled
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                      <div>
                        <label className="form-label">Celular</label>
                        <input type="text" className="input-field" value={c.telefono} onChange={(e) => setC({ ...c, telefono: e.target.value })} />
                      </div>
                      <div>
                        <label className="form-label">Correo electrónico</label>
                        <input type="email" className="input-field" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 130px', gap: '10px' }}>
                      <div>
                        <label className="form-label">Domicilio (opcional)</label>
                        <input type="text" className="input-field" value={c.domicilio} onChange={(e) => setC({ ...c, domicilio: e.target.value })} />
                      </div>
                      <div>
                        <label className="form-label">Estado</label>
                        <select className="select-field" value={c.estado} onChange={(e) => setC({ ...c, estado: e.target.value })}>
                          <option value="activo">Activo</option>
                          <option value="inactivo">Inactivo</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="form-label">Observaciones</label>
                      <textarea className="input-field" value={c.observaciones} onChange={(e) => setC({ ...c, observaciones: e.target.value })} rows={2} />
                    </div>
                  </div>
                );
              })()}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setEditando(null); setNuevo(null); }}>
                <X size={14} /> Cancelar
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={Boolean(dupEnVivo)}
                onClick={() => validarYGuardarCliente(formActivo, Boolean(editando))}
              >
                <Save size={14} /> Guardar cliente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Contactar (WhatsApp / Correo) */}
      {modalMensaje && (
        <div className="modal-backdrop" onClick={() => setModalMensaje(null)}>
          <div className="modal-content" style={{ maxWidth: '580px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 className="card-title" style={{ margin: 0 }}>Contactar a {modalMensaje.cliente.nombre}</h3>
                <p className="card-subtitle">
                  {modalMensaje.cliente.telefono || 'Sin celular'} · {modalMensaje.cliente.email || 'Sin correo'}
                </p>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setModalMensaje(null)}>×</button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="cli-segments">
                {[
                  { id: 'proxima', label: 'Próxima cuota' },
                  { id: 'vencida', label: 'Cuota vencida' },
                  { id: 'itinerario', label: 'Resumen viaje' },
                  { id: 'libre', label: 'Mensaje libre' }
                ].map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className={`cli-seg-btn ${modalMensaje.plantilla === tpl.id ? 'is-active' : ''}`}
                    onClick={() => cambiarPlantilla(tpl.id)}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
              <div>
                <label className="form-label">Asunto</label>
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
                  rows={4}
                  value={modalMensaje.cuerpo}
                  onChange={(e) => setModalMensaje((p) => ({ ...p, cuerpo: e.target.value }))}
                />
              </div>
            </div>
            <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={copiarMensaje}>
                {copiado ? <><Check size={14} /> Copiado</> : <><Copy size={14} /> Copiar</>}
              </button>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={enviarPorEmail}>
                  <Mail size={14} /> Correo
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={enviarPorWhatsApp}>
                  <MessageCircle size={14} /> WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal de cobro directo desde la ficha del cliente */}
      {cobroModalTarget && onRegistrarCobroCliente && (
        <RegistrarCobroModal
          key={`cobro-cli-${cobroModalTarget.cotizacionId}-${cobroModalTarget.cuotaId || 'viaje'}`}
          cobro={cobroModalTarget}
          clientesUnicos={[cobroModalTarget.cliente].filter(Boolean)}
          cobros={cobrosImputadosTodos}
          pagosClientes={pagosClientes}
          pagosTTOO={pagosTTOO}
          cotizaciones={cotizaciones}
          planesCobro={planesCobro}
          cajas={cajas}
          onCerrar={() => setCobroModalTarget(null)}
          onGuardar={(pagosNuevos) => {
            onRegistrarCobroCliente(pagosNuevos);
            setCobroModalTarget(null);
          }}
        />
      )}
      {estadoCuentaQuote && (
        <EstadoCuentaModal
          quote={estadoCuentaQuote}
          cliente={detalleActivo?.cliente || null}
          planesCobro={planesCobro}
          pagosClientes={pagosClientes}
          onClose={() => setEstadoCuentaQuote(null)}
        />
      )}
    </div>
  );
}
