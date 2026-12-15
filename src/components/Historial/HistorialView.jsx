// HistorialView.jsx - List & Management of Trip Quotes
import React, { useState } from 'react';
import {
  Search,
  Filter,
  Edit,
  Trash2,
  Copy,
  Users,
  MapPin,
  Calendar,
  FolderOpen,
  MoreHorizontal,
  FileText
} from 'lucide-react';
import { normalizarServicios, totalNetoItems, SECCION_LABEL } from '../../services/serviciosService';
import { formatFechaLarga, formatearMonto } from '../../services/calendarioService';

export default function HistorialView({
  cotizaciones = [],
  onEditQuote,
  onDeleteQuote,
  onDuplicateQuote,
  onOpenClientDrive,
  onAbrirFicha
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('TODOS');
  const [menuAbierto, setMenuAbierto] = useState(null);

  // Filter quotes
  const filteredQuotes = cotizaciones.filter((q) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      (q.cliente || '').toLowerCase().includes(term) ||
      (q.dniCliente || '').toLowerCase().includes(term) ||
      (q.destino || '').toLowerCase().includes(term) ||
      (q.id || '').toLowerCase().includes(term);

    const matchesStatus = statusFilter === 'TODOS' || q.estado === statusFilter;

    return matchesSearch && matchesStatus;
  });

  // Calculate deadline urgency badge
  const getUrgencyBadge = (quote) => {
    const dates = [];
    normalizarServicios(quote.servicios, { pax: quote.pax }).forEach((item) => {
      if (!item.activo || !item.vencimientoTTOO) return;
      dates.push({
        label: `${SECCION_LABEL[item.tipo] || item.tipo} (${item.proveedor || 'Sin proveedor'})`,
        date: item.vencimientoTTOO
      });
    });

    if (dates.length === 0) return null;
    dates.sort((a, b) => new Date(a.date) - new Date(b.date));
    const earliest = dates[0];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const deadline = new Date(earliest.date);
    const diffDays = Math.ceil((deadline - today) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
      return <span className="badge badge-danger">Vencido {earliest.date}</span>;
    }
    if (diffDays <= 2) {
      return (
        <span className="badge badge-danger urgent-indicator" title={earliest.label}>
          ¡Vence en {diffDays === 0 ? 'HOY' : `${diffDays}d`}!
        </span>
      );
    }
    if (diffDays <= 7) {
      return <span className="badge badge-warning">Vence en {diffDays}d</span>;
    }
    return <span className="badge badge-neutral">Vence {earliest.date}</span>;
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Aceptada':
      case 'Pagada':
        return <span className="badge badge-success">{status}</span>;
      case 'Enviada':
        return <span className="badge badge-info">{status}</span>;
      case 'Vencida':
        return <span className="badge badge-danger">{status}</span>;
      default:
        return <span className="badge badge-neutral">{status || 'Borrador'}</span>;
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Search and Filter Toolbar */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: '280px' }}>
            <div className="input-wrapper" style={{ flex: 1 }}>
              <span className="input-prefix">
                <Search size={16} />
              </span>
              <input
                type="text"
                className="input-field input-with-prefix"
                placeholder="Buscar por cliente, DNI, destino o ID de cotización..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Filter size={15} color="var(--text-secondary)" />
              <select
                className="select-field"
                style={{ minWidth: '185px' }}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="TODOS">Todos los estados</option>
                <option value="Borrador">Borrador</option>
                <option value="Enviada">Enviada</option>
                <option value="Aceptada">Aceptada</option>
                <option value="Pagada">Pagada</option>
                <option value="Vencida">Vencida</option>
              </select>
            </div>
          </div>

          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Mostrando <strong>{filteredQuotes.length}</strong> de {cotizaciones.length} cotizaciones
          </div>
        </div>
      </div>

      {/* Quotes Cards / Table View */}
      {filteredQuotes.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <div className="empty-state-icon">
              <Search size={24} />
            </div>
            <h3>No se encontraron cotizaciones</h3>
            <p>Prueba ajustando los términos de búsqueda o el filtro de estado.</p>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredQuotes.map((q) => {
            // Net & Profit calculations for row
            const tn = totalNetoItems(normalizarServicios(q.servicios, { pax: q.pax }));

            const ventaTotal = Number(q.precioVentaTotalManual) || 0;
            const ganancia = ventaTotal - tn;
            const margen = ventaTotal > 0 ? (ganancia / ventaTotal) * 100 : 0;

            return (
              <div
                key={q.id}
                className="card"
                style={{
                  padding: '20px 24px',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(12, 1fr)',
                  alignItems: 'center',
                  gap: '16px',
                  transition: 'transform var(--transition-fast)'
                }}
              >
                {/* Client & ID Info (4 cols) */}
                <div style={{ gridColumn: 'span 4' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: '#eff6ff',
                        color: '#1d4ed8'
                      }}
                    >
                      {q.codigoTicket || q.id}
                    </span>
                    {getStatusBadge(q.estado)}
                    {getUrgencyBadge(q)}
                  </div>
                  <h4 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-main)', margin: '2px 0 4px' }}>
                    {q.cliente}
                  </h4>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    <MapPin size={14} color="var(--primary-light)" />
                    <span>{q.destino}</span>
                  </div>
                </div>

                {/* Dates & Pax Info (3 cols) */}
                <div style={{ gridColumn: 'span 3', borderLeft: '1px solid var(--bg-card-border)', paddingLeft: '16px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', color: 'var(--text-main)', marginBottom: '4px' }}>
                    <Calendar size={14} color="var(--text-secondary)" />
                    <span>
                      {q.fechaViajeInicio ? formatFechaLarga(q.fechaViajeInicio) : '—'} al{' '}
                      {q.fechaViajeFin ? formatFechaLarga(q.fechaViajeFin) : '—'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    <Users size={14} />
                    <span>
                      {q.pax} {q.pax === 1 ? 'Pasajero' : 'Pasajeros'}
                    </span>
                    <span style={{ margin: '0 4px' }}>•</span>
                    <span>Contratado: {q.fechaCotizacion ? formatFechaLarga(q.fechaCotizacion) : '—'}</span>
                  </div>
                </div>

                {/* Financial Summary (3 cols) */}
                <div style={{ gridColumn: 'span 3', borderLeft: '1px solid var(--bg-card-border)', paddingLeft: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                      Venta Total:
                    </span>
                    <span style={{ fontFamily: 'var(--font-heading)', fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-main)' }}>
                      {formatearMonto(ventaTotal, q.moneda || 'USD')}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                    <span>Costo neto: {formatearMonto(tn, q.moneda || 'USD')}</span>
                    <span style={{ color: ganancia >= 0 ? 'var(--success)' : 'var(--danger)', fontWeight: 700 }}>
                      Ganancia: +{formatearMonto(ganancia, q.moneda || 'USD')} ({margen.toFixed(1)}%)
                    </span>
                  </div>
                </div>

                {/* Actions (2 cols): la ficha es la acción principal; el resto va al menú */}
                <div style={{ gridColumn: 'span 2', position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={() => onAbrirFicha?.(q.id, 'datos')}
                    title={`Ver la ficha del viaje de ${q.cliente}`}
                  >
                    <FileText size={14} /> Ver ficha
                  </button>

                  <button
                    className="btn btn-secondary btn-icon-only"
                    onClick={() => setMenuAbierto(menuAbierto === q.id ? null : q.id)}
                    title="Más acciones"
                    aria-label="Más acciones"
                  >
                    <MoreHorizontal size={16} />
                  </button>

                  {menuAbierto === q.id && (
                    <div className="jf-acciones-menu">
                      <button onClick={() => { setMenuAbierto(null); onEditQuote(q); }}>
                        <Edit size={14} /> Editar cotización
                      </button>
                      <button onClick={() => { setMenuAbierto(null); onDuplicateQuote(q); }}>
                        <Copy size={14} /> Duplicar cotización
                      </button>
                      <button onClick={() => { setMenuAbierto(null); onOpenClientDrive(q.cliente); }}>
                        <FolderOpen size={14} /> Ver en Drive
                      </button>
                      <button className="jf-accion-peligrosa" onClick={() => { setMenuAbierto(null); onDeleteQuote(q.id); }}>
                        <Trash2 size={14} /> Eliminar cotización
                      </button>
                    </div>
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
