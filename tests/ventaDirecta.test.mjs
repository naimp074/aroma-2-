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
      export * from './src/lib/ticketsVenta';
      export { esPedidoDeCocina } from './src/lib/pedidoCocina';
      export { htmlComanda } from './src/lib/comandaCocina';
      export { conEstado } from './src/lib/tiempoItem';
      export { seGuardaEnEquipo } from './src/lib/sync/archivo';
      export * from './src/lib/impresoCocina';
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

test('las ventas llevan número corrido; una que se vacía no deja hueco', () => {
  const uno = v.agregarAVenta(undefined, cafe, ana);
  const dos = v.agregarAVenta(undefined, cafe, ana);
  assert.deepEqual([uno.numero_venta, dos.numero_venta], [1, 2]);
  v.vaciarVenta(dos.id);
  assert.equal(v.agregarAVenta(undefined, cafe, ana).numero_venta, 2);
  cambiar(uno.id, { estado: 'cobrado' });
  assert.equal(v.etiquetaPedido(cocina()[0]), 'Venta 1', 'cocina ve el mismo número');
  storage.delete('restaurant-numero-venta');
  assert.equal(v.agregarAVenta(undefined, cafe, ana).numero_venta, 3, 'en otro equipo sigue por el historial');
});

test('al cobrar salen 2 tickets de mostrador y el control; el segundo pago de una cuenta dividida, solo el control', () => {
  const hojas = [];
  globalThis.document = { createElement: () => ({ setAttribute() {}, style: {}, remove() {}, set srcdoc(h) { hojas.push(h); } }), body: { appendChild(m) { setTimeout(() => m.onload(), 0); } } };
  const venta = v.agregarAVenta(undefined, { ...medialuna, nombre: '<b>1 bocha</b>', precio_venta: 4000 }, ana);
  v.editarVenta(venta.id, p => v.conAclaracion(p, p.items[0].id, 'en vaso'));
  cambiar(venta.id, { estado: 'cobrado' });
  const final = v.loadDemoPedidos().find(p => p.id === venta.id);
  const datos = { fecha: '2026-12-26T14:54:10Z', descuento: 400, recargo: 0, total: 3600, pagos: [{ nombre: 'Efectivo', monto: 3600 }] };
  const ajustes = { activa: true, ancho: 80, modo: 'separados' };
  assert.equal(v.imprimirTicketsVenta(final, datos, v.loadDemoPedidos(), { ajustes }), 3);
  assert.equal(v.imprimirTicketsVenta(final, datos, v.loadDemoPedidos(), { ajustes }), 1);
  assert.equal(v.imprimirTicketsVenta(final, datos, v.loadDemoPedidos(), { ajustes, reimprimir: true }), 3);
  assert.deepEqual(v.comandasPendientes(v.loadDemoPedidos(), JSON.parse(storage.get('restaurant-cocina-comandas-impresas'))), [], 'no sale otra vez como comanda');
});

test('contenido: mostrador sin precios, control con descuento y total, nombre del local y texto seguro', () => {
  const venta = { ...v.agregarAVenta(undefined, { ...medialuna, nombre: '1 <bocha>', precio_venta: 4000 }, ana), numero_venta: 4252 };
  const m = v.ticketPedido('MOSTRADOR', venta, venta.items, '2026-12-26T14:54:10Z', 'Heladería & Co');
  assert.match(m, /MOSTRADOR/); assert.doesNotMatch(m, /cocina/i);
  assert.match(v.ticketPedido('COCINA', venta, venta.items, '2026-12-26T14:54:10Z', 'X'), /COCINA/);
  assert.match(m, /Heladería &amp; Co/); assert.match(m, /Venta: # 4252/); assert.match(m, /1 &lt;bocha&gt;/); assert.doesNotMatch(m, /\$/);
  const c = v.ticketControl(venta, { fecha: '2026-12-26T14:54:10Z', descuento: 400, recargo: 0, total: 3600, pagos: [{ nombre: 'Efectivo', monto: 3600 }] }, 'X');
  assert.match(c, /Pedido: #4252/); assert.match(c, /\$4\.000,00/); assert.match(c, /Descuento<\/span><span>-\$400,00/); assert.match(c, /\$3\.600,00/); assert.match(c, /DOCUMENTO NO VALIDO COMO FACTURA/);
  assert.equal(v.htmlTickets([m, m, c], 58).split('class="t"').length, 4);
});

test('al imprimirse sale de la pantalla de cocina, pero si se anula el cobro avisa igual', () => {
  const venta = v.agregarAVenta(undefined, cafe, ana);
  cambiar(venta.id, { estado: 'cobrado' });
  const [pedido] = cocina();
  assert.equal(v.itemsEnPantalla(pedido).length, 1);
  v.marcarImpreso(pedido.id, pedido.items.map(i => i.id));
  const impreso = cocina()[0];
  assert.equal(v.itemsEnPantalla(impreso).length, 0);
  assert.equal(v.ultimosImpresos(v.loadDemoPedidos())[0].pedido.id, pedido.id);
  assert.equal(v.seGuardaEnEquipo('restaurant-demo-pedidos', { ...impreso, updated_at: '2020-01-01T00:00:00Z', created_at: '2020-01-01T00:00:00Z' }, 3), false, 'lo impreso no se acumula');
  const manana = Date.now() + 49 * 3600 * 1000;
  assert.deepEqual(v.comandasPendientes(v.loadDemoPedidos(), {}, manana), [], 'a los dos días no vuelve a salir');
  const registro = { [pedido.items[0].id]: { at: 'x' } };
  cambiar(venta.id, { estado: 'entregado' });
  assert.equal(v.comandasPendientes(v.loadDemoPedidos(), registro)[0].tipo, 'anulacion');
  assert.equal(v.ultimosImpresos(v.loadDemoPedidos()).length, 0);
});

test('un producto que llega después de imprimir vuelve a mostrar solo lo nuevo', () => {
  const pedido = { id: 'x', estado: 'en_preparacion', items: [{ id: 'a', estado: 'pendiente', impreso_at: 'x' }, { id: 'b', estado: 'pendiente' }] };
  assert.deepEqual(v.itemsEnPantalla(pedido).map(i => i.id), ['b']);
});

test('cambiar el precio vale solo para esa venta: la carta y las demás quedan igual', () => {
  const cajera = { id: 'e', nombre: 'Ana', rol: 'cajero' };
  const producto = { ...cafe, precio_venta: 5000 };
  storage.set('restaurant-productos', JSON.stringify([producto]));
  const carta = storage.get('restaurant-productos');
  const otra = v.agregarAVenta(undefined, producto, ana);
  const venta = v.agregarAVenta(undefined, producto, ana);
  const item = venta.items[0].id;
  v.editarVenta(venta.id, p => v.conCantidad(p, item, 2));
  const con = v.editarVenta(venta.id, p => v.conPrecio(p, item, 4500, cajera));
  assert.equal(con.total, 9000);
  assert.equal(con.items[0].precio_original, 5000);
  assert.match(con.historial.at(-1).detalle, /5\.000 → \$4\.500/);
  assert.equal(con.historial.at(-1).usuario_nombre, 'Ana');
  assert.equal(storage.get('restaurant-productos'), carta, 'la carta no se toca');
  assert.equal(producto.precio_venta, 5000);
  assert.equal(v.loadDemoPedidos().find(p => p.id === otra.id).total, 5000, 'la otra venta tampoco');
  const mas = v.agregarAVenta(venta.id, producto, ana);
  assert.deepEqual(mas.items.map(i => i.precio_unitario), [4500, 5000], 'el que se agrega después sale al precio de la carta');
  const vuelta = v.editarVenta(venta.id, p => v.conPrecio(p, item, 5000, cajera));
  assert.equal(vuelta.items[0].precio_original, undefined);
  assert.throws(() => v.editarVenta(venta.id, p => v.conPrecio(p, item, 1, { ...cajera, rol: 'moza' })), /Solo admin/);
});

test('el precio se entiende como se escribe acá', () => {
  assert.deepEqual(['4500', '4.500', '1.234.567', '4.500,50', '0,5', '0.5', '$ 900', '', 'abc', '-5'].map(v.leerPrecio), [4500, 4500, 1234567, 4500.5, 0.5, 0.5, 900, null, null, null]);
});
