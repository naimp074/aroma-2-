import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// Dos sistemas iguales en la misma dirección no comparten lo guardado en el navegador.
const { outputFiles } = await build({ entryPoints: ['src/lib/almacenPorBase.ts'], bundle: true, format: 'esm', write: false, define: { 'import.meta.env': '{}' } });
const { codigoDeBase, crearAlmacen } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const memoria = () => {
  const m = new Map();
  return { get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear() };
};

test('el código sale de la dirección de Supabase; en modo demo no hay', () => {
  assert.equal(codigoDeBase('https://abcd.supabase.co/'), 'abcd');
  assert.equal(codigoDeBase(''), '');
  assert.equal(codigoDeBase(undefined), '');
  assert.equal(codigoDeBase('cualquiera'), '');
});

test('cada base ve solo lo suyo', () => {
  const real = memoria();
  real.setItem('restaurant-pagos', 'mezclado de antes');
  const uno = crearAlmacen(real, 'uno');
  const dos = crearAlmacen(real, 'dos');
  assert.equal(uno.getItem('restaurant-pagos'), null, 'lo viejo, sin código, no se toma');
  uno.setItem('restaurant-pagos', 'A');
  dos.setItem('restaurant-pagos', 'B');
  dos.setItem('restaurant-mesas', 'M');
  assert.deepEqual([uno.getItem('restaurant-pagos'), dos.getItem('restaurant-pagos')], ['A', 'B']);
  assert.deepEqual([uno.length, dos.length, uno.key(0), uno.key(1)], [1, 2, 'restaurant-pagos', null]);
  dos.clear();
  assert.equal(uno.getItem('restaurant-pagos'), 'A');
  assert.equal(real.getItem('restaurant-pagos'), 'mezclado de antes', 'no se borra');
});

test('la sesión de Supabase conserva su nombre', () => {
  const real = memoria();
  crearAlmacen(real, 'uno').setItem('sb-uno-auth-token', 's');
  assert.equal(real.getItem('sb-uno-auth-token'), 's');
});
