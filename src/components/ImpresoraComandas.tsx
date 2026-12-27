import { useEffect } from 'react';
import { usePedidos } from '../lib/demoStore';
import { marcarImpreso } from '../lib/impresoCocina';
import { loadProductos } from '../lib/productosStore';
import {
  cargarImpresas,
  comandasPendientes,
  guardarImpresas,
  htmlComanda,
  imprimirHtml,
  registrarImpresa,
  useImpresionAuto,
} from '../lib/comandaCocina';

/**
 * Corre en cualquier pantalla: si en esta compu está activada la impresión automática,
 * cada comanda que llega a cocina sale sola por la impresora.
 */
export default function ImpresoraComandas() {
  const activa = useImpresionAuto();
  const pedidos = usePedidos();

  useEffect(() => {
    // Se relee justo antes: si hay dos pestañas abiertas, la segunda ya ve lo que imprimió la primera.
    let registro = cargarImpresas();
    const pendientes = comandasPendientes(pedidos, registro)
      // Lo que esta compu sacó en papel y después se anuló se avisa siempre: ya no está en la pantalla de cocina.
      .filter(c => activa || c.tipo === 'anulacion');
    if (!pendientes.length) return;
    pendientes.forEach(comanda => { registro = registrarImpresa(registro, comanda); });
    guardarImpresas(registro);
    const catalogo = loadProductos();
    pendientes.forEach(comanda => {
      void imprimirHtml(htmlComanda(comanda, catalogo)).then(() => {
        if (comanda.tipo !== 'anulacion') marcarImpreso(comanda.pedido.id, comanda.items.map(i => i.id));
      });
    });
  }, [activa, pedidos]);

  return null;
}
