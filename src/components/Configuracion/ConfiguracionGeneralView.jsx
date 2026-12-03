// ConfiguracionGeneralView.jsx - Configuración general de la agencia
import React, { useState } from 'react';
import { Settings, Save } from 'lucide-react';
import { cargarConfigGeneral, guardarConfigGeneral, CONFIG_GENERAL_DEFAULT } from '../../services/configGeneralService';
import { cargarTiposServicio, guardarTiposServicio, TIPOS_SERVICIO_DEFAULT } from '../../services/tiposServicioService';
import { cargarMedios, guardarMedios, MEDIOS_DEFAULT } from '../../services/mediosService';

export default function ConfiguracionGeneralView({ onRestaurarDemo }) {
  const [cfg, setCfg] = useState(cargarConfigGeneral());
  const [tipos, setTipos] = useState(cargarTiposServicio());
  const [medios, setMedios] = useState(cargarMedios());
  const [guardado, setGuardado] = useState(false);

  const guardar = () => {
    guardarConfigGeneral(cfg);
    guardarTiposServicio(tipos);
    guardarMedios(medios);
    setGuardado(true);
    setTimeout(() => setGuardado(false), 2000);
  };

  return (
    <div style={{ padding: '20px', maxWidth: '900px' }}>
      <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Settings size={20} /> Configuración general
      </h2>

      <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
        <h3>Datos de la agencia</h3>
        <label>Nombre de la agencia</label>
        <input type="text" value={cfg.nombreAgencia} onChange={(e) => setCfg({ ...cfg, nombreAgencia: e.target.value })} style={{ width: '100%', marginBottom: '8px' }} />
        <label>Moneda predeterminada</label>
        <select value={cfg.monedaDefault} onChange={(e) => setCfg({ ...cfg, monedaDefault: e.target.value })} style={{ width: '100%', marginBottom: '8px' }}>
          <option value="USD">USD</option>
          <option value="ARS">ARS</option>
        </select>
        <label>Zona horaria</label>
        <input type="text" value={cfg.zonaHoraria} onChange={(e) => setCfg({ ...cfg, zonaHoraria: e.target.value })} style={{ width: '100%', marginBottom: '8px' }} />
        <label>Formato de fecha</label>
        <select value={cfg.formatoFecha} onChange={(e) => setCfg({ ...cfg, formatoFecha: e.target.value })} style={{ width: '100%', marginBottom: '8px' }}>
          <option value="DD/MM/YYYY">DD/MM/YYYY</option>
          <option value="MM/DD/YYYY">MM/DD/YYYY</option>
          <option value="YYYY-MM-DD">YYYY-MM-DD</option>
        </select>
        <label>Anticipación de alertas (días)</label>
        <input type="number" value={cfg.anticipacionAlertasDias} onChange={(e) => setCfg({ ...cfg, anticipacionAlertasDias: Number(e.target.value) })} style={{ width: '100%', marginBottom: '8px' }} />
        <label>Porcentaje de anticipo sugerido</label>
        <input type="number" value={cfg.porcentajeAnticipoSugerido} onChange={(e) => setCfg({ ...cfg, porcentajeAnticipoSugerido: Number(e.target.value) })} style={{ width: '100%', marginBottom: '8px' }} />
        <label>Regla días hábiles</label>
        <select value={cfg.reglaDiasHabiles} onChange={(e) => setCfg({ ...cfg, reglaDiasHabiles: e.target.value })} style={{ width: '100%', marginBottom: '8px' }}>
          <option value="mantener">Mantener fecha</option>
          <option value="siguiente_habil">Siguiente hábil</option>
          <option value="anterior_habil">Anterior hábil</option>
        </select>
      </div>

      <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
        <h3>Tipos de servicio</h3>
        {tipos.map((t, i) => (
          <div key={t.id} style={{ display: 'flex', gap: '8px', marginBottom: '6px' }}>
            <input type="text" value={t.nombre} onChange={(e) => {
              const copia = [...tipos]; copia[i] = { ...copia[i], nombre: e.target.value }; setTipos(copia);
            }} style={{ flex: 1 }} />
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <input type="checkbox" checked={t.activo} onChange={(e) => {
                const copia = [...tipos]; copia[i] = { ...copia[i], activo: e.target.checked }; setTipos(copia);
              }} /> Activo
            </label>
          </div>
        ))}
        <button className="btn btn-sm" onClick={() => setTipos([...tipos, { id: `TS-${Date.now()}`, codigo: `custom-${Date.now()}`, nombre: 'Nuevo servicio', orden: tipos.length + 1, activo: true }])}>
          + Agregar tipo
        </button>
      </div>

      <div className="card" style={{ padding: '16px', marginBottom: '16px' }}>
        <h3>Medios de cobro y pago</h3>
        {medios.map((m, i) => (
          <div key={m.id} style={{ display: 'flex', gap: '8px', marginBottom: '6px' }}>
            <select value={m.tipo} onChange={(e) => {
              const copia = [...medios]; copia[i] = { ...copia[i], tipo: e.target.value }; setMedios(copia);
            }}>
              <option value="cobro">Cobro</option>
              <option value="pago">Pago</option>
              <option value="ambos">Ambos</option>
            </select>
            <input type="text" value={m.nombre} onChange={(e) => {
              const copia = [...medios]; copia[i] = { ...copia[i], nombre: e.target.value }; setMedios(copia);
            }} style={{ flex: 1 }} />
            <label style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <input type="checkbox" checked={m.activo} onChange={(e) => {
                const copia = [...medios]; copia[i] = { ...copia[i], activo: e.target.checked }; setMedios(copia);
              }} /> Activo
            </label>
          </div>
        ))}
        <button className="btn btn-sm" onClick={() => setMedios([...medios, { id: `MED-${Date.now()}`, tipo: 'cobro', nombre: 'Nuevo medio', activo: true }])}>
          + Agregar medio
        </button>
      </div>

      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '20px' }}>
        <button className="btn btn-primary" onClick={guardar}><Save size={14} /> Guardar configuración</button>
        {guardado && <span style={{ color: 'var(--success)' }}>Guardado.</span>}
      </div>

      {onRestaurarDemo && (
        <div className="card" style={{ padding: '16px', borderColor: 'rgba(13, 148, 136, 0.3)', background: 'rgba(13, 148, 136, 0.04)' }}>
          <h3 style={{ marginTop: 0 }}>Datos de demostración y casos de uso</h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '12px' }}>
            Carga 8 operaciones completas de ejemplo: solo vuelo, solo hotel, vuelo + servicios, paquete completo, multidestino, sin cuotas, 6 cuotas pendientes, 6 cuotas con 3 ya pagadas, cuotas atrasadas, pagos coincidentes en el mismo día y viaje 100% saldado.
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              if (window.confirm('¿Reemplazar los datos actuales con los 8 casos de uso de demostración?')) {
                onRestaurarDemo();
              }
            }}
          >
            Cargar casos de uso demo
          </button>
        </div>
      )}
    </div>
  );
}