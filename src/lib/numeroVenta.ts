import type { Pago, Pedido } from './types';

/**
 * Número corrido de las ventas directas (1, 2, 3…), el que sale en los tickets y en la pantalla de cocina.
 * Sigue desde el más alto que conoce este equipo; el último también queda anotado acá, por si el historial se achica.
 */
const claveUltimo = 'restaurant-numero-venta';

const leerUltimo = () => {
  try { return Number(window.localStorage.getItem(claveUltimo)) || 0; } catch { return 0; }
};
const guardarUltimo = (numero: number) => {
  try { window.localStorage.setItem(claveUltimo, String(numero)); } catch { /* sigue por el historial */ }
};

export const tomarNumeroVenta = (pedidos: Pedido[], pagos: Pago[]) => {
  let mayor = leerUltimo();
  pedidos.forEach(p => { mayor = Math.max(mayor, p.numero_venta || 0); });
  pagos.forEach(p => { mayor = Math.max(mayor, p.pedido?.numero_venta || 0); });
  guardarUltimo(mayor + 1);
  return mayor + 1;
};

/** Una venta que se vació sin cobrar devuelve su número si era el último: así no quedan huecos. */
export const devolverNumeroVenta = (numero?: number) => {
  if (numero && numero === leerUltimo()) guardarUltimo(numero - 1);
};
