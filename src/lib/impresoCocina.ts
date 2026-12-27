import type { Pedido, PedidoItem } from './types';
import { itemsParaCocina } from './cobroComanda';
import { loadDemoPedidos, saveDemoPedidos } from './demoStore';

/*
 * En cocina el papel reemplaza a la tarjeta: cuando la comanda se imprime, en esta compu o en la de caja,
 * sus productos quedan con `impreso_at` y salen de la pantalla en todos los equipos.
 *
 * No se marcan como entregados: si caja anula el cobro después, tiene que salir igual el aviso de ANULADO.
 */

const cerrados: Pedido['estado'][] = ['abierto', 'cobrado', 'cuenta_corriente', 'cancelado'];
const vaEnCocina = (pedido: Pedido) => !cerrados.includes(pedido.estado);

/** Lo que se ve en la pantalla de cocina: lo que llegó y todavía no salió en papel. */
export const itemsEnPantalla = (pedido: Pedido): PedidoItem[] =>
  vaEnCocina(pedido) ? itemsParaCocina(pedido).filter(i => i.estado !== 'entregado' && !i.impreso_at) : [];

export const marcarImpreso = (pedidoId: string, itemIds: string[], at = new Date().toISOString()) => {
  const ids = new Set(itemIds);
  const pedidos = loadDemoPedidos();
  const falta = (i: PedidoItem) => ids.has(i.id) && !i.impreso_at && i.estado !== 'cancelado';
  if (!pedidos.some(p => p.id === pedidoId && vaEnCocina(p) && p.items?.some(falta))) return;
  saveDemoPedidos(pedidos.map(p => (p.id === pedidoId
    ? { ...p, updated_at: at, items: p.items?.map(i => (falta(i) ? { ...i, impreso_at: at, updated_at: at } : i)) }
    : p)));
};

/** Lo último que salió en papel, para volver a sacarlo si se trabó la impresora o se perdió. */
export const ultimosImpresos = (pedidos: Pedido[], ahora = Date.now(), cuantos = 20) =>
  pedidos
    .filter(vaEnCocina)
    .map(pedido => {
      const items = itemsParaCocina(pedido).filter(i => i.impreso_at);
      return { pedido, items, at: items.reduce((mayor, i) => (i.impreso_at! > mayor ? i.impreso_at! : mayor), '') };
    })
    .filter(r => r.at && ahora - Date.parse(r.at) < 24 * 60 * 60 * 1000)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, cuantos);
