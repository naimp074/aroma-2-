import type { OpcionElegida, Pedido, PedidoItem, Producto, Profile } from './types';
import { cambiarPrecioItem, cobroEnCurso, type Actor } from './cobroComanda';
import { loadDemoPedidos, saveDemoPedidos } from './demoStore';
import { loadPagos } from './pagosStore';
import { nuevoId } from './ids';
import { devolverNumeroVenta, tomarNumeroVenta } from './numeroVenta';
import { precioConOpciones, salenIgual } from './opcionesProducto';
import { tienePagosParciales } from './pagosParciales';

/**
 * Venta directa: la cajera carga los productos y cobra en la misma pantalla (Cobros), sin comanda ni mesa.
 * Se guarda como un pedido abierto y ya entregado: se cobra, descuenta stock y factura igual que siempre,
 * y si se recarga la página la venta sigue ahí. Al cobrarla sale su pedido para cocina (ver pedidoCocina.ts).
 */

const redondear = (valor: number) => Math.round(valor * 100) / 100;
const cerrados = ['cobrado', 'cuenta_corriente', 'cancelado'];

export const esVentaDirecta = (pedido?: Pick<Pedido, 'venta_directa'> | null) => Boolean(pedido?.venta_directa);

const conItems = (pedido: Pedido, items: PedidoItem[], at: string): Pedido => {
  const subtotal = redondear(items.filter(i => i.estado !== 'cancelado').reduce((suma, i) => suma + i.subtotal, 0));
  return { ...pedido, items, subtotal, descuento: 0, recargo: 0, total: subtotal, updated_at: at };
};

export const sumarProducto = (
  pedido: Pedido, producto: Producto, opciones: OpcionElegida[] = [], observaciones = '', at = new Date().toISOString(),
): Pedido => {
  const items = pedido.items || [];
  const precio = precioConOpciones(producto.precio_venta, opciones);
  // Si el precio de la carta cambió con la venta abierta, va en otra línea: no se mezclan dos precios.
  const igual = items.find(i => i.estado !== 'cancelado' && i.precio_unitario === precio && salenIgual(i, producto.id, opciones, observaciones));
  if (igual) return conCantidad(pedido, igual.id, igual.cantidad + 1, at);
  return conItems(pedido, [...items, {
    id: nuevoId('item'),
    pedido_id: pedido.id,
    producto_id: producto.id,
    cantidad: 1,
    precio_unitario: precio,
    subtotal: precio,
    observaciones: observaciones.trim(),
    opciones: opciones.length ? opciones : undefined,
    estado: 'entregado',
    entregado_at: at,
    created_at: at,
    updated_at: at,
    producto,
  }], at);
};

/** Con cantidad cero o menos, el producto sale de la venta. */
export const conCantidad = (pedido: Pedido, itemId: string, cantidad: number, at = new Date().toISOString()): Pedido =>
  conItems(pedido, (pedido.items || [])
    .map(i => (i.id === itemId ? { ...i, cantidad, subtotal: redondear(i.precio_unitario * cantidad), updated_at: at } : i))
    .filter(i => i.cantidad > 0), at);

/** "Sin cebolla", "bien cocido": sale en la pantalla y en el papel de cocina. */
export const conAclaracion = (pedido: Pedido, itemId: string, texto: string, at = new Date().toISOString()): Pedido =>
  conItems(pedido, (pedido.items || []).map(i => (i.id === itemId ? { ...i, observaciones: texto.trim(), updated_at: at } : i)), at);

/** "4.500", "4500", "4500,50" o "0.5". Null si está vacío o no es un precio. */
export const leerPrecio = (valor: string): number | null => {
  const limpio = valor.replace(/[\s$]/g, '');
  if (!/^\d[\d.]*(,\d*)?$/.test(limpio)) return null;
  // El punto separa miles, salvo que no queden justo tres cifras después.
  const miles = limpio.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(limpio);
  const n = Number(miles ? limpio.replace(/\./g, '').replace(',', '.') : limpio);
  return Number.isFinite(n) ? n : null;
};

/**
 * El precio de un producto en esta venta. La carta no se toca: la próxima vez sale con su precio de siempre.
 * Queda anotado en la venta quién lo cambió y de cuánto a cuánto.
 */
export const conPrecio = (pedido: Pedido, itemId: string, precio: number, actor: Actor, at = new Date().toISOString()): Pedido => {
  const cambiado = cambiarPrecioItem(pedido, itemId, precio, 'Cambio en caja', actor, at);
  return conItems(cambiado, (cambiado.items || []).map(i => {
    if (i.id !== itemId) return i;
    const item = { ...i, subtotal: redondear(i.precio_unitario * i.cantidad) };
    // Volvió al de la carta: ya no hay nada que mostrar tachado.
    if (item.precio_original === item.precio_unitario) delete item.precio_original;
    return item;
  }), at);
};

export const ventaVacia = (empleado?: Profile | null, at = new Date().toISOString()): Pedido => ({
  id: nuevoId('ped'),
  mesa_id: '',
  canal: 'mostrador',
  venta_directa: true,
  empleado_id: empleado?.id,
  empleado: empleado || undefined,
  cantidad_personas: 1,
  estado: 'entregado',
  subtotal: 0,
  descuento: 0,
  recargo: 0,
  total: 0,
  observaciones: '',
  cobro: 'caja',
  hora_apertura: at,
  created_at: at,
  updated_at: at,
  items: [],
});

/** Por qué no se le pueden cambiar los productos (vacío: se puede). */
export const bloqueoVenta = (pedido?: Pedido): string => {
  if (!pedido || cerrados.includes(pedido.estado)) return 'Esa venta ya está cerrada.';
  if (!esVentaDirecta(pedido)) return 'Ese pedido no se arma desde la caja.';
  if (tienePagosParciales(pedido)) return 'Ya cobraste una parte de esta venta: no se le pueden cambiar los productos.';
  if (cobroEnCurso(pedido)) return 'Esta venta tiene un cobro en curso.';
  return '';
};

/**
 * Cambia la venta guardada (siempre sobre lo último, así dos toques seguidos no se pisan).
 * Si se queda sin productos se borra y devuelve null.
 */
export const editarVenta = (ventaId: string, cambio: (pedido: Pedido) => Pedido): Pedido | null => {
  const pedidos = loadDemoPedidos();
  const actual = pedidos.find(p => p.id === ventaId);
  const bloqueo = bloqueoVenta(actual);
  if (!actual || bloqueo) throw new Error(bloqueo);
  const final = cambio(actual);
  if (!final.items?.length) {
    saveDemoPedidos(pedidos.filter(p => p.id !== ventaId));
    devolverNumeroVenta(actual.numero_venta);
    return null;
  }
  saveDemoPedidos(pedidos.map(p => (p.id === ventaId ? final : p)));
  return final;
};

/** Agrega a la venta en curso o, si no hay, empieza una. */
export const agregarAVenta = (
  ventaId: string | undefined, producto: Producto, empleado?: Profile | null, opciones?: OpcionElegida[], observaciones?: string,
): Pedido => {
  if (ventaId) return editarVenta(ventaId, pedido => sumarProducto(pedido, producto, opciones, observaciones))!;
  const pedidos = loadDemoPedidos();
  const nueva = { ...sumarProducto(ventaVacia(empleado), producto, opciones, observaciones), numero_venta: tomarNumeroVenta(pedidos, loadPagos()) };
  saveDemoPedidos([...pedidos, nueva]);
  return nueva;
};

export const vaciarVenta = (ventaId: string) => editarVenta(ventaId, pedido => ({ ...pedido, items: [] }));
