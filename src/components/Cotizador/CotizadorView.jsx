// CotizadorView.jsx - Hub CRUD de Viajes + Carga/Edición de Viaje (Etapa 2).
import React, { useState } from 'react';
import CargaViajeView from './CargaViajeView';
import ViajesHub from './ViajesHub';

export default function CotizadorView({
  initialQuote,
  onSaveQuote,
  operadoresList = [],
  configMensual = [],
  clientes = [],
  cotizaciones = [],
  pagosTTOO = [],
  planesCobro = [],
  pagosClientes = [],
  cajas = [],
  onGuardarPlanes,
  onRegistrarCobroCliente,
  onIrAClientes,
  onAddOperador,
  onUpdateOperador,
  onSelectQuote,
  onIrAPlanCobros,
  onDeleteQuote,
  onAbrirFicha
}) {
  const tieneDatosIniciales = Boolean(
    initialQuote && (initialQuote.id || initialQuote.clienteId || initialQuote.cliente || initialQuote.destino)
  );
  const [modoFormulario, setModoFormulario] = useState(tieneDatosIniciales);

  if (!tieneDatosIniciales && !modoFormulario) {
    return (
      <ViajesHub
        clientes={clientes}
        cotizaciones={cotizaciones}
        planesCobro={planesCobro}
        pagosClientes={pagosClientes}
        onNuevoViaje={(prefill) => {
          if (prefill && (prefill.clienteId || prefill.cliente)) {
            onSelectQuote?.(prefill);
          }
          setModoFormulario(true);
        }}
        onEditarViaje={(v) => {
          onSelectQuote?.(v);
          setModoFormulario(true);
        }}
        onEliminarViaje={onDeleteQuote}
        onAbrirFicha={onAbrirFicha}
        onIrAClientes={onIrAClientes}
      />
    );
  }

  return (
    <CargaViajeView
      initialQuote={initialQuote}
      onSaveQuote={onSaveQuote}
      operadoresList={operadoresList}
      configMensual={configMensual}
      clientes={clientes}
      cotizaciones={cotizaciones}
      pagosTTOO={pagosTTOO}
      planesCobro={planesCobro}
      pagosClientes={pagosClientes}
      cajas={cajas}
      onGuardarPlanes={onGuardarPlanes}
      onRegistrarCobroCliente={onRegistrarCobroCliente}
      onIrAClientes={onIrAClientes}
      onAddOperador={onAddOperador}
      onUpdateOperador={onUpdateOperador}
      onSelectQuote={onSelectQuote}
      onIrAPlanCobros={onIrAPlanCobros}
      onVolverHub={() => {
        setModoFormulario(false);
        onSelectQuote?.(null);
      }}
    />
  );
}
