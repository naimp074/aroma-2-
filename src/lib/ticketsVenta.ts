import { useEffect, useState } from 'react';
import type { Pago, Pedido, PedidoItem } from './types';
import { cargarImpresas, guardarImpresas, imprimirHtml, registrarImpresa } from './comandaCocina';
import { marcarImpreso } from './impresoCocina';
import { nombreDelLocal } from './nombreLocal';
import { escaparHtml, textoOpciones } from './opcionesProducto';
import { numeroComanda } from './pedidosCanal';

/**
 * Los tickets que salen solos al cobrar una venta directa: uno para COCINA y otro para MOSTRADOR (sin precios) y el
 * CONTROL DE MESA (con precios y pagos). Usan la impresora predeterminada de la compu, sea cual sea.
 */
export interface AjustesTickets {
  activa: boolean;
  /** Ancho del rollo, en mm. */
  ancho: 80 | 58;
  /** separados: tres impresiones seguidas (corta al final de cada una). juntos: una sola, en tres páginas. */
  modo: 'separados' | 'juntos';
}

/** Es de cada compu: no viaja a Supabase. */
const clave = 'restaurant-tickets-venta';
const evento = 'restaurant-tickets-venta-updated';
const porDefecto: AjustesTickets = { activa: false, ancho: 80, modo: 'separados' };

export const cargarAjustesTickets = (): AjustesTickets => {
  try {
    const guardado = JSON.parse(window.localStorage.getItem(clave) || '{}') as Partial<AjustesTickets>;
    return {
      activa: guardado.activa === true,
      ancho: guardado.ancho === 58 ? 58 : 80,
      modo: guardado.modo === 'juntos' ? 'juntos' : 'separados',
    };
  } catch {
    return porDefecto;
  }
};

export const guardarAjustesTickets = (ajustes: AjustesTickets) => {
  try { window.localStorage.setItem(clave, JSON.stringify(ajustes)); } catch { /* nada */ }
  window.dispatchEvent(new CustomEvent(evento));
};

export const useAjustesTickets = () => {
  const [ajustes, setAjustes] = useState(cargarAjustesTickets);
  useEffect(() => {
    const actualizar = () => setAjustes(cargarAjustesTickets());
    const porStorage = (e: StorageEvent) => { if (e.key === clave) actualizar(); };
    window.addEventListener(evento, actualizar);
    window.addEventListener('storage', porStorage);
    return () => {
      window.removeEventListener(evento, actualizar);
      window.removeEventListener('storage', porStorage);
    };
  }, []);
  return ajustes;
};

export type LineaPago = { nombre: string; monto: number };

export const dinero = (n: number) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const dos = (n: number) => String(n).padStart(2, '0');
const fechaHora = (iso: string) => {
  const f = new Date(iso);
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${dos(f.getFullYear() % 100)} ${dos(f.getHours())}:${dos(f.getMinutes())}:${dos(f.getSeconds())}`;
};
const numeroDe = (venta: Pedido) => String(venta.numero_venta ?? numeroComanda(venta.id));
const vigentes = (items?: PedidoItem[]) => (items || []).filter(i => i.estado !== 'cancelado');
/** Una parte de un producto compartido: 0,5 y no 0.5. */
const cantidad = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 2 });

export const pagosDelCobro = (pago: Pago): LineaPago[] => {
  if (pago.metodo_pago === 'mercado_pago') return [{ nombre: 'Mercado Pago', monto: pago.total_cobrado }];
  const lineas = [
    { nombre: 'Efectivo', monto: pago.monto_efectivo },
    { nombre: 'Transferencia', monto: pago.monto_transferencia },
    { nombre: 'Tarjeta', monto: pago.monto_tarjeta || 0 },
    { nombre: 'Débito', monto: pago.monto_debito },
    { nombre: 'Crédito', monto: pago.monto_credito },
  ].filter(l => l.monto > 0);
  return lineas.length ? lineas : [{ nombre: 'Efectivo', monto: pago.total_cobrado }];
};

const destinos = ['COCINA', 'MOSTRADOR'] as const;
export const cabecera = (local: string) => `<div class="local">${escaparHtml(local)}</div>`;

/** El papel sin precios. El de cocina y el de mostrador son iguales salvo el título. */
export const ticketPedido = (destino: 'COCINA' | 'MOSTRADOR', venta: Pedido, items: PedidoItem[], fecha: string, local: string) => `${cabecera(local)}
  <div class="ancha">${destino}</div>
  <div>Venta: # ${escaparHtml(numeroDe(venta))}</div>
  <div>${fechaHora(fecha)}</div>
  ${venta.cliente_nombre ? `<div>Cliente: ${escaparHtml(venta.cliente_nombre)}</div>` : ''}
  <div class="productos">${vigentes(items).map(i => {
    const detalle = [textoOpciones(i.opciones), i.observaciones].filter(Boolean).join(' · ');
    return `<div class="prod"><span>${cantidad(i.cantidad)}</span><span>${escaparHtml(i.producto?.nombre || 'Producto')}${detalle ? `<b>* ${escaparHtml(detalle)}</b>` : ''}</span></div>`;
  }).join('')}</div>`;

export const ticketControl = (venta: Pedido, datos: { fecha: string; descuento: number; recargo: number; total: number; pagos: LineaPago[] }, local: string) => {
  const items = vigentes(venta.items);
  const fila = (nombre: string, monto: number, clase = '') => `<div class="fila ${clase}"><span></span><span>${escaparHtml(nombre)}</span><span>${dinero(monto)}</span></div>`;
  return `${cabecera(local)}
  <div>CONTROL DE MESA</div><br>
  <div>Pedido: #${escaparHtml(numeroDe(venta))}</div>
  <div>Fecha: ${fechaHora(datos.fecha)}</div>
  <div class="detalle">
  ${items.map(i => `<div class="fila"><span>${cantidad(i.cantidad)}</span><span>${escaparHtml([i.producto?.nombre || 'Producto', textoOpciones(i.opciones)].filter(Boolean).join(' · '))}</span><span>${dinero(i.subtotal)}</span></div>`).join('')}
  ${fila('Subtotal', items.reduce((s, i) => s + i.subtotal, 0))}
  ${datos.descuento > 0 ? fila('Descuento', -datos.descuento) : ''}
  ${datos.recargo > 0 ? fila('Recargo', datos.recargo) : ''}
  </div>
  ${fila('Total', datos.total, 'total')}
  <div class="corte"><i></i>Pagos<i></i></div>
  ${datos.pagos.map(p => `<div class="fila pago"><span>${escaparHtml(p.nombre)}</span><span>${dinero(p.monto)}</span></div>`).join('')}
  <div class="corte"><i></i></div>
  <div class="pie">DOCUMENTO NO VALIDO COMO FACTURA</div>`;
};

/** Arma la página. Con varios tickets, cada uno va en su propia página. */
export const htmlTickets = (tickets: string[], ancho: AjustesTickets['ancho']) => {
  const chico = ancho === 58;
  return `<!doctype html><html><head><meta charset="utf-8"><title>Tickets</title><style>
  * { box-sizing: border-box; }
  @page { margin: 0; }
  body { margin: 0; color: #000; font: ${chico ? 11 : 13}px/1.25 Consolas, "Liberation Mono", "Courier New", monospace; }
  .t { width: ${chico ? 48 : 72}mm; padding: 3mm 2mm 8mm; overflow-wrap: anywhere; }
  .t + .t { break-before: page; }
  .local { text-align: center; font-size: ${chico ? 15 : 18}px; font-weight: 700; border: 2px solid #000; padding: 2px 4px; margin-bottom: 10px; }
  .ancha { display: inline-block; transform: scaleX(1.6); transform-origin: left; font-size: ${chico ? 12 : 15}px; margin-bottom: 8px; }
  .productos { margin-top: 16px; padding-left: 5px; }
  .prod { display: flex; gap: 1ch; }
  .prod b { display: block; }
  .detalle { margin-top: 10px; }
  .fila { display: flex; }
  .fila > :first-child { flex: 0 0 ${chico ? 3 : 4}ch; }
  .fila > :nth-child(2) { flex: 1; }
  .fila > :last-child { flex: none; padding-left: 1ch; white-space: nowrap; }
  .pago > :first-child { flex: 1; }
  .total { font-size: ${chico ? 13 : 16}px; margin: 16px 0; }
  .total span { display: inline-block; transform: scaleY(1.6); }
  .corte { display: flex; align-items: center; gap: 1ch; margin: 5px 0; }
  .corte i { flex: 1; border-top: 1px dashed #000; }
  .pie { text-align: center; margin-top: 12px; }
  .medio { text-align: center; font-size: ${chico ? 14 : 17}px; font-weight: 700; margin-bottom: 8px; }
  .seccion { margin: 9px 0 5px; }
  .fuerte { font-weight: 700; }
  .grande { font-size: ${chico ? 13 : 16}px; margin-top: 5px; }
  .aviso { text-align: center; font-size: ${chico ? 14 : 18}px; font-weight: 700; border: 2px solid #000; margin-top: 9px; padding: 3px; }
  .firmas { display: flex; gap: 4mm; margin-top: 14mm; font-size: ${chico ? 9 : 11}px; text-align: center; }
  .firmas span { flex: 1; border-top: 1px solid #000; padding-top: 3px; }
  </style></head><body>${tickets.map(t => `<div class="t">${t}</div>`).join('')}</body></html>`;
};

const mandar = (tickets: string[], { ancho, modo }: AjustesTickets) => {
  const grupos = modo === 'juntos' ? [tickets] : tickets.map(t => [t]);
  return Promise.all(grupos.map(grupo => imprimirHtml(htmlTickets(grupo, ancho))));
};

/**
 * Manda los tickets de una venta recién cobrada y devuelve cuántos fueron. Los de cocina salen una sola vez por
 * pedido (en una cuenta dividida, con el primer pago; después sale solo el control de cada uno).
 */
export const imprimirTicketsVenta = (
  venta: Pedido,
  datos: { fecha: string; descuento: number; recargo: number; total: number; pagos: LineaPago[] },
  pedidos: Pedido[],
  { reimprimir = false, ajustes = cargarAjustesTickets(), local = nombreDelLocal() } = {},
) => {
  const cocina = pedidos.filter(p => p.venta_id === venta.id && p.solo_cocina && p.estado !== 'cancelado').slice(-1)[0] as Pedido | undefined;
  const registro = cargarImpresas();
  const items = vigentes(cocina?.items);
  const tickets: string[] = [];
  let saleCocina = false;
  if (cocina && items.length && (reimprimir || items.some(i => !registro[i.id]))) {
    const pedido = { ...cocina, id: venta.id, numero_venta: venta.numero_venta };
    tickets.push(...destinos.map(destino => ticketPedido(destino, pedido, items, cocina.created_at, local)));
    saleCocina = true;
    // Queda anotado: si esta compu también imprime comandas no la repite, y si se anula sale el aviso.
    guardarImpresas(registrarImpresa(registro, { pedido: cocina, items, tipo: 'nueva' }));
  }
  tickets.push(ticketControl(venta, datos, local));
  void mandar(tickets, ajustes).then(() => {
    if (cocina && saleCocina) marcarImpreso(cocina.id, items.map(i => i.id));
  });
  return tickets.length;
};

/** Para probar la impresora sin vender nada. */
export const imprimirPrueba = (ajustes = cargarAjustesTickets(), local = nombreDelLocal(), at = new Date().toISOString()) => {
  const item = { id: 'x', pedido_id: 'x', producto_id: 'x', cantidad: 1, precio_unitario: 4000, subtotal: 4000, observaciones: '', estado: 'pendiente', created_at: at, updated_at: at, producto: { nombre: 'PRUEBA' } } as PedidoItem;
  const venta = { id: 'PRUEBA', items: [item] } as Pedido;
  void mandar([...destinos.map(destino => ticketPedido(destino, venta, [item], at, local)), ticketControl(venta, { fecha: at, descuento: 0, recargo: 0, total: 4000, pagos: [{ nombre: 'Efectivo', monto: 4000 }] }, local)], ajustes);
};
