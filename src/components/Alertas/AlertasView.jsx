// AlertasView.jsx - Alertas de cobros, pagos y vencimientos
import React, { useMemo } from 'react';
import { Bell, AlertTriangle, Clock, CheckCircle2 } from 'lucide-react';
import { generarAlertas } from '../../services/alertasService';
import { cargarConfigGeneral } from '../../services/configGeneralService';
import { formatearNumero } from '../../services/configGeneralService';

export default function AlertasView({ cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales, pagosClientes }) {
  const cfg = cargarConfigGeneral();
  const alertas = useMemo(
    () => generarAlertas({
      cotizaciones,
      configMensual,
      pagosTTOO,
      pagosTTOOManuales,
      pagosClientes,
      anticipacion: cfg.anticipacionAlertasDias || 3
    }),
    [cotizaciones, configMensual, pagosTTOO, pagosTTOOManuales, pagosClientes, cfg.anticipacionAlertasDias]
  );

  const icono = (tipo) => {
    if (tipo.includes('vencido')) return <AlertTriangle size={16} color="var(--danger)" />;
    if (tipo.includes('proximo')) return <Clock size={16} color="var(--warning)" />;
    return <Bell size={16} />;
  };

  return (
    <div style={{ padding: '20px' }}>
      <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Bell size={20} /> Alertas y notificaciones
      </h2>
      <p style={{ color: 'var(--text-muted)', marginTop: 0 }}>
        Anticipación configurada: {cfg.anticipacionAlertasDias} días. Total: {alertas.length}.
      </p>

      {alertas.length === 0 && (
        <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px' }}>
          <CheckCircle2 size={32} />
          <div>Sin alertas activas.</div>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {alertas.map((a) => (
          <div key={a.id} className="card" style={{ padding: '12px', display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
            {icono(a.tipo)}
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600 }}>{a.mensaje}</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {a.fecha} · {a.accionSugerida}
              </div>
            </div>
            <div style={{ fontWeight: 700 }}>
              {a.importe != null ? formatearNumero(a.importe) : ''} {a.moneda || ''}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}