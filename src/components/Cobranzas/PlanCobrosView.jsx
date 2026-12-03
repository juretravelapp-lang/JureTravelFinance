// PlanCobrosView.jsx - Plan de cobros con cuotas variables por venta
import React, { useState, useMemo } from 'react';
import { Calendar, Plus, Trash2, Edit2, Save, X, Split, Clock } from 'lucide-react';
import {
  crearPlanVacio, crearCuota, cargarPlanes, guardarPlanes, planDeVenta,
  recalcularCuotas, aplicacionesDesdePagos, validarCobertura, reprogramarCuota, dividirCuota
} from '../../services/planCobroService';
import { formatearNumero } from '../../services/configGeneralService';

export default function PlanCobrosView({ cotizaciones, pagosClientes, onRegistrarCobro }) {
  const [planes, setPlanes] = useState(cargarPlanes());
  const [ventaSel, setVentaSel] = useState(cotizaciones && cotizaciones.length ? cotizaciones[0].id : '');
  const [nuevaCuota, setNuevaCuota] = useState({ importe: '', fecha: new Date().toISOString().split('T')[0] });
  const [reprog, setReprog] = useState(null); // {cuotaId, fecha, motivo}
  const [split, setSplit] = useState(null); // {cuotaId, partes:[{importe,fecha}]}

  const persistir = (nuevos) => { setPlanes(nuevos); guardarPlanes(nuevos); };

  const venta = (cotizaciones || []).find((q) => q.id === ventaSel);
  const plan = planDeVenta(planes, ventaSel);
  const totalVenta = Number(venta?.precioVentaTotalManual || venta?.totalVenta || 0);
  const moneda = venta?.moneda || 'USD';

  const cobrosAplicados = useMemo(() => aplicacionesDesdePagos(pagosClientes, ventaSel), [pagosClientes, ventaSel]);
  const cuotas = useMemo(
    () => (plan ? recalcularCuotas(plan.cuotas, cobrosAplicados) : []),
    [plan, cobrosAplicados]
  );

  const validacion = useMemo(() => validarCobertura(cuotas, totalVenta), [cuotas, totalVenta]);

  const crearPlan = () => {
    if (!ventaSel) return;
    if (plan) return;
    const nuevo = crearPlanVacio(ventaSel, totalVenta, moneda);
    persistir([...planes, nuevo]);
  };

  const agregarCuota = () => {
    if (!plan) return;
    const imp = Number(nuevaCuota.importe);
    if (!imp || imp <= 0) return;
    const cuota = crearCuota({ importe: imp, fecha: nuevaCuota.fecha, numero: (plan.cuotas.length + 1) });
    const planActualizado = { ...plan, cuotas: [...plan.cuotas, cuota] };
    persistir(planes.map((p) => (p.id === plan.id ? planActualizado : p)));
    setNuevaCuota({ importe: '', fecha: nuevaCuota.fecha });
  };

  const eliminarCuota = (cuotaId) => {
    if (!plan) return;
    const planActualizado = { ...plan, cuotas: plan.cuotas.filter((c) => c.id !== cuotaId) };
    persistir(planes.map((p) => (p.id === plan.id ? planActualizado : p)));
  };

  const guardarReprog = () => {
    if (!plan || !reprog) return;
    const cuotasNuevas = plan.cuotas.map((c) =>
      c.id === reprog.cuotaId ? reprogramarCuota(c, reprog.fecha, reprog.motivo) : c
    );
    const planActualizado = { ...plan, cuotas: cuotasNuevas };
    persistir(planes.map((p) => (p.id === plan.id ? planActualizado : p)));
    setReprog(null);
  };

  const guardarSplit = () => {
    if (!plan || !split) return;
    const cuota = plan.cuotas.find((c) => c.id === split.cuotaId);
    if (!cuota) return;
    const partes = split.partes.filter((p) => Number(p.importe) > 0);
    if (partes.length < 2) return;
    const { original, nuevas } = dividirCuota(cuota, partes);
    const cuotasNuevas = plan.cuotas.map((c) => (c.id === cuota.id ? original : c)).concat(nuevas);
    const planActualizado = { ...plan, cuotas: cuotasNuevas };
    persistir(planes.map((p) => (p.id === plan.id ? planActualizado : p)));
    setSplit(null);
  };

  const iniciarSplit = (cuota) => {
    setSplit({
      cuotaId: cuota.id,
      partes: [
        { importe: (cuota.importe / 2).toFixed(2), fecha: cuota.fechaPactada },
        { importe: (cuota.importe / 2).toFixed(2), fecha: cuota.fechaPactada }
      ]
    });
  };

  return (
    <div style={{ padding: '20px' }}>
      <h2 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
        <Calendar size={20} /> Plan de cobros al cliente
      </h2>

      <div style={{ display: 'flex', gap: '12px', marginBottom: '16px', flexWrap: 'wrap', alignItems: 'center' }}>
        <label>Venta:</label>
        <select value={ventaSel} onChange={(e) => setVentaSel(e.target.value)} style={{ minWidth: '260px' }}>
          {(cotizaciones || []).map((q) => (
            <option key={q.id} value={q.id}>{q.cliente} — {q.destino} ({q.id})</option>
          ))}
        </select>
        {!plan && ventaSel && (
          <button className="btn btn-primary" onClick={crearPlan}>Crear plan de cobros</button>
        )}
      </div>

      {venta && (
        <div className="card" style={{ padding: '12px', marginBottom: '16px' }}>
          <strong>Precio de venta:</strong> {formatearNumero(totalVenta)} {moneda} ·{' '}
          <span style={{ color: validacion.cubre ? 'var(--success)' : 'var(--danger)' }}>
            Suma cuotas: {formatearNumero(validacion.suma)} {moneda}
            {!validacion.cubre && ` (diferencia ${formatearNumero(validacion.diff)})`}
          </span>
        </div>
      )}

      {plan && (
        <>
          <div style={{ display: 'flex', gap: '8px', marginBottom: '12px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div>
              <label>Importe cuota</label>
              <input type="number" value={nuevaCuota.importe} onChange={(e) => setNuevaCuota({ ...nuevaCuota, importe: e.target.value })} style={{ width: '120px' }} />
            </div>
            <div>
              <label>Fecha</label>
              <input type="date" value={nuevaCuota.fecha} onChange={(e) => setNuevaCuota({ ...nuevaCuota, fecha: e.target.value })} />
            </div>
            <button className="btn btn-primary" onClick={agregarCuota}><Plus size={14} /> Agregar cuota</button>
          </div>

          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>#</th>
                <th>Importe</th>
                <th>Fecha pactada</th>
                <th>Original</th>
                <th>Estado</th>
                <th>Cobrado</th>
                <th>Saldo</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cuotas.length === 0 && (
                <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>Sin cuotas. Agregá la primera.</td></tr>
              )}
              {cuotas.map((c, i) => (
                <tr key={c.id}>
                  <td>{i + 1}</td>
                  <td>{formatearNumero(c.importe)}</td>
                  <td>{c.fechaPactada}</td>
                  <td style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>{c.fechaOriginal || c.fechaPactada}</td>
                  <td><span className={`badge ${c.estado === 'pagada' ? 'badge-success' : c.estado === 'vencida' ? 'badge-danger' : ''}`}>{c.estado}</span></td>
                  <td>{formatearNumero(c.importeCobrado)}</td>
                  <td style={{ fontWeight: 600, color: c.saldoPendiente > 0 ? 'var(--danger)' : 'inherit' }}>{formatearNumero(c.saldoPendiente)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn btn-sm" title="Reprogramar" onClick={() => setReprog({ cuotaId: c.id, fecha: c.fechaPactada, motivo: '' })}><Clock size={14} /></button>
                    <button className="btn btn-sm" title="Dividir" onClick={() => iniciarSplit(c)}><Split size={14} /></button>
                    <button className="btn btn-sm btn-danger" title="Eliminar" onClick={() => eliminarCuota(c.id)}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {/* Modal reprogramar */}
      {reprog && (
        <div className="modal-backdrop" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="modal" style={{ background: 'var(--bg-card)', padding: '20px', borderRadius: '8px', width: '400px', maxWidth: '95vw' }}>
            <h3 style={{ marginTop: 0 }}>Reprogramar cuota</h3>
            <label>Nueva fecha</label>
            <input type="date" value={reprog.fecha} onChange={(e) => setReprog({ ...reprog, fecha: e.target.value })} style={{ width: '100%', marginBottom: '8px' }} />
            <label>Motivo</label>
            <input type="text" value={reprog.motivo} onChange={(e) => setReprog({ ...reprog, motivo: e.target.value })} style={{ width: '100%', marginBottom: '12px' }} />
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button className="btn btn-secondary" onClick={() => setReprog(null)}><X size={14} /> Cancelar</button>
              <button className="btn btn-primary" onClick={guardarReprog}><Save size={14} /> Guardar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal dividir */}
      {split && (
        <div className="modal-backdrop" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div className="modal" style={{ background: 'var(--bg-card)', padding: '20px', borderRadius: '8px', width: '460px', maxWidth: '95vw' }}>
            <h3 style={{ marginTop: 0 }}>Dividir cuota</h3>
            {split.partes.map((p, i) => (
              <div key={i} style={{ display: 'flex', gap: '8px', marginBottom: '6px' }}>
                <input type="number" placeholder="Importe" value={p.importe} onChange={(e) => {
                  const copia = [...split.partes]; copia[i] = { ...copia[i], importe: e.target.value }; setSplit({ ...split, partes: copia });
                }} style={{ flex: 1 }} />
                <input type="date" value={p.fecha} onChange={(e) => {
                  const copia = [...split.partes]; copia[i] = { ...copia[i], fecha: e.target.value }; setSplit({ ...split, partes: copia });
                }} />
                <button className="btn btn-sm btn-danger" onClick={() => {
                  const copia = split.partes.filter((_, j) => j !== i); setSplit({ ...split, partes: copia });
                }}><Trash2 size={14} /></button>
              </div>
            ))}
            <button className="btn btn-sm" onClick={() => setSplit({ ...split, partes: [...split.partes, { importe: '', fecha: split.partes[0]?.fecha || new Date().toISOString().split('T')[0] }] })}>
              + Agregar parte
            </button>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '12px' }}>
              <button className="btn btn-secondary" onClick={() => setSplit(null)}><X size={14} /> Cancelar</button>
              <button className="btn btn-primary" onClick={guardarSplit}><Save size={14} /> Dividir</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}