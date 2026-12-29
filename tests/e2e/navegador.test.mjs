import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { build, preview } from 'vite';
import { chromium } from 'playwright-core';

/*
  Pruebas en un navegador real (usa el Chrome instalado en la máquina).
  Arma el sistema en modo demo, sin Supabase: no toca datos del negocio.
  Correr con: npm run test:e2e
*/

const salida = path.resolve('.tmp/e2e-dist');
let servidor;
let navegador;
let BASE;

before(async () => {
  // Sin variables de Supabase el sistema arranca en modo demo.
  process.env.VITE_SUPABASE_URL = '';
  process.env.VITE_SUPABASE_ANON_KEY = '';
  await build({ logLevel: 'error', build: { outDir: salida, emptyOutDir: true } });
  servidor = await preview({ logLevel: 'error', build: { outDir: salida }, preview: { port: 0, host: '127.0.0.1' } });
  BASE = servidor.resolvedUrls.local[0].replace(/\/$/, '');
  navegador = await chromium.launch({ channel: 'chrome' });
});

after(async () => {
  await navegador?.close();
  await new Promise(resolve => servidor?.httpServer.close(resolve));
});

const sesion = async ({ conServiceWorker = false } = {}) => {
  const context = await navegador.newContext({ locale: 'es-AR', timezoneId: 'America/Argentina/Buenos_Aires', viewport: { width: 1366, height: 860 }, serviceWorkers: conServiceWorker ? 'allow' : 'block' });
  const page = await context.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errores.push(m.text()); });
  return { context, page, errores };
};

const entrar = async (page, rol) => {
  await page.goto(BASE);
  await page.getByRole('button', { name: rol, exact: true }).click();
  await page.waitForSelector('header h1');
};

const titulo = page => page.locator('header h1').innerText();

test('todas las pantallas abren sin errores para el administrador', async () => {
  const { context, page, errores } = await sesion();
  await entrar(page, 'Admin');
  const paginas = ['dashboard', 'cocina', 'caja', 'caja_arqueos', 'cobros', 'cuenta_corriente', 'productos',
    'combos', 'lista_precios', 'diferentes_listas', 'stock_insumos', 'stock_consumos', 'stock_produccion', 'proveedores',
    'gastos', 'gastos_pagos', 'gastos_traspasos', 'gastos_reloj', 'costos', 'reportes', 'usuarios', 'configuracion', 'pedidos_delivery'];
  for (const pagina of paginas) {
    await page.goto(`${BASE}/#/${pagina}`);
    await page.waitForSelector('header h1');
    await page.waitForTimeout(250);
    assert.ok((await page.locator('main').innerText()).trim().length > 5, `${pagina} quedó vacía`);
  }
  assert.deepEqual(errores, []);
  await context.close();
});

test('la dirección conserva la pantalla al recargar y el botón atrás funciona', async () => {
  const { context, page } = await sesion();
  await entrar(page, 'Admin');
  await page.goto(`${BASE}/#/stock_produccion`);
  await page.reload();
  await page.waitForSelector('header h1');
  assert.equal(await titulo(page), 'Producción');
  await page.goto(`${BASE}/#/proveedores`);
  await page.waitForSelector('header h1');
  await page.goBack();
  await page.waitForTimeout(250);
  assert.equal(await titulo(page), 'Producción');
  await context.close();
});

for (const [rol, prohibida, esperado] of [
  ['Admin', 'ventas', 'Dashboard'],
  ['Admin', 'mesas', 'Dashboard'],
  ['Cocina', 'reportes', 'Pantalla de Cocina'],
  ['Encargado', 'usuarios', 'Dashboard'],
  ['Moza', 'cobros', 'Pedidos para llevar, delivery y PedidosYa'],
]) {
  test(`${rol} no puede abrir #/${prohibida} escribiendo la dirección`, async () => {
    const { context, page } = await sesion();
    await entrar(page, rol);
    await page.goto(`${BASE}/#/${prohibida}`);
    await page.waitForTimeout(300);
    assert.equal(await titulo(page), esperado);
    await context.close();
  });
}

test('sin conexión abre una pantalla que todavía no se había visitado', async () => {
  const { context, page } = await sesion({ conServiceWorker: true });
  await entrar(page, 'Admin');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  await context.setOffline(true);
  await page.goto(`${BASE}/#/proveedores`);
  await page.waitForSelector('header h1', { timeout: 8000 });
  assert.equal(await titulo(page), 'Proveedores');
  await context.close();
});

const sembrarCarta = async page => {
  const ahora = new Date().toISOString();
  await page.goto(BASE);
  await page.evaluate(ahora => {
    const set = (k, v) => localStorage.setItem(k, JSON.stringify(v));
    set('restaurant-demo-ingredientes', [{ id: 'ing-pan', nombre: 'Pan', unidad_medida: 'unidad', stock_actual: 10, stock_minimo: 2,
      costo_por_unidad: 100, activo: true, created_at: ahora, updated_at: ahora }]);
    set('restaurant-productos', [{ id: 'prod-burger', codigo: 'BURGER', nombre: 'Hamburguesa', descripcion: '', precio_venta: 5000,
      costo_produccion: 100, margen_ganancia: 0, disponible: true, agotado: false, tiempo_preparacion: 10, activo: true,
      created_at: ahora, updated_at: ahora,
      receta: [{ id: 'rec-1', producto_id: 'prod-burger', tipo: 'stock', ingrediente_id: 'ing-pan', cantidad: 1, unidad_medida: 'unidad',
        costo_calculado: 100, created_at: ahora }] }]);
  }, ahora);
};

test('pedido para llevar: se carga y se cobra en caja', async () => {
  const { context, page, errores } = await sesion();
  await sembrarCarta(page);
  await entrar(page, 'Admin');
  await page.goto(`${BASE}/#/caja`);
  await page.getByPlaceholder('Ej: 20000').fill('5000');
  await page.getByRole('button', { name: /Abrir caja/ }).click();

  await page.goto(`${BASE}/#/pedidos_delivery`);
  await page.getByRole('button', { name: /Nuevo pedido/ }).click();
  await page.getByPlaceholder('Nombre del cliente').fill('Juan');
  await page.getByRole('button', { name: /^Hamburguesa [$]/ }).click();
  await page.getByRole('button', { name: /^Hamburguesa [$]/ }).click();
  await page.getByRole('button', { name: 'Crear y mandar a cocina' }).click();
  await page.getByText('Para llevar · Juan').waitFor();

  await page.goto(`${BASE}/#/cobros`);
  await page.getByRole('button', { name: /Para llevar · Juan/ }).click();
  await page.getByRole('button', { name: /^Cobrar / }).click();
  await page.waitForTimeout(400);
  const pedido = await page.evaluate(() => JSON.parse(localStorage.getItem('restaurant-demo-pedidos'))[0]);
  assert.equal(pedido.canal, 'mostrador');
  assert.equal(pedido.estado, 'cobrado');
  assert.equal(pedido.total, 10000);
  assert.deepEqual(errores, []);
  await context.close();
});

test('pedido de PedidosYa: aviso en el encabezado y cierre como saldo a cobrar, sin pasar por caja', async () => {
  const { context, page, errores } = await sesion();
  await sembrarCarta(page);
  const ahora = new Date().toISOString();
  const vence = new Date(Date.now() + 10 * 60_000).toISOString();
  await page.evaluate(({ ahora, vence }) => {
    localStorage.setItem('restaurant-demo-pedidos', JSON.stringify([{
      id: 'ped-pya-t1', mesa_id: '', canal: 'pedidosya', cantidad_personas: 1, estado: 'abierto', subtotal: 10000, descuento: 0,
      recargo: 0, total: 10000, observaciones: 'Sin cebolla', cobro: 'plataforma', cliente_nombre: 'Ana Gómez',
      cliente_telefono: '+54 11 5555', direccion_entrega: '', hora_apertura: ahora, created_at: ahora, updated_at: ahora,
      items: [{ id: 'i1', pedido_id: 'ped-pya-t1', producto_id: 'prod-burger', cantidad: 2, precio_unitario: 5000, subtotal: 10000,
        observaciones: 'Extra cheddar', estado: 'pendiente', created_at: ahora, updated_at: ahora, producto: { id: 'prod-burger', nombre: 'Hamburguesa' } }],
      externo: { plataforma: 'pedidosya', token: 't1', codigo: 'ab12', codigo_corto: '42', tipo_entrega: 'delivery_plataforma',
        pagado_online: true, estado_plataforma: 'pendiente', vence_at: vence, entrega_estimada: '', total_plataforma: 10000,
        prueba: false, sin_reconocer: [], acciones: { aceptar: true, rechazar: true, listo: true, retirado: true } },
    }]));
  }, { ahora, vence });
  await entrar(page, 'Admin');
  await page.goto(`${BASE}/#/caja`);
  await page.getByPlaceholder('Ej: 20000').fill('5000');
  await page.getByRole('button', { name: /Abrir caja/ }).click();

  // Aviso en cualquier pantalla mientras está sin aceptar.
  await page.goto(`${BASE}/#/dashboard`);
  await page.getByRole('link', { name: '1 pedido de PedidosYa sin aceptar' }).click();
  await page.waitForTimeout(300);
  assert.match(page.url(), /#\/pedidos_delivery$/);
  await page.getByText(/Vence \d\d:\d\d/).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Aceptar' }).count(), 1);

  // Lo pagado en la app no aparece para cobrar en caja.
  await page.goto(`${BASE}/#/cobros`);
  await page.getByText('Venta nueva').waitFor();
  assert.equal(await page.getByText(/PedidosYa #42/).count(), 0);

  // Ya aceptado (en demo no hay servidor): se finaliza como saldo de PedidosYa.
  await page.evaluate(() => {
    const pedidos = JSON.parse(localStorage.getItem('restaurant-demo-pedidos'));
    pedidos[0].externo.estado_plataforma = 'aceptado';
    pedidos[0].estado = 'en_preparacion';
    localStorage.setItem('restaurant-demo-pedidos', JSON.stringify(pedidos));
  });
  await page.goto(`${BASE}/#/pedidos_delivery`);
  await page.reload();
  await page.getByRole('button', { name: 'Finalizar pedido' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await page.waitForTimeout(300);

  const estado = await page.evaluate(() => ({
    pedido: JSON.parse(localStorage.getItem('restaurant-demo-pedidos'))[0],
    pan: JSON.parse(localStorage.getItem('restaurant-demo-ingredientes'))[0].stock_actual,
    cuenta: JSON.parse(localStorage.getItem('restaurant-cuentas-dinero')).find(c => c.id === 'cuenta-pedidosya'),
  }));
  assert.equal(estado.pedido.estado, 'cobrado');
  assert.equal(estado.pan, 8);
  assert.equal(estado.cuenta.saldo, 10000);
  assert.deepEqual(errores, []);
  await context.close();
});

const leerStore = (page, clave) => page.evaluate(k => JSON.parse(localStorage.getItem(k) || '[]'), clave);

/** La cajera abre la caja y queda en la pantalla de vender. */
const abrirYVender = async (page, rol = 'Caja') => {
  await sembrarCarta(page);
  await page.evaluate(() => {
    const productos = JSON.parse(localStorage.getItem('restaurant-productos'));
    localStorage.setItem('restaurant-productos', JSON.stringify([...productos,
      { ...productos[0], id: 'prod-gaseosa', codigo: '7790001', nombre: 'Gaseosa', precio_venta: 2000, categoria_id: 'x' },
      { ...productos[0], id: 'prod-cafe', codigo: 'CAFE', nombre: 'Café', precio_venta: 1500, receta: [],
        grupos_opciones: [{ id: 'g', nombre: 'Leche', obligatorio: true, maximo: 1, opciones: [{ id: 'a', nombre: 'Común', precio_extra: 0 }, { id: 'b', nombre: 'Almendras', precio_extra: 300 }] }] },
    ]));
  });
  await entrar(page, rol);
  if (rol !== 'Caja') await page.goto(`${BASE}/#/caja`);
  await page.getByPlaceholder('Ej: 20000').fill('10000');
  await page.getByRole('button', { name: /Abrir caja/ }).click();
  if (rol !== 'Caja') await page.goto(`${BASE}/#/cobros`);
  await page.getByText('Venta nueva').waitFor();
};
const producto = (page, nombre) => page.getByRole('button', { name: new RegExp(`^Agregar ${nombre} [$]`) });

test('la cajera carga productos y cobra en la misma pantalla', async () => {
  const { context, page, errores } = await sesion();
  await abrirYVender(page);
  assert.equal(await titulo(page), 'Cobros', 'al abrir la caja queda lista para vender');
  assert.equal(await page.getByRole('button', { name: /Comandas|Distribución de mesas/ }).count(), 0);

  await producto(page, 'Hamburguesa').click();
  await producto(page, 'Hamburguesa').click();
  await producto(page, 'Gaseosa').click();
  await page.getByRole('button', { name: 'Agregar uno de Gaseosa' }).click();
  await page.getByRole('button', { name: 'Quitar uno de Hamburguesa' }).click();
  await page.getByPlaceholder('9000').fill('10000');
  await page.getByText('Vuelto').waitFor();
  await page.getByRole('button', { name: 'Cobrar 9.000' }).dblclick();
  await page.getByText('Pago registrado').waitFor();
  await page.getByRole('button', { name: 'Finalizar sin imprimir' }).click();
  await page.getByText('Venta nueva').waitFor();

  const [pagos, pedidos, ingredientes, cajas] = await Promise.all(['restaurant-pagos', 'restaurant-demo-pedidos', 'restaurant-demo-ingredientes', 'restaurant-cajas-diarias'].map(k => leerStore(page, k)));
  assert.equal(pagos.length, 1, 'el doble clic no cobra dos veces');
  assert.equal(pagos[0].total_cobrado, 9000);
  assert.equal(pagos[0].vuelto, 1000);
  assert.equal(pedidos.length, 2, 'la venta y su pedido para cocina');
  assert.equal(pedidos[0].estado, 'cobrado');
  assert.equal(ingredientes[0].stock_actual, 7, '1 hamburguesa + 2 gaseosas descuentan de la receta');
  assert.equal(cajas[0].efectivo, 9000);
  assert.equal(cajas[0].monto_esperado_efectivo, 19000);
  assert.deepEqual(errores, []);
  await context.close();
});

test('buscador, código de barras, opciones y descuento que se mantiene al agregar', async () => {
  const { context, page, errores } = await sesion();
  await abrirYVender(page);
  const buscar = page.getByLabel('Buscar producto');
  await buscar.fill('7790001');
  await buscar.press('Enter');
  assert.equal(await buscar.inputValue(), '', 'queda lista para el siguiente código');
  await buscar.fill('cafe');
  await buscar.press('Enter');
  await page.getByRole('button', { name: /Almendras/ }).click();
  await page.getByRole('button', { name: /Agregar a la venta/ }).click();
  await page.getByRole('button', { name: 'Cobrar 3.800' }).waitFor();
  await page.getByLabel('Descuento en porcentaje').fill('10');
  await page.getByRole('button', { name: 'Cobrar 3.420' }).waitFor();
  await producto(page, 'Hamburguesa').click();
  await page.getByRole('button', { name: 'Cobrar 7.920' }).waitFor();
  await page.getByRole('button', { name: 'Transferencia' }).click();
  await page.getByRole('button', { name: 'Cobrar 8.800' }).waitFor();
  assert.deepEqual(errores, []);
  await context.close();
});

test('dejar una venta en espera, cobrar otra y retomarla; recargar no la pierde', async () => {
  const { context, page, errores } = await sesion();
  await abrirYVender(page);
  await producto(page, 'Hamburguesa').click();
  await page.getByRole('button', { name: 'Transferencia' }).click();
  await page.getByRole('button', { name: 'Dejar en espera' }).click();
  await producto(page, 'Gaseosa').click();
  await page.getByRole('button', { name: 'Cobrar 2.000' }).click();
  await page.getByText('Pago registrado').waitFor();
  await page.getByRole('button', { name: 'Finalizar sin imprimir' }).click();
  assert.equal((await leerStore(page, 'restaurant-pagos'))[0].metodo_pago, 'efectivo', 'no arrastra el medio de la otra venta');

  await page.reload();
  await page.getByRole('group', { name: 'Ventas en espera' }).getByRole('button').click();
  await producto(page, 'Gaseosa').click();
  await page.getByRole('button', { name: 'Cobrar 7.000' }).click();
  await page.getByText('Pago registrado').waitFor();
  assert.equal((await leerStore(page, 'restaurant-pagos')).length, 2);

  // Anular devuelve la venta a la pantalla, lista para corregirla.
  await page.getByRole('button', { name: 'Anular cobro y devolver el stock' }).click();
  await page.getByRole('button', { name: 'Sacar Gaseosa' }).click();
  await page.getByRole('button', { name: 'Cobrar 5.000' }).waitFor();
  assert.equal((await leerStore(page, 'restaurant-demo-ingredientes'))[0].stock_actual, 9);
  page.once('dialog', d => d.accept());
  await page.getByRole('button', { name: 'Vaciar venta' }).click();
  await page.getByText('Venta nueva').waitFor();
  assert.equal((await leerStore(page, 'restaurant-demo-pedidos')).filter(p => p.estado !== 'cobrado' && !p.solo_cocina).length, 0);
  assert.deepEqual(errores, []);
  await context.close();
});

test('pago mixto y cuenta corriente desde la venta directa', async () => {
  const { context, page, errores } = await sesion();
  await abrirYVender(page);
  await producto(page, 'Hamburguesa').click();
  await page.getByRole('button', { name: 'Pago Mixto' }).click();
  await page.getByLabel('Efectivo $').fill('3000');
  await page.getByLabel('Débito $').fill('2000');
  await page.getByRole('button', { name: 'Cobrar 5.000' }).click();
  await page.getByText('Pago registrado').waitFor();
  await page.getByRole('button', { name: 'Finalizar sin imprimir' }).click();
  const [pago] = await leerStore(page, 'restaurant-pagos');
  assert.deepEqual([pago.monto_efectivo, pago.monto_debito], [3000, 2000]);

  await producto(page, 'Gaseosa').click();
  await page.getByRole('button', { name: 'Pasar a cuenta corriente' }).click();
  await page.getByRole('button', { name: 'Nueva cuenta' }).click();
  await page.getByPlaceholder(/nombre/i).last().fill('Juan Pérez');
  await page.getByRole('button', { name: 'Guardar cliente' }).click();
  await page.getByRole('button', { name: 'Confirmar consumo a cuenta' }).click();
  await page.getByText(/Consumo registrado a nombre de Juan Pérez/).waitFor();
  assert.equal((await leerStore(page, 'restaurant-demo-pedidos')).filter(p => p.venta_directa).at(-1).estado, 'cuenta_corriente');
  assert.equal((await leerStore(page, 'restaurant-pagos')).length, 1);
  assert.deepEqual(errores, []);
  await context.close();
});

test('dividir una venta directa entre dos personas', async () => {
  const { context, page, errores } = await sesion();
  await abrirYVender(page);
  await producto(page, 'Hamburguesa').click();
  await producto(page, 'Gaseosa').click();
  await page.getByRole('button', { name: 'Dividir cuenta' }).click();
  await page.getByText(/persona/i).first().waitFor();
  // Si todavía nadie pagó, agregar un producto vuelve a la venta normal.
  await producto(page, 'Gaseosa').click();
  await page.getByRole('button', { name: 'Cobrar 9.000' }).waitFor();
  assert.deepEqual(errores, []);
  await context.close();
});

test('al cobrar, el pedido llega solo a la pantalla de cocina; si se anula, se va', async () => {
  const { context, page: caja, errores } = await sesion();
  await abrirYVender(caja);
  // Se imprime de mentira: solo avisa que terminó.
  await context.addInitScript(() => { window.print = () => setTimeout(() => window.dispatchEvent(new Event('afterprint')), 0); });
  const cocina = await context.newPage();
  cocina.on('pageerror', e => errores.push(e.message));
  await cocina.goto(BASE);
  await cocina.evaluate(() => localStorage.removeItem('demo_user'));
  await entrar(cocina, 'Cocina');
  assert.equal(await titulo(cocina), 'Pantalla de Cocina');
  await cocina.getByText('Sin pedidos pendientes').waitFor();

  await producto(caja, 'Hamburguesa').click();
  await producto(caja, 'Hamburguesa').click();
  await caja.getByLabel('Aclaración para cocina de Hamburguesa').fill('sin cebolla');
  await caja.getByRole('button', { name: 'Cobrar 10.000' }).click();
  await caja.getByText('✓ En cocina').waitFor();

  await cocina.getByText('sin cebolla').waitFor();
  await cocina.getByText('Mostrador').first().waitFor();
  assert.equal(await cocina.getByText(/10[.]000/).count(), 0, 'cocina no ve precios');
  assert.equal(await cocina.getByRole('button', { name: /Iniciar|Marcar/i }).count(), 0, 'cocina no marca estados');
  await cocina.getByRole('button', { name: /^Imprimir la comanda/ }).click();
  await cocina.getByText('Sin pedidos pendientes').waitFor();
  await cocina.getByRole('button', { name: 'Últimos impresos' }).click();
  await cocina.getByText('2x Hamburguesa').waitFor();
  await cocina.getByRole('button', { name: 'Reimprimir' }).click();
  await cocina.getByRole('button', { name: 'Cerrar', exact: true }).click();

  await caja.getByRole('button', { name: 'Finalizar sin imprimir' }).click();
  await producto(caja, 'Gaseosa').click();
  await caja.getByRole('button', { name: 'Cobrar 2.000' }).click();
  await cocina.getByRole('button', { name: /^Imprimir la comanda/ }).waitFor();
  await caja.getByRole('button', { name: 'Anular cobro y devolver el stock' }).click();
  await cocina.getByText('Sin pedidos pendientes').waitFor();

  const pagos = await leerStore(caja, 'restaurant-pagos');
  assert.equal(pagos.length, 1, 'el pedido de cocina no cuenta como venta');
  assert.deepEqual(errores, []);
  await context.close();
});

test('con los tickets activados, un solo toque en Cobrar manda los 3 a la impresora', async () => {
  const { context, page, errores } = await sesion();
  // Se anota cada hoja que se manda a imprimir, sin imprimir de verdad.
  await context.addInitScript(() => {
    window.print = () => { window.top.__hojas = [...(window.top.__hojas || []), document.body.innerText]; setTimeout(() => window.dispatchEvent(new Event('afterprint')), 0); };
  });
  await abrirYVender(page);
  await page.getByLabel(/Imprimir los 3 tickets/).check();
  const hojas = () => page.evaluate(() => window.__hojas || []);
  const esperar = n => page.waitForFunction(x => (window.__hojas || []).length === x, n);
  await page.getByRole('button', { name: 'Imprimir prueba' }).click();
  await esperar(3);
  await page.evaluate(() => { window.__hojas = []; });

  await producto(page, 'Hamburguesa').click();
  await page.getByRole('button', { name: 'Cobrar 5.000' }).click();
  await page.getByText('Se mandaron 3 tickets a la impresora').waitFor();
  await esperar(3);
  const [uno, dos, tres] = await hojas();
  assert.match(uno, /COCINA[\s\S]*Venta: # 1[\s\S]*Hamburguesa/);
  assert.match(dos, /MOSTRADOR[\s\S]*Venta: # 1[\s\S]*Hamburguesa/);
  assert.equal(uno.replace('COCINA', 'MOSTRADOR'), dos, 'lo demás es igual');
  assert.match(tres, /CONTROL DE MESA[\s\S]*Pedido: #1[\s\S]*5\.000,00[\s\S]*Efectivo[\s\S]*NO VALIDO COMO FACTURA/);

  await page.getByRole('button', { name: 'Reimprimir tickets' }).click();
  await esperar(6);
  // Ya está en papel: no ocupa la pantalla de cocina.
  const impreso = () => page.evaluate(() => JSON.parse(localStorage.getItem('restaurant-demo-pedidos')).filter(p => p.solo_cocina).every(p => p.items.every(i => i.impreso_at)));
  await page.waitForTimeout(700);
  assert.ok(await impreso());
  // Si se anula, cocina recibe el aviso en papel.
  await page.getByRole('button', { name: 'Anular cobro y devolver el stock' }).click();
  await esperar(7);
  assert.match((await hojas())[6], /ANULADO/);
  assert.deepEqual(errores, []);
  await context.close();
});

test('los tickets también salen al pasar a cuenta corriente', async () => {
  const { context, page, errores } = await sesion();
  await context.addInitScript(() => {
    window.print = () => { window.top.__hojas = [...(window.top.__hojas || []), document.body.innerText]; setTimeout(() => window.dispatchEvent(new Event('afterprint')), 0); };
  });
  await abrirYVender(page);
  await page.getByLabel(/Imprimir los 3 tickets/).check();
  await producto(page, 'Gaseosa').click();
  await page.getByRole('button', { name: 'Pasar a cuenta corriente' }).click();
  await page.getByRole('button', { name: 'Nueva cuenta' }).click();
  await page.getByPlaceholder(/nombre/i).last().fill('Juan Pérez');
  await page.getByRole('button', { name: 'Guardar cliente' }).click();
  await page.getByRole('button', { name: 'Confirmar consumo a cuenta' }).click();
  await page.waitForFunction(() => (window.__hojas || []).length === 3);
  assert.match((await page.evaluate(() => window.__hojas))[2], /A cuenta corriente[\s\S]*2\.000,00/);
  assert.deepEqual(errores, []);
  await context.close();
});

test('Reportes tiene la pestaña de lo vendido con ARCA, por día, semana y mes', async () => {
  const { context, page, errores } = await sesion();
  await entrar(page, 'Admin');
  await page.goto(`${BASE}/#/reportes`);
  await page.getByRole('button', { name: 'Vendido', exact: true }).click();
  for (const periodo of ['Semana', 'Mes', 'Día']) {
    await page.getByRole('button', { name: periodo, exact: true }).click();
    await page.getByText('No hay ventas con ARCA en este período.').waitFor();
  }
  assert.ok(await page.getByRole('button', { name: 'Siguiente' }).isDisabled(), 'no se puede ir al futuro');
  await page.getByRole('button', { name: 'Anterior' }).click();
  assert.ok(await page.getByRole('button', { name: 'Siguiente' }).isEnabled());
  assert.deepEqual(errores, []);
  await context.close();
});

test('al cerrar la caja sale el arqueo completo, y se puede reimprimir desde Arqueos', async () => {
  const { context, page, errores } = await sesion();
  await context.addInitScript(() => {
    window.print = () => { window.top.__hojas = [...(window.top.__hojas || []), document.body.innerText]; setTimeout(() => window.dispatchEvent(new Event('afterprint')), 0); };
  });
  await abrirYVender(page);
  await producto(page, 'Gaseosa').click();
  await page.getByRole('button', { name: 'Cobrar 2.000' }).click();
  await page.getByRole('button', { name: 'Finalizar sin imprimir' }).click();
  await page.goto(`${BASE}/#/caja`);
  await page.getByRole('button', { name: 'Cerrar caja / arqueo' }).click();
  const conteo = page.locator('input[type="number"], input[inputmode]').last();
  await conteo.fill('11500');
  await page.getByRole('button', { name: 'Cerrar caja', exact: true }).click();
  await page.waitForFunction(() => (window.__hojas || []).length === 1);
  const [hoja] = await page.evaluate(() => window.__hojas);
  assert.match(hoja, /CIERRE DE CAJA[\s\S]*Total vendido[\s\S]*2\.000,00[\s\S]*Tenía que haber[\s\S]*12\.000,00[\s\S]*Contado[\s\S]*11\.500,00[\s\S]*FALTAN \$500,00/);
  await page.getByRole('button', { name: 'Reimprimir arqueo' }).click();
  await page.waitForFunction(() => (window.__hojas || []).length === 2);
  // El administrador, desde Arqueos.
  await page.evaluate(() => localStorage.removeItem('demo_user'));
  await page.goto(BASE);
  await page.reload();
  await entrar(page, 'Admin');
  await page.goto(`${BASE}/#/caja_arqueos`);
  await page.getByTitle('Ver el detalle del arqueo').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Imprimir' }).click();
  await page.waitForFunction(() => (window.__hojas || []).length === 1);
  assert.equal((await page.evaluate(() => window.__hojas))[0], hoja);
  assert.deepEqual(errores, []);
  await context.close();
});

test('el precio se cambia en la venta, se cobra con ese y la carta no cambia', async () => {
  const { context, page, errores } = await sesion();
  await abrirYVender(page);
  await producto(page, 'Hamburguesa').click();
  await producto(page, 'Gaseosa').click();
  const precio = page.getByLabel('Precio de Hamburguesa en esta venta');
  await precio.fill('4500');
  await precio.press('Enter');
  await page.getByText('Precio de la carta: $5.000').waitFor();
  await page.getByRole('button', { name: 'Cobrar 6.500' }).waitFor();
  if (process.env.FOTO) await page.screenshot({ path: '/tmp/precio.png' });
  await page.getByRole('button', { name: /Volver al precio de la carta/ }).click();
  await page.getByRole('button', { name: 'Cobrar 7.000' }).waitFor();
  // Sin apretar Enter: al tocar Cobrar toma lo que está escrito.
  await precio.fill('4.000');
  await page.getByRole('button', { name: /^Cobrar / }).click();
  await page.getByText('Pago registrado').waitFor();
  const [pago] = await leerStore(page, 'restaurant-pagos');
  assert.equal(pago.total_cobrado, 6000);
  assert.equal((await leerStore(page, 'restaurant-productos')).find(p => p.nombre === 'Hamburguesa').precio_venta, 5000);
  await page.getByRole('button', { name: 'Finalizar sin imprimir' }).click();
  await producto(page, 'Hamburguesa').click();
  await page.getByRole('button', { name: 'Cobrar 5.000' }).waitFor();
  assert.deepEqual(errores, []);
  await context.close();
});

test('se busca al empleado para pagarle y se elimina o recupera del personal', async () => {
  const { context, page, errores } = await sesion();
  await entrar(page, 'Admin');
  page.on('dialog', d => d.accept());
  await page.goto(`${BASE}/#/usuarios`);
  for (const [nombre, apellido] of [['Juan', 'Paz'], ['Ramón', 'Díaz'], ['Lucía', 'Gómez']]) {
    await page.getByRole('button', { name: 'Nuevo Usuario' }).click();
    await page.getByPlaceholder('Nombre', { exact: true }).fill(nombre);
    await page.getByPlaceholder('Apellido', { exact: true }).fill(apellido);
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  }
  await page.getByLabel('Buscar en el personal').fill('diaz');
  await page.getByText('Ramón Díaz').waitFor();
  assert.equal(await page.getByText('Juan Paz').count(), 0);
  await page.getByLabel('Buscar en el personal').fill('');
  if (process.env.FOTO) await page.screenshot({ path: '/tmp/personal.png' });
  await page.getByRole('button', { name: 'Eliminar a Juan Paz' }).click();
  await page.getByText('Eliminados (1)').waitFor();

  await page.goto(`${BASE}/#/gastos_pagos`);
  await page.getByRole('button', { name: 'Pagar sueldo' }).click();
  assert.equal(await page.getByText('Juan Paz').count(), 0, 'el eliminado no aparece para pagarle');
  await page.getByLabel('Buscar empleado').fill('gomez');
  await page.getByLabel('Buscar empleado').press('Enter');
  if (process.env.FOTO) await page.screenshot({ path: '/tmp/pagar.png' });
  assert.equal(await page.getByRole('button', { name: /Lucía Gómez/, pressed: true }).count(), 1);
  assert.equal(await page.getByRole('button', { name: /Ramón Díaz.*pago/ }).count(), 0);

  await page.goto(`${BASE}/#/usuarios`);
  await page.getByText('Eliminados (1)').click();
  await page.getByRole('button', { name: 'Recuperar a Juan Paz' }).click();
  await page.getByRole('button', { name: 'Eliminar a Juan Paz' }).waitFor();
  assert.deepEqual(errores, []);
  await context.close();
});

test('un producto sin receta se cobra con un solo toque, sin cartel de stock', async () => {
  const { context, page, errores } = await sesion();
  await abrirYVender(page);
  await page.evaluate(() => {
    const productos = JSON.parse(localStorage.getItem('restaurant-productos')).map(p => ({ ...p, receta: [], opciones: undefined }));
    localStorage.setItem('restaurant-productos', JSON.stringify(productos));
  });
  await page.reload();
  await producto(page, 'Hamburguesa').click();
  await page.getByRole('button', { name: 'Cobrar 5.000' }).click();
  await page.getByText('Pago registrado').waitFor({ timeout: 5000 });
  assert.equal(await page.getByText(/no descuentan stock/).count(), 0);
  assert.equal((await leerStore(page, 'restaurant-pagos')).length, 1);
  assert.deepEqual(errores, []);
  await context.close();
});
