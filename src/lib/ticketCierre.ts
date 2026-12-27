import type { CajaDiaria, MovimientoFinanciero, Pago } from './types';
import { imprimirHtml } from './comandaCocina';
import { gastosEnEfectivoDeLaCaja, pagosDeLaCaja } from './esperadoCaja';
import { nombreDelLocal } from './nombreLocal';
import { escaparHtml } from './opcionesProducto';
import { cabecera, cargarAjustesTickets, dinero, dos, htmlTickets } from './ticketsVenta';

/*
 * El arqueo en papel: sale solo al cerrar la caja y se puede volver a sacar desde Arqueos.
 * Muestra lo mismo que quedó guardado en el cierre, sin recalcular el esperado.
 */

const fila = (nombre: string, valor: string, clase = '') =>
  `<div class="fila pago ${clase}"><span>${escaparHtml(nombre)}</span><span>${escaparHtml(valor)}</span></div>`;
const titulo = (texto: string) => `<div class="corte seccion"><i></i>${texto}<i></i></div>`;

const dia = (fecha: string) => { const [a, m, d] = fecha.split('-'); return `${d}/${m}/${a.slice(2)}`; };
/** La hora; con el día adelante si no es el de la caja (cerró después de medianoche). */
const cuando = (iso: string | undefined, fecha: string) => {
  if (!iso) return '';
  const f = new Date(iso);
  const hora = `${dos(f.getHours())}:${dos(f.getMinutes())}`;
  const mismoDia = `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}` === fecha;
  return mismoDia ? hora : `${dos(f.getDate())}/${dos(f.getMonth() + 1)} ${hora}`;
};

const resultado = (contado: number, esperado: number) => {
  // Igual que en Arqueos: con un esperado negativo se anotaron más salidas que la plata que había.
  const diferencia = esperado < -0.009 ? esperado : contado - esperado;
  if (Math.abs(diferencia) < 0.01) return 'CAJA JUSTA';
  return `${diferencia < 0 ? 'FALTAN' : 'SOBRAN'} ${dinero(Math.abs(diferencia))}`;
};

export const ticketCierre = (caja: CajaDiaria, pagos: Pago[], movimientos: MovimientoFinanciero[], local: string) => {
  const gastos = gastosEnEfectivoDeLaCaja(caja, movimientos);
  const gastado = gastos.reduce((s, g) => s + g.monto, 0);
  const esperado = caja.monto_esperado_efectivo;
  const contado = caja.monto_cierre_efectivo ?? 0;
  // Retiros, anulaciones, cobros de cuenta corriente: lo que hace falta para que la cuenta cierre en el papel.
  const otros = Math.round((esperado - caja.monto_inicial - caja.efectivo + gastado) * 100) / 100;
  return `${cabecera(local)}
  <div class="medio">CIERRE DE CAJA</div>
  <div>Fecha: ${dia(caja.fecha)}</div>
  <div>Abrió: ${escaparHtml(caja.cajero_nombre?.trim() || 'Sin registrar')} ${cuando(caja.opened_at, caja.fecha)}</div>
  <div>Cerró: ${escaparHtml(caja.cerrado_por_nombre?.trim() || 'Sin registrar')} ${cuando(caja.closed_at, caja.fecha)}</div>
  ${titulo('Ventas')}
  ${fila('Efectivo', dinero(caja.efectivo))}
  ${fila('Tarjeta', dinero(caja.tarjeta))}
  ${fila('Transferencia', dinero(caja.transferencia))}
  ${caja.ventas_cuenta_corriente ? fila('Fiado a cuenta', dinero(caja.ventas_cuenta_corriente)) : ''}
  ${caja.cobros_cuenta_corriente ? fila('Cobros de cuenta', dinero(caja.cobros_cuenta_corriente)) : ''}
  ${fila('Cobros', String(pagosDeLaCaja(caja, pagos).length))}
  ${fila('Total vendido', dinero(caja.total_ventas), 'fuerte grande')}
  ${gastos.length ? `${titulo('Gastos en efectivo')}
  ${gastos.map(g => fila(g.descripcion || 'Gasto', dinero(g.monto))).join('')}
  ${fila('Total gastos', dinero(gastado), 'fuerte')}` : ''}
  ${titulo('Efectivo en caja')}
  ${fila('Fondo inicial', dinero(caja.monto_inicial))}
  ${fila('+ Ventas', dinero(caja.efectivo))}
  ${gastado ? fila('- Gastos', dinero(gastado)) : ''}
  ${otros ? fila(`${otros < 0 ? '-' : '+'} Otros`, dinero(Math.abs(otros))) : ''}
  ${fila('Tenía que haber', dinero(esperado), 'fuerte')}
  ${fila('Contado', dinero(contado), 'fuerte')}
  <div class="aviso">${resultado(contado, esperado)}</div>
  <div class="firmas"><span>Firma cajero</span><span>Firma encargado</span></div>`;
};

export const imprimirCierre = (caja: CajaDiaria, pagos: Pago[], movimientos: MovimientoFinanciero[]) =>
  imprimirHtml(htmlTickets([ticketCierre(caja, pagos, movimientos, nombreDelLocal())], cargarAjustesTickets().ancho));
