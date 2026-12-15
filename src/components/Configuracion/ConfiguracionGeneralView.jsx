// ConfiguracionGeneralView.jsx - Configuración general, catálogos y reglas de la agencia
import React, { useEffect, useState } from 'react';
import {
  Settings,
  Save,
  Plus,
  Trash2,
  Building,
  Tags,
  CreditCard,
  Layers,
  CheckCircle2
} from 'lucide-react';
import '../Cobranzas/calendarios.css';
import { cargarConfigGeneral, guardarConfigGeneral } from '../../services/configGeneralService';
import { cargarTiposServicio, guardarTiposServicio } from '../../services/tiposServicioService';
import { cargarMedios, guardarMedios } from '../../services/mediosService';
import { cargarCategoriasCaja, guardarCategoriasCaja } from '../../services/cajaService';
import { listarTiposServicioDB, sincronizarTiposServicioDB } from '../../services/proveedoresSupabaseService';
import {
  listarCategoriasCajaDB,
  sincronizarCategoriasCajaDB,
  listarMediosPagoDB,
  sincronizarMediosPagoDB
} from '../../services/configSupabaseService';
import { isSupabaseConfigured } from '../../lib/supabaseClient';

const TABS_CONFIG = [
  { id: 'agencia', label: 'Datos de la agencia', Icon: Building },
  { id: 'categorias', label: 'Categorías de caja', Icon: Tags },
  { id: 'medios', label: 'Medios de cobro y pago', Icon: CreditCard },
  { id: 'servicios', label: 'Tipos de servicio', Icon: Layers }
];

export default function ConfiguracionGeneralView() {
  const [tab, setTab] = useState('agencia');
  const [cfg, setCfg] = useState(cargarConfigGeneral());
  const [tipos, setTipos] = useState(cargarTiposServicio());
  const [medios, setMedios] = useState(cargarMedios());
  const [categoriasCaja, setCategoriasCaja] = useState(() => cargarCategoriasCaja());
  const [nuevaIngreso, setNuevaIngreso] = useState('');
  const [nuevaEgreso, setNuevaEgreso] = useState('');
  const [guardado, setGuardado] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let activo = true;
    listarTiposServicioDB()
      .then((dbTipos) => {
        if (!activo || !Array.isArray(dbTipos) || dbTipos.length === 0) return;
        setTipos(dbTipos);
        guardarTiposServicio(dbTipos);
      })
      .catch(() => { /* noop */ });

    listarCategoriasCajaDB()
      .then((dbCats) => {
        if (!activo || !Array.isArray(dbCats) || dbCats.length === 0) return;
        setCategoriasCaja(dbCats);
        guardarCategoriasCaja(dbCats);
      })
      .catch(() => { /* noop */ });

    listarMediosPagoDB()
      .then((dbMedios) => {
        if (!activo || !Array.isArray(dbMedios) || dbMedios.length === 0) return;
        setMedios(dbMedios);
        guardarMedios(dbMedios);
      })
      .catch(() => { /* noop */ });

    return () => { activo = false; };
  }, []);

  const guardar = async () => {
    guardarConfigGeneral(cfg);
    guardarTiposServicio(tipos);
    guardarMedios(medios);
    guardarCategoriasCaja(categoriasCaja);
    if (isSupabaseConfigured) {
      try {
        await Promise.all([
          sincronizarTiposServicioDB(tipos),
          sincronizarCategoriasCajaDB(categoriasCaja),
          sincronizarMediosPagoDB(medios)
        ]);
      } catch (err) {
        console.error('Error guardando configuración en Supabase:', err);
      }
    }
    setGuardado(true);
    setTimeout(() => setGuardado(false), 2500);
  };

  const agregarCategoriaTipo = (tipo) => {
    const nombre = (tipo === 'ingreso' ? nuevaIngreso : nuevaEgreso).trim();
    if (!nombre) return;
    const nueva = {
      id: `cat-${tipo}-${Date.now()}`,
      label: nombre,
      tipoDefault: tipo,
      color: tipo === 'ingreso' ? '#10b981' : '#64748b'
    };
    setCategoriasCaja((prev) => [...prev, nueva]);
    if (tipo === 'ingreso') setNuevaIngreso('');
    else setNuevaEgreso('');
  };

  const actualizarCategoria = (id, label) => {
    setCategoriasCaja((prev) => prev.map((c) => (c.id === id ? { ...c, label } : c)));
  };

  const eliminarCategoria = (id) => {
    if (id === 'apalancamiento') return;
    setCategoriasCaja((prev) => prev.filter((c) => c.id !== id));
  };

  const categoriasIngreso = categoriasCaja.filter((c) => c.tipoDefault === 'ingreso');
  const categoriasEgreso = categoriasCaja.filter((c) => c.tipoDefault !== 'ingreso');

  return (
    <div className="cal-shell">
      <header className="cal-topbar">
        <div>
          <div className="cal-eyebrow">Configuración · Agencia y Catálogos</div>
          <h2 className="cal-title">
            <Settings size={20} color="var(--primary)" />
            Configuración general
          </h2>
        </div>

        <div className="cal-topbar-right">
          {guardado && (
            <span className="badge badge-success" style={{ gap: '4px' }}>
              <CheckCircle2 size={13} /> Cambios guardados
            </span>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={guardar}>
            <Save size={14} /> Guardar configuración
          </button>
        </div>
      </header>

      {/* Navegación por pestañas limpia */}
      <div className="cal-toolbar" style={{ padding: '0.65rem 0.9rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {TABS_CONFIG.map((t) => {
            const Icon = t.Icon;
            const activo = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`btn btn-sm ${activo ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTab(t.id)}
              >
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: Datos de la agencia */}
      {tab === 'agencia' && (
        <div className="cal-surface" style={{ padding: '1.25rem 1.4rem' }}>
          <div style={{ marginBottom: '1rem' }}>
            <h3 className="card-title" style={{ margin: 0 }}>Parámetros operativos de la agencia</h3>
            <p className="card-subtitle" style={{ margin: '2px 0 0' }}>
              Reglas globales de moneda, alertas y vencimientos.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '14px' }}>
            <div>
              <label className="form-label">Nombre de la agencia</label>
              <input
                type="text"
                className="input-field"
                value={cfg.nombreAgencia}
                onChange={(e) => setCfg({ ...cfg, nombreAgencia: e.target.value })}
              />
            </div>

            <div>
              <label className="form-label">Moneda predeterminada</label>
              <select
                className="select-field"
                value={cfg.monedaDefault}
                onChange={(e) => setCfg({ ...cfg, monedaDefault: e.target.value })}
              >
                <option value="USD">USD</option>
              </select>
            </div>

            <div>
              <label className="form-label">Zona horaria</label>
              <input
                type="text"
                className="input-field"
                value={cfg.zonaHoraria}
                onChange={(e) => setCfg({ ...cfg, zonaHoraria: e.target.value })}
              />
            </div>

            <div>
              <label className="form-label">Formato de fecha</label>
              <select
                className="select-field"
                value={cfg.formatoFecha}
                onChange={(e) => setCfg({ ...cfg, formatoFecha: e.target.value })}
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>

            <div>
              <label className="form-label">Anticipación de alertas (días)</label>
              <input
                type="number"
                min="0"
                className="input-field mono"
                value={cfg.anticipacionAlertasDias}
                onChange={(e) => setCfg({ ...cfg, anticipacionAlertasDias: Number(e.target.value) })}
              />
            </div>

            <div>
              <label className="form-label">Porcentaje de anticipo sugerido (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                className="input-field mono"
                value={cfg.porcentajeAnticipoSugerido}
                onChange={(e) => setCfg({ ...cfg, porcentajeAnticipoSugerido: Number(e.target.value) })}
              />
            </div>

            <div>
              <label className="form-label">Regla días hábiles</label>
              <select
                className="select-field"
                value={cfg.reglaDiasHabiles}
                onChange={(e) => setCfg({ ...cfg, reglaDiasHabiles: e.target.value })}
              >
                <option value="mantener">Mantener fecha</option>
                <option value="siguiente_habil">Siguiente hábil</option>
                <option value="anterior_habil">Anterior hábil</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Categorías de Ingresos y Egresos */}
      {tab === 'categorias' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '16px' }}>
          <div className="cal-surface" style={{ padding: '1.2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div>
                <h3 className="card-title" style={{ margin: 0, color: '#059669' }}>Categorías de Ingresos</h3>
                <p className="card-subtitle" style={{ margin: 0 }}>Entradas extraordinarias a caja</p>
              </div>
              <span className="badge badge-success mono">{categoriasIngreso.length}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
              {categoriasIngreso.map((cat) => (
                <div key={cat.id} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="text"
                    className="input-field"
                    value={cat.label}
                    onChange={(e) => actualizarCategoria(cat.id, e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn btn-danger btn-sm btn-icon-only"
                    onClick={() => eliminarCategoria(cat.id)}
                    title="Eliminar categoría"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                className="input-field"
                placeholder="Nueva categoría de ingreso..."
                value={nuevaIngreso}
                onChange={(e) => setNuevaIngreso(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    agregarCategoriaTipo('ingreso');
                  }
                }}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => agregarCategoriaTipo('ingreso')}>
                <Plus size={14} /> Agregar
              </button>
            </div>
          </div>

          <div className="cal-surface" style={{ padding: '1.2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div>
                <h3 className="card-title" style={{ margin: 0, color: '#dc2626' }}>Categorías de Egresos</h3>
                <p className="card-subtitle" style={{ margin: 0 }}>Salidas y gastos operativos</p>
              </div>
              <span className="badge badge-danger mono">{categoriasEgreso.length}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
              {categoriasEgreso.map((cat) => (
                <div key={cat.id} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="text"
                    className="input-field"
                    value={cat.label}
                    onChange={(e) => actualizarCategoria(cat.id, e.target.value)}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="btn btn-danger btn-sm btn-icon-only"
                    disabled={cat.id === 'apalancamiento'}
                    onClick={() => eliminarCategoria(cat.id)}
                    title={cat.id === 'apalancamiento' ? 'Categoría del sistema para apalancamiento' : 'Eliminar categoría'}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                className="input-field"
                placeholder="Nueva categoría de egreso..."
                value={nuevaEgreso}
                onChange={(e) => setNuevaEgreso(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    agregarCategoriaTipo('egreso');
                  }
                }}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => agregarCategoriaTipo('egreso')}>
                <Plus size={14} /> Agregar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Medios de cobro y pago */}
      {tab === 'medios' && (
        <div className="cal-surface" style={{ padding: '1.2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <h3 className="card-title" style={{ margin: 0 }}>Medios de cobro y pago</h3>
              <p className="card-subtitle" style={{ margin: 0 }}>Opciones disponibles en Cobros, Pagos y Caja</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setMedios([...medios, { id: `MED-${Date.now()}`, tipo: 'ambos', nombre: 'Nuevo medio', activo: true }])}
            >
              <Plus size={14} /> Agregar medio
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {medios.map((m, i) => (
              <div key={m.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                  className="select-field"
                  style={{ width: '130px' }}
                  value={m.tipo}
                  onChange={(e) => {
                    const copia = [...medios];
                    copia[i] = { ...copia[i], tipo: e.target.value };
                    setMedios(copia);
                  }}
                >
                  <option value="cobro">Cobro</option>
                  <option value="pago">Pago</option>
                  <option value="ambos">Ambos</option>
                </select>
                <input
                  type="text"
                  className="input-field"
                  value={m.nombre}
                  onChange={(e) => {
                    const copia = [...medios];
                    copia[i] = { ...copia[i], nombre: e.target.value };
                    setMedios(copia);
                  }}
                  style={{ flex: 1, minWidth: '180px' }}
                />
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={m.activo}
                    onChange={(e) => {
                      const copia = [...medios];
                      copia[i] = { ...copia[i], activo: e.target.checked };
                      setMedios(copia);
                    }}
                  />
                  Activo
                </label>
                <button
                  type="button"
                  className="btn btn-danger btn-sm btn-icon-only"
                  onClick={() => setMedios(medios.filter((_, idx) => idx !== i))}
                  title="Eliminar medio"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: Tipos de servicio */}
      {tab === 'servicios' && (
        <div className="cal-surface" style={{ padding: '1.2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <h3 className="card-title" style={{ margin: 0 }}>Catálogo de tipos de servicio</h3>
              <p className="card-subtitle" style={{ margin: 0 }}>Servicios disponibles para TTOOs e itinerarios de viaje</p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setTipos([...tipos, { id: `TS-${Date.now()}`, codigo: `custom-${Date.now()}`, nombre: 'Nuevo servicio', orden: tipos.length + 1, activo: true }])}
            >
              <Plus size={14} /> Agregar tipo
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {tipos.map((t, i) => (
              <div key={t.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="input-field"
                  value={t.nombre}
                  onChange={(e) => {
                    const copia = [...tipos];
                    copia[i] = { ...copia[i], nombre: e.target.value };
                    setTipos(copia);
                  }}
                  style={{ flex: 1, minWidth: '200px' }}
                />
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={t.activo}
                    onChange={(e) => {
                      const copia = [...tipos];
                      copia[i] = { ...copia[i], activo: e.target.checked };
                      setTipos(copia);
                    }}
                  />
                  Activo
                </label>
                <button
                  type="button"
                  className="btn btn-danger btn-sm btn-icon-only"
                  onClick={() => setTipos(tipos.filter((_, idx) => idx !== i))}
                  title="Eliminar tipo de servicio"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
