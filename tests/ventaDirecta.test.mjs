import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import path from 'node:path';
import { build } from 'esbuild';

// Venta directa: la cajera carga productos y cobra en Cobros, sin comanda.
const compiled = await build({
  stdin: {
    contents: `export * from './src/lib/ventaDirecta';
      export { loadDemoPedidos, saveDemoPedidos } from './src/lib/demoStore';
      export { comandasPendientes } from './src/lib/comandaCocina';
      export { itemsParaCocina } from './src/lib/cobroComanda';
      export { esPedidoDeCocina } from './src/lib/pedidoCocina';
      export { htmlComanda } from './src/lib/comandaCocina';
      export { conEstado } from './src/lib/tiempoItem';
      export { seGuardaEnEquipo } from './src/lib/sync/archivo';
      export { etiquetaPedido } from './src/lib/pedidosCanal';`,
    resolveDir: process.cwd(),
  },
  bundle: true, platform: 'node', format: 'cjs', write: false, define: { 'import.meta.env': '{}' },
});
const archivo = path.resolve('tests/ventaDirecta.compiled.cjs');
const mod = new Module(archivo);
mod.filename = archivo;
mod.paths = Module._nodeModulePaths(process.cwd());
const storage = new Map();
globalThis.window = {
  localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) },
  dispatchEvent: () => true, addEventListener: () => {}, removeEventListener: () => {},
};
mod._compile(compiled.outputFiles[0].text, archivo);
const v = mod.exports;

const cafe = { id: 'cafe', nombre: 'Café', precio_venta: 1500.5 };
const medialuna = { id: 'med', nombre: 'Medialuna', precio_venta: 900 };
const ana = { id: 'ana', nombre: 'Ana', rol: 'cajero' };
beforeEach(() => storage.clear());

test('el primer producto abre la venta y tocarlo de nuevo suma cantidad', () => {
  const venta = v.agregarAVenta(undefined, cafe, ana);
  v.agregarAVenta(venta.id, cafe, ana);
  const final = v.agregarAVenta(venta.id, medialuna, ana);
  assert.equal(v.loadDemoPedidos().length, 1);
  assert.deepEqual(final.items.map(i => [i.producto_id, i.cantidad, i.subtotal]), [['cafe', 2, 3001], ['med', 1, 900]]);
  assert.equal(final.total, 3901);
  assert.equal(final.empleado.nombre, 'Ana');
  assert.match(v.etiquetaPedido(final), /^Venta /);
});

test('con opciones o aclaraciones distintas van en líneas separadas, con su extra', () => {
  const venta = v.agregarAVenta(undefined, cafe, ana, [{ grupo: 'Leche', opcion: 'Almendras', precio_extra: 300 }]);
  const final = v.agregarAVenta(venta.id, cafe, ana);
  assert.deepEqual(final.items.map(i => i.precio_unitario), [1800.5, 1500.5]);
  assert.equal(final.total, 3301);
});

test('si el precio cambia con la venta abierta no se mezclan dos precios', () => {
  const venta = v.agregarAVenta(undefined, medialuna, ana);
  const final = v.agregarAVenta(venta.id, { ...medialuna, precio_venta: 1000 }, ana);
  assert.deepEqual(final.items.map(i => i.subtotal), [900, 1000]);
});

test('sacar el último producto borra la venta; vaciar también', () => {
  const venta = v.agregarAVenta(undefined, cafe, ana);
  assert.equal(v.editarVenta(venta.id, p => v.conCantidad(p, p.items[0].id, 0)), null);
  assert.equal(v.loadDemoPedidos().length, 0);
  const otra = v.agregarAVenta(undefined, cafe, ana);
  assert.equal(v.vaciarVenta(otra.id), null);
  assert.equal(v.loadDemoPedidos().length, 0);
});

test('no se toca una venta cobrada, con una parte pagada ni un pedido que no es de caja', () => {
  const venta = v.agregarAVenta(undefined, cafe, ana);
  const intento = cambios => {
    v.saveDemoPedidos([{ ...venta, ...cambios }]);
    assert.throws(() => v.agregarAVenta(venta.id, cafe, ana));
    assert.equal(v.loadDemoPedidos()[0].total, 1500.5);
  };
  intento({ estado: 'cobrado' });
  intento({ estado: 'cuenta_corriente' });
  intento({ venta_directa: undefined });
  intento({ pagos_parciales: [{ id: 'x', items: [{ item_id: venta.items[0].id, cantidad: 1 }], total: 1 }] });
});

const cocina = () => v.loadDemoPedidos().filter(v.esPedidoDeCocina);
const activos = () => cocina().filter(p => p.estado !== 'cancelado');
const cambiar = (id, cambios) => v.saveDemoPedidos(v.loadDemoPedidos().map(p => (p.id === id ? { ...p, ...cambios } : p)));

test('mientras se carga la venta, cocina no ve nada; al cobrar le llega sin precios', () => {
  const venta = v.agregarAVenta(undefined, cafe, ana);
  v.agregarAVenta(venta.id, cafe, ana);
  v.editarVenta(venta.id, p => v.conAclaracion(p, p.items[0].id, ' sin azúcar '));
  assert.equal(cocina().length, 0);
  cambiar(venta.id, { estado: 'cobrado', cliente_nombre: 'Juan' });
  const [pedido] = cocina();
  assert.equal(cocina().length, 1);
  assert.deepEqual(pedido.items.map(i => [i.cantidad, i.observaciones, i.estado, i.subtotal]), [[2, 'sin azúcar', 'pendiente', 0]]);
  assert.equal(pedido.total, 0);
  const numero = v.etiquetaPedido(v.loadDemoPedidos()[0]);
  assert.equal(v.etiquetaPedido(pedido), `${numero} · Juan`, 'el mismo número que el ticket');
  cambiar(venta.id, { updated_at: 'x' });
  assert.equal(cocina().length, 1, 'guardar de nuevo no lo repite');
});

test('también va a cocina al pasar a cuenta corriente y con el primer pago de una cuenta dividida', () => {
  const uno = v.agregarAVenta(undefined, cafe, ana);
  cambiar(uno.id, { estado: 'cuenta_corriente' });
  assert.equal(cocina().length, 1);
  const dos = v.agregarAVenta(undefined, medialuna, ana);
  const parte = [{ pago_id: 'x', items: [], total: 1 }];
  cambiar(dos.id, { pagos_parciales: parte });
  cambiar(dos.id, { pagos_parciales: parte, estado: 'cobrado' });
  assert.equal(cocina().length, 2, 'el último pago no lo manda otra vez');
});

test('si se anula el cobro se anula en cocina; al cobrar de nuevo va lo que falta', () => {
  const venta = v.agregarAVenta(undefined, cafe, ana);
  v.agregarAVenta(venta.id, medialuna, ana);
  cambiar(venta.id, { estado: 'cobrado' });
  const primero = cocina()[0];
  cambiar(primero.id, { items: primero.items.map(i => (i.producto_id === 'cafe' ? v.conEstado(i, 'entregado') : i)) });
  cambiar(venta.id, { estado: 'entregado' });
  assert.equal(activos().length, 0);
  assert.deepEqual(cocina()[0].items.map(i => i.estado), ['entregado', 'cancelado']);
  cambiar(venta.id, { estado: 'cobrado' });
  assert.deepEqual(activos().flatMap(p => p.items.map(i => i.producto_id)), ['med'], 'el café ya se había entregado');
});

test('la comanda sale una sola vez en papel, y sale la anulación', () => {
  const venta = v.agregarAVenta(undefined, cafe, ana);
  cambiar(venta.id, { estado: 'cobrado' });
  const [comanda, ...resto] = v.comandasPendientes(v.loadDemoPedidos(), {});
  assert.equal(resto.length, 0);
  assert.equal(comanda.tipo, 'nueva');
  const papel = v.htmlComanda(comanda, [], new Date(), 'Local <2>');
  assert.match(papel, /Local &lt;2&gt;/);
  assert.match(papel, /1x<\/span> Café/);
  assert.doesNotMatch(papel, /\$/);
  const registro = Object.fromEntries(comanda.items.map(i => [i.id, { at: 'x' }]));
  assert.deepEqual(v.comandasPendientes(v.loadDemoPedidos(), registro), []);
  cambiar(venta.id, { estado: 'entregado' });
  assert.equal(v.comandasPendientes(v.loadDemoPedidos(), registro)[0].tipo, 'anulacion');
});

test('lo que cocina terminó no se acumula para siempre en los equipos', () => {
  const viejo = { solo_cocina: true, estado: 'entregado', updated_at: '2020-01-01T00:00:00Z' };
  assert.equal(v.seGuardaEnEquipo('restaurant-demo-pedidos', viejo, 3), false);
  assert.equal(v.seGuardaEnEquipo('restaurant-demo-pedidos', { ...viejo, estado: 'en_preparacion' }, 3), true);
});
