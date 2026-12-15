// ViajesHub.jsx - Pantalla inicial CRUD de Viajes: buscador de cliente, listado 1:N, edición, ticket y eliminación
import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  FileText,
  Plane,
  Calendar,
  Users,
  X,
  ArrowRight
} from 'lucide-react';
import { formatFechaLarga, formatearMonto } from '../../services/calendarioService';
import { normalizarServicios } from '../../services/serviciosService';
import { planDeVenta } from '../../services/planCobroService';
import './cargaViaje.css';

export default function ViajesHub({
  clientes = [],
  cotizaciones = [],
  planesCobro = [],
  pagosClientes = [],
  onNuevoViaje,
  onEditarViaje,
  onEliminarViaje,
  onAbrirFicha,
  onIrAClientes
}) {
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [clienteFiltroId, setClienteFiltroId] = useState('todos');

  const viajesPorCliente = useMemo(() => {
    const mapa = new Map();
    (cotizaciones || []).forEach((q) => {
      if (!q.clienteId) return;
      mapa.set(q.clienteId, (mapa.get(q.clienteId) || 0) + 1);
    });
    return mapa;
  }, [cotizaciones]);

  const cobradoPorViaje = useMemo(() => {
    const mapa = new Map();
    (pagosClientes || []).forEach((p) => {
      const apps = Array.isArray(p.aplicaciones) && p.aplicaciones.length > 0 ? p.aplicaciones : null;
      if (apps) {
        apps.forEach((a) => {
          const vid = a.cotizacionId || a.ventaId || p.cotizacionId || p.ventaId;
          if (!vid) return;
          mapa.set(vid, (mapa.get(vid) || 0) + (Number(a.monto) || 0));
        });
      } else {
        const vid = p.cotizacionId || p.ventaId;
        if (!vid) return;
        mapa.set(vid, (mapa.get(vid) || 0) + (Number(p.monto) || 0));
      }
    });
    return mapa;
  }, [pagosClientes]);

  const clientesFiltrados = useMemo(() => {
    const q = busquedaCliente.trim().toLowerCase();
    const lista = Array.isArray(clientes) ? clientes : [];
    if (!q) return lista;
    return lista.filter((c) => {
      const nom = String(c.nombre || `${c.nombrePila || ''} ${c.apellido || ''}`).toLowerCase();
      const dni = String(c.documento || '').toLowerCase();
      return nom.includes(q) || dni.includes(q);
    });
  }, [clientes, busquedaCliente]);

  const clienteSeleccionado = useMemo(
    () => (clientes || []).find((c) => c.id === clienteFiltroId) || null,
    [clientes, clienteFiltroId]
  );

  const viajesVisibles = useMemo(() => {
    const q = busquedaCliente.trim().toLowerCase();
    return (cotizaciones || []).filter((v) => {
      if (clienteFiltroId !== 'todos') {
        return v.clienteId === clienteFiltroId;
      }
      if (!q) return true;
      const nom = String(v.cliente || '').toLowerCase();
      const dni = String(v.dniCliente || '').toLowerCase();
      const dest = String(v.destino || '').toLowerCase();
      const tk = String(v.codigoTicket || '').toLowerCase();
      return nom.includes(q) || dni.includes(q) || dest.includes(q) || tk.includes(q);
    });
  }, [cotizaciones, clienteFiltroId, busquedaCliente]);

  const iniciarNuevo = () => {
    if (clienteSeleccionado) {
      onNuevoViaje({
        clienteId: clienteSeleccionado.id,
        cliente: clienteSeleccionado.nombre,
        dniCliente: clienteSeleccionado.documento || '',
        emailCliente: clienteSeleccionado.email || '',
        telefonoCliente: clienteSeleccionado.telefono || ''
      });
    } else {
      onNuevoViaje({});
    }
  };

  return (
    <div className="cv-page">
      <header className="cv-topbar">
        <div>
          <span className="cv-kicker">OPERACIONES · GESTIÓN DE VIAJES</span>
          <h2 className="cv-title">Viajes y Operaciones</h2>
          <p className="cv-subtitle">
            Buscá un cliente para ver sus viajes, editarlos, abrir su ticket o cargar una nueva operación en USD.
          </p>
        </div>

        <div className="cv-topbar-actions">
          {onIrAClientes && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onIrAClientes}>
              <Users size={14} /> Ir a Clientes
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={iniciarNuevo}>
            <Plus size={14} />{' '}
            {clienteSeleccionado ? `Nuevo viaje para ${clienteSeleccionado.nombre.split(' ')[0]}` : 'Nuevo viaje'}
          </button>
        </div>
      </header>

      {/* Buscador de cliente */}
      <section className="cv-section-card" style={{ padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 280px' }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
            />
            <input
              type="text"
              className="input-field"
              style={{ paddingLeft: '36px', width: '100%' }}
              placeholder="Buscar cliente por nombre, apellido, DNI, destino o ticket..."
              value={busquedaCliente}
              onChange={(e) => setBusquedaCliente(e.target.value)}
            />
            {busquedaCliente && (
              <button
                type="button"
                onClick={() => setBusquedaCliente('')}
                style={{
                  position: 'absolute',
                  right: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#64748b'
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Pastillas rápidas de clientes encontrados */}
        {clientesFiltrados.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '0.75rem' }}>
            <button
              type="button"
              className={`cv-trip-pill ${clienteFiltroId === 'todos' ? 'cv-trip-pill--active' : ''}`}
              onClick={() => setClienteFiltroId('todos')}
            >
              Todos ({(cotizaciones || []).length})
            </button>
            {clientesFiltrados.slice(0, 10).map((c) => {
              const cant = viajesPorCliente.get(c.id) || 0;
              const activo = clienteFiltroId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`cv-trip-pill ${activo ? 'cv-trip-pill--active' : ''}`}
                  onClick={() => setClienteFiltroId(activo ? 'todos' : c.id)}
                >
                  {c.nombre} · DNI {c.documento || 's/d'} · {cant} {cant === 1 ? 'viaje' : 'viajes'}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Listado CRUD de viajes */}
      {viajesVisibles.length === 0 ? (
        <section className="cv-section-card" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <Plane size={32} style={{ color: '#94a3b8', marginBottom: '0.5rem' }} />
          <h3 style={{ margin: '0 0 0.35rem', color: '#0f172a', fontSize: '1.05rem' }}>
            {clienteSeleccionado
              ? `${clienteSeleccionado.nombre} todavía no tiene viajes cargados`
              : 'Todavía no hay viajes que coincidan con la búsqueda'}
          </h3>
          <p style={{ margin: '0 0 1rem', color: '#64748b', fontSize: '0.88rem' }}>
            Creá un viaje para registrar sus servicios, vencimientos de proveedores y plan de cobro en USD.
          </p>
          <button type="button" className="btn btn-primary" onClick={iniciarNuevo}>
            <Plus size={15} />{' '}
            {clienteSeleccionado ? `Cargar primer viaje de ${clienteSeleccionado.nombre}` : 'Cargar nuevo viaje'}
          </button>
        </section>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {viajesVisibles.map((v) => {
            const srvs = normalizarServicios(v.servicios, { pax: v.pax }).filter((it) => it?.activo !== false);
            const plan = planDeVenta(planesCobro, v.id);
            const totalNeto =
              Number(v.totalNeto) || srvs.reduce((s, it) => s + (Number(it.precioNeto ?? it.montoTotalNeto) || 0), 0);
            const totalVenta = Number(v.precioVentaTotalManual ?? v.totalVenta) || 0;
            const cobrado = cobradoPorViaje.get(v.id) || 0;
            const saldo = Math.max(0, totalVenta - cobrado);
            const cantCuotas = plan?.cuotas?.length || 0;

            return (
              <div
                key={v.id}
                className="cv-section-card"
                style={{
                  padding: '1rem 1.25rem',
                  display: 'grid',
                  gridTemplateColumns: 'minmax(240px, 1.4fr) minmax(220px, 1fr) auto',
                  gap: '1rem',
                  alignItems: 'center'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.3rem' }}>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: '#eff6ff',
                        color: '#1d4ed8'
                      }}
                    >
                      {v.codigoTicket || v.id}
                    </span>
                    <span style={{ fontSize: '0.78rem', color: '#475569', fontWeight: 600 }}>
                      {v.cliente} {v.dniCliente ? `· DNI ${v.dniCliente}` : ''}
                    </span>
                  </div>
                  <h3 style={{ margin: '0 0 0.25rem', fontSize: '1.02rem', color: '#0f172a' }}>
                    {v.destino || 'Viaje sin destino'}
                  </h3>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', fontSize: '0.8rem', color: '#64748b' }}>
                    <span>
                      <Calendar size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                      {v.fechaViajeInicio ? formatFechaLarga(v.fechaViajeInicio) : 'Sin inicio'} →{' '}
                      {v.fechaViajeFin ? formatFechaLarga(v.fechaViajeFin) : 'Sin fin'}
                    </span>
                    <span>{srvs.length} {srvs.length === 1 ? 'servicio' : 'servicios'}</span>
                    <span>{cantCuotas > 0 ? `${cantCuotas} cuotas` : 'Sin plan de cobro'}</span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.5rem' }}>
                  <div>
                    <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase' }}>Neto</div>
                    <div className="mono" style={{ fontWeight: 700, fontSize: '0.88rem', color: '#0f172a' }}>
                      {formatearMonto(totalNeto, 'USD')}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase' }}>Venta</div>
                    <div className="mono" style={{ fontWeight: 700, fontSize: '0.88rem', color: '#1d4ed8' }}>
                      {formatearMonto(totalVenta, 'USD')}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase' }}>Por cobrar</div>
                    <div
                      className="mono"
                      style={{ fontWeight: 700, fontSize: '0.88rem', color: saldo > 0.005 ? '#dc2626' : '#15803d' }}
                    >
                      {formatearMonto(saldo, 'USD')}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onEditarViaje(v)}
                    title="Ver o editar viaje, servicios y plan de cobro"
                  >
                    <Edit2 size={13} /> Ver / Editar <ArrowRight size={13} />
                  </button>
                  {onAbrirFicha && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onAbrirFicha(v.id)}
                      title="Abrir Ticket completo del viaje"
                    >
                      <FileText size={13} /> Ticket
                    </button>
                  )}
                  {onEliminarViaje && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ color: '#dc2626', borderColor: '#fecaca' }}
                      onClick={() => onEliminarViaje(v)}
                      title="Eliminar viaje"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
