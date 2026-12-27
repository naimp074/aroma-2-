import type { ComprobanteFiscal } from './facturacion';
import { horaCorteJornada, inicioJornada } from './fechas';
import type { Pago, PedidoItem, Producto } from './types';

/*
 * Lo vendido con ARCA: las facturas autorizadas del período y los productos que llevaban.
 * El comprobante guarda el importe; los productos salen del cobro que se facturó.
 */

export type PeriodoArca = 'dia' | 'semana' | 'mes';
export type ComprobanteReporte = Pick<ComprobanteFiscal, 'id' | 'pago_id' | 'clase' | 'asociado_id' | 'ambiente' | 'estado' | 'total' | 'created_at'>;
export type ProductoArca = { id: string; nombre: string; cantidad: number; total: number };

const sumarDias = (dia: Date, n: number) => new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + n);

/** Primer y último día del período (la semana va de lunes a domingo). `dia` es una medianoche. */
export const diasDelPeriodo = (periodo: PeriodoArca, dia: Date) => {
  if (periodo === 'dia') return { primero: dia, ultimo: dia };
  if (periodo === 'semana') {
    const primero = sumarDias(dia, -((dia.getDay() + 6) % 7));
    return { primero, ultimo: sumarDias(primero, 6) };
  }
  return { primero: new Date(dia.getFullYear(), dia.getMonth(), 1), ultimo: new Date(dia.getFullYear(), dia.getMonth() + 1, 0) };
};

/** Desde y hasta (sin incluir), por jornada: lo facturado a la 1 de la mañana es del día que abrió. */
export const rangoDelPeriodo = (periodo: PeriodoArca, dia: Date) => {
  const { primero, ultimo } = diasDelPeriodo(periodo, dia);
  const abre = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), horaCorteJornada());
  return { desde: abre(primero).toISOString(), hasta: abre(sumarDias(ultimo, 1)).toISOString() };
};

export const moverPeriodo = (periodo: PeriodoArca, dia: Date, pasos: number) =>
  periodo === 'mes' ? new Date(dia.getFullYear(), dia.getMonth() + pasos, 1) : sumarDias(dia, pasos * (periodo === 'semana' ? 7 : 1));

export const hoyArca = () => inicioJornada(new Date());

export const nombreDelPeriodo = (periodo: PeriodoArca, dia: Date) => {
  const { primero, ultimo } = diasDelPeriodo(periodo, dia);
  if (periodo === 'dia') return dia.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (periodo === 'mes') return dia.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
  const corto = (d: Date) => d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
  return `${corto(primero)} al ${corto(ultimo)}`;
};

const aCentavos = (monto: number) => Math.round(Number(monto) * 100);
export const sinDetalleId = 'sin-detalle';

export const armarReporteArca = (comprobantes: ComprobanteReporte[], pagos: Pago[], catalogo: Producto[]) => {
  const autorizados = comprobantes.filter(c => c.estado === 'autorizado');
  // Con nota de crédito la venta se anuló: no cuenta ni la plata ni los productos.
  const anuladas = new Set(autorizados.filter(c => c.clase === 'nota_credito').map(c => c.asociado_id));
  const facturas = autorizados.filter(c => c.clase === 'factura');
  const reales = facturas.filter(c => c.ambiente === 'produccion');
  const vigentes = reales.filter(c => !anuladas.has(c.id));

  const pagoPorId = new Map(pagos.map(p => [p.id, p]));
  const productoPorId = new Map(catalogo.map(p => [p.id, p]));
  const suma = new Map<string, { nombre: string; cantidad: number; centavos: number }>();
  const agregar = (id: string, nombre: string, cantidad: number, centavos: number) => {
    const actual = suma.get(id) || { nombre, cantidad: 0, centavos: 0 };
    actual.cantidad += cantidad;
    actual.centavos += centavos;
    suma.set(id, actual);
  };

  let centavosTotal = 0;
  vigentes.forEach(factura => {
    const total = aCentavos(factura.total);
    centavosTotal += total;
    const items = (pagoPorId.get(factura.pago_id)?.pedido?.items || []).filter((i: PedidoItem) => i.estado !== 'cancelado');
    const consumido = items.reduce((s, i) => s + aCentavos(i.subtotal), 0);
    if (consumido <= 0) {
      agregar(sinDetalleId, 'Sin detalle de productos', 0, total);
      return;
    }
    // Descuentos, recargos y envío se reparten: la lista suma justo lo facturado.
    let asignado = 0;
    items.forEach((item, indice) => {
      const parte = indice === items.length - 1 ? total - asignado : Math.round((aCentavos(item.subtotal) / consumido) * total);
      asignado += parte;
      agregar(item.producto_id, productoPorId.get(item.producto_id)?.nombre || item.producto?.nombre || 'Producto', item.cantidad, parte);
    });
  });

  const productos: ProductoArca[] = [...suma.entries()]
    .map(([id, p]) => ({ id, nombre: p.nombre, cantidad: p.cantidad, total: p.centavos / 100 }))
    .sort((a, b) => Number(a.id === sinDetalleId) - Number(b.id === sinDetalleId) || b.cantidad - a.cantidad || b.total - a.total);

  return {
    total: centavosTotal / 100,
    facturas: vigentes.length,
    anuladas: reales.length - vigentes.length,
    dePrueba: facturas.length - reales.length,
    productos,
  };
};
