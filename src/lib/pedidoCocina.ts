import type { EventoComanda, Pedido, PedidoItem } from './types';
import { nuevoId } from './ids';

/**
 * Venta directa → cocina. Cuando la cajera cobra (o pasa a cuenta, o cobra la primera parte de una cuenta
 * dividida) nace un pedido aparte, solo para cocina: sin precios y unido a la venta por `venta_id`.
 *
 * Va aparte porque una venta cobrada ya no se modifica (el servidor no se lo permite a la cuenta de cocina),
 * y cocina necesita ir marcando lo que prepara. Si se anula el cobro, lo que no se entregó se anula en cocina.
 */
const cerrados = ['cobrado', 'cuenta_corriente'];

/** Ya se cobró todo o una parte: hay que prepararla. */
const vaACocina = (venta?: Pedido) =>
  Boolean(venta && (cerrados.includes(venta.estado) || (venta.estado !== 'cancelado' && venta.pagos_parciales?.length)));

export const esPedidoDeCocina = (pedido?: Pick<Pedido, 'solo_cocina'> | null) => Boolean(pedido?.solo_cocina);

const evento = (venta: Pedido, tipo: EventoComanda['tipo'], detalle: string, at: string): EventoComanda => ({
  id: nuevoId('ev'), at, tipo, detalle, usuario_id: venta.empleado_id, usuario_nombre: venta.empleado?.nombre || 'Caja', total: 0,
});

/** Arma el pedido para cocina con lo que todavía no se entregó, o null si no queda nada por preparar. */
export const armarPedidoDeCocina = (venta: Pedido, anteriores: Pedido[], at = new Date().toISOString()): Pedido | null => {
  // Si se anuló el cobro y se cobró de nuevo, lo que cocina ya había entregado no se prepara otra vez.
  const entregado = new Map<string, number>();
  anteriores.filter(p => p.venta_id === venta.id).flatMap(p => p.items || [])
    .filter(i => i.estado === 'entregado' && i.venta_item_id)
    .forEach(i => entregado.set(i.venta_item_id!, (entregado.get(i.venta_item_id!) || 0) + i.cantidad));

  const id = nuevoId('coc');
  const items = (venta.items || []).flatMap((item): PedidoItem[] => {
    const cantidad = item.cantidad - (entregado.get(item.id) || 0);
    if (item.estado === 'cancelado' || cantidad <= 0) return [];
    return [{
      id: nuevoId('item'), pedido_id: id, venta_item_id: item.id, producto_id: item.producto_id, producto: item.producto,
      cantidad, precio_unitario: 0, subtotal: 0, observaciones: item.observaciones, opciones: item.opciones,
      estado: 'pendiente', created_at: at, updated_at: at,
    }];
  });
  if (!items.length) return null;
  const detalle = items.map(i => `${i.cantidad}x ${i.producto?.nombre || 'Producto'}`).join(', ');
  return {
    id, venta_id: venta.id, numero_venta: venta.numero_venta, solo_cocina: true, mesa_id: '', canal: 'mostrador', cliente_nombre: venta.cliente_nombre,
    empleado_id: venta.empleado_id, empleado: venta.empleado, cantidad_personas: 0, estado: 'en_preparacion',
    subtotal: 0, descuento: 0, recargo: 0, total: 0, observaciones: venta.observaciones || '',
    hora_apertura: at, created_at: at, updated_at: at, items,
    historial: [evento(venta, 'enviado_cocina', detalle, at)],
  };
};

const anularEnCocina = (pedido: Pedido, venta: Pedido, at: string): Pedido => ({
  ...pedido,
  estado: 'cancelado',
  updated_at: at,
  items: (pedido.items || []).map(i => (i.estado === 'entregado' || i.estado === 'cancelado' ? i
    : { ...i, estado: 'cancelado', motivo_anulacion: 'Caja anuló el cobro', updated_at: at })),
  historial: [...(pedido.historial || []), evento(venta, 'item_anulado', 'Caja anuló el cobro', at)],
});

/**
 * Se llama en cada guardado de pedidos (demoStore): compara cómo estaba cada venta directa y cómo queda.
 * Así da igual desde qué pantalla se cobre o se anule. Solo actúa cuando la venta cambia de un estado al otro.
 */
export const conPedidosDeCocina = (antes: Pedido[], despues: Pedido[], at = new Date().toISOString()): Pedido[] => {
  if (!despues.some(p => p.venta_directa)) return despues;
  const previas = new Map(antes.filter(p => p.venta_directa).map(p => [p.id, p]));
  let resultado = despues;
  despues.forEach(venta => {
    const previa = previas.get(venta.id);
    if (!venta.venta_directa || !previa) return;
    const antesIba = vaACocina(previa);
    const ahoraVa = vaACocina(venta);
    if (antesIba === ahoraVa) return;
    if (ahoraVa) {
      const nuevo = armarPedidoDeCocina(venta, resultado, at);
      if (nuevo) resultado = [...resultado, nuevo];
    } else {
      resultado = resultado.map(p => (p.venta_id === venta.id && p.estado !== 'cancelado' && p.estado !== 'entregado' ? anularEnCocina(p, venta, at) : p));
    }
  });
  return resultado;
};
