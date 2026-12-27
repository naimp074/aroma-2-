import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import path from 'node:path';
import { build } from 'esbuild';

/* Lo vendido con ARCA: plata y productos de las facturas autorizadas. */
process.env.TZ = 'America/Argentina/Buenos_Aires';
const compiled = await build({ entryPoints: ['src/lib/reporteArca.ts'], bundle: true, platform: 'node', format: 'cjs', write: false });
const archivo = path.resolve('tests/reporteArca.compiled.cjs');
const mod = new Module(archivo);
mod.filename = archivo;
mod._compile(compiled.outputFiles[0].text, archivo);
const { armarReporteArca, rangoDelPeriodo, moverPeriodo, nombreDelPeriodo } = mod.exports;

const factura = (id, total, extra = {}) => ({ id, pago_id: `p-${id}`, clase: 'factura', asociado_id: null, ambiente: 'produccion', estado: 'autorizado', total, created_at: '', ...extra });
const nota = (de, extra = {}) => ({ ...factura(`n-${de}`, 1), clase: 'nota_credito', asociado_id: de, ...extra });
const item = (producto_id, cantidad, subtotal, estado = 'entregado') => ({ producto_id, cantidad, subtotal, estado, producto: { nombre: producto_id } });
const pago = (id, ...items) => ({ id: `p-${id}`, pedido: { items } });
const catalogo = [{ id: 'cafe', nombre: 'Café' }];

test('suma la plata y junta los productos de todas las facturas', () => {
  const r = armarReporteArca([factura('a', 5000), factura('b', 2000)], [pago('a', item('cafe', 1, 2000), item('pizza', 1, 3000)), pago('b', item('cafe', 1, 2000), item('gin', 1, 900, 'cancelado')), pago('sin-arca', item('cafe', 9, 9000))], catalogo);
  assert.equal(r.total, 7000);
  assert.equal(r.facturas, 2);
  assert.deepEqual(r.productos, [{ id: 'cafe', nombre: 'Café', cantidad: 2, total: 4000 }, { id: 'pizza', nombre: 'pizza', cantidad: 1, total: 3000 }]);
});

test('no cuenta anuladas con nota de crédito, pruebas ni lo no autorizado', () => {
  const lista = [factura('a', 100), factura('b', 200), nota('b'), factura('c', 300, { ambiente: 'homologacion' }), factura('d', 400, { estado: 'pendiente' }), factura('e', 500, { estado: 'rechazado' }), nota('a', { estado: 'pendiente' })];
  const r = armarReporteArca(lista, ['a', 'b', 'c', 'd', 'e'].map(id => pago(id, item('cafe', 1, 100))), catalogo);
  assert.deepEqual([r.total, r.facturas, r.anuladas, r.dePrueba, r.productos[0].cantidad], [100, 1, 1, 1, 1]);
});

test('la lista de productos suma justo el total, con descuentos y sin el detalle', () => {
  const r = armarReporteArca([factura('a', '1000.01'), factura('b', 50)], [pago('a', item('x', 1, 1000), item('y', 0.5, 1000), item('z', 1, 1000))], []);
  assert.equal(r.total, 1050.01);
  assert.equal(Math.round(r.productos.reduce((s, p) => s + p.total, 0) * 100), 105001);
  assert.equal(r.productos.at(-1).nombre, 'Sin detalle de productos');
});

test('día, semana de lunes a domingo y mes, con la madrugada en el día que abrió', () => {
  const sabado = new Date(2026, 11, 26);
  const r = p => Object.values(rangoDelPeriodo(p, sabado));
  assert.deepEqual(r('dia'), ['2026-12-26T08:00:00.000Z', '2026-12-27T08:00:00.000Z']);
  assert.deepEqual(r('semana'), ['2026-12-21T08:00:00.000Z', '2026-12-28T08:00:00.000Z']);
  assert.deepEqual(r('mes'), ['2026-12-01T08:00:00.000Z', '2027-01-01T08:00:00.000Z']);
  assert.equal(rangoDelPeriodo('semana', new Date(2026, 11, 27)).desde, r('semana')[0], 'el domingo es de la misma semana');
  assert.equal(moverPeriodo('mes', new Date(2026, 2, 31), -1).getMonth(), 1);
  assert.equal(nombreDelPeriodo('semana', sabado), '21 de diciembre al 27 de diciembre');
});
