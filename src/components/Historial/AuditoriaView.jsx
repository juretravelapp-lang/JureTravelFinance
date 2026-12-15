// AuditoriaView.jsx - Auditoría e historial de operaciones relevantes
import React, { useState, useMemo, useEffect } from 'react';
import { ShieldCheck, Search, Clock, Database } from 'lucide-react';
import '../Cobranzas/calendarios.css';
import { cargarAuditoria, guardarAuditoria } from '../../services/auditoriaService';
import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { listarAuditoriaDB } from '../../services/sistemaSupabaseService';

export default function AuditoriaView() {
  const [lista, setLista] = useState(cargarAuditoria());

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let activo = true;
    listarAuditoriaDB()
      .then((rows) => {
        if (!activo || !Array.isArray(rows)) return;
        setLista(rows);
        guardarAuditoria(rows);
      })
      .catch((err) => {
        console.warn('Error cargando auditoría desde Supabase:', err?.message || err);
      });
    return () => {
      activo = false;
    };
  }, []);
  const [busqueda, setBusqueda] = useState('');
  const [filtroTabla, setFiltroTabla] = useState('todas');

  const tablasUnicas = useMemo(
    () => [...new Set((lista || []).map((a) => a.tabla).filter(Boolean))].sort(),
    [lista]
  );

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return (lista || []).filter((a) => {
      if (filtroTabla !== 'todas' && a.tabla !== filtroTabla) return false;
      if (!q) return true;
      return (
        (a.tabla || '').toLowerCase().includes(q) ||
        (a.accion || '').toLowerCase().includes(q) ||
        (a.usuario || '').toLowerCase().includes(q) ||
        (a.motivo || '').toLowerCase().includes(q)
      );
    });
  }, [lista, busqueda, filtroTabla]);

  const ultimoRegistro = lista[0]?.fecha ? String(lista[0].fecha).slice(0, 16).replace('T', ' ') : 'Sin eventos';

  return (
    <div className="cal-shell">
      <header className="cal-topbar">
        <div>
          <div className="cal-eyebrow">Configuración · Trazabilidad y Control</div>
          <h2 className="cal-title">
            <ShieldCheck size={20} color="var(--primary)" />
            Auditoría e historial de cambios
          </h2>
        </div>

        <div className="cal-topbar-right">
          <span className="badge badge-neutral mono">{filtrados.length} registro(s)</span>
        </div>
      </header>

      <div className="cal-kpi-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="cal-kpi-cell cal-kpi-cell--hero">
          <div className="cal-kpi-label">
            <span>Eventos registrados</span>
            <ShieldCheck size={14} />
          </div>
          <div className="cal-kpi-value">{lista.length}</div>
          <div className="cal-kpi-sub">Historial inmutable de operaciones</div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">
            <span>Tablas auditadas</span>
            <Database size={14} color="var(--primary)" />
          </div>
          <div className="cal-kpi-value" style={{ color: 'var(--jure-navy)' }}>{tablasUnicas.length}</div>
          <div className="cal-kpi-sub">Módulos con trazabilidad activa</div>
        </div>
        <div className="cal-kpi-cell">
          <div className="cal-kpi-label">
            <span>Último evento</span>
            <Clock size={14} />
          </div>
          <div className="cal-kpi-value" style={{ fontSize: '1.05rem', color: 'var(--jure-navy)' }}>{ultimoRegistro}</div>
          <div className="cal-kpi-sub">Marca temporal reciente</div>
        </div>
      </div>

      <div className="cal-toolbar">
        <div className="cal-toolbar-head" style={{ gap: '10px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
            <button
              type="button"
              className={`btn btn-sm ${filtroTabla === 'todas' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFiltroTabla('todas')}
            >
              Todas ({lista.length})
            </button>
            {tablasUnicas.map((tb) => (
              <button
                key={tb}
                type="button"
                className={`btn btn-sm ${filtroTabla === tb ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFiltroTabla(tb)}
              >
                {tb}
              </button>
            ))}
          </div>

          <div className="bil-search" style={{ maxWidth: '300px', flex: '1 1 220px' }}>
            <Search size={14} />
            <input
              type="text"
              className="input-field"
              placeholder="Buscar tabla, acción, usuario o motivo..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="cal-surface" style={{ padding: '1rem 1.2rem' }}>
        {filtrados.length === 0 ? (
          <div className="empty-state" style={{ padding: '32px 12px' }}>
            <div className="empty-state-icon"><ShieldCheck size={24} /></div>
            <h3>Sin registros de auditoría</h3>
            <p>Las reversiones, ajustes de caja y transferencias aparecerán aquí automáticamente.</p>
          </div>
        ) : (
          <div className="jf-table-wrap">
            <table className="jf-table">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Tabla</th>
                  <th scope="col">Acción</th>
                  <th scope="col">Usuario</th>
                  <th scope="col">Motivo / Detalle</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((a) => (
                  <tr key={a.id}>
                    <td className="mono">{String(a.fecha || '').slice(0, 16).replace('T', ' ') || '—'}</td>
                    <td><span className="badge badge-neutral mono">{a.tabla || '—'}</span></td>
                    <td><span className="badge badge-info">{a.accion || '—'}</span></td>
                    <td style={{ fontWeight: 600 }}>{a.usuario || 'Operador'}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{a.motivo || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
