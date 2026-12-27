import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import path from 'node:path';
import { build } from 'esbuild';

/* El arqueo en papel al cerrar la caja. */
process.env.TZ = 'America/Argentina/Buenos_Aires';
const compiled = await build({
  stdin: { contents: `export * from './src/lib/ticketCierre'; export { htmlTickets } from './src/lib/ticketsVenta'; export { cuentaCajaDiaId } from './src/lib/finance';`, resolveDir: process.cwd() },
  bundle: true, platform: 'node', format: 'cjs', write: false, define: { 'import.meta.env': '{}' },
});
const mod = new Module(path.resolve('tests/ticketCierre.compiled.cjs'));
mod.filename = path.resolve('tests/ticketCierre.compiled.cjs');
mod.paths = Module._nodeModulePaths(process.cwd());
mod._compile(compiled.outputFiles[0].text, mod.filename);
const api = mod.exports;

const caja = {
  id: 'c', fecha: '2026-12-27', estado: 'cerrada', cajero_nombre: 'Fran', cerrado_por_nombre: 'Ana <b>', monto_inicial: 20000,
  efectivo: 185000, tarjeta: 96000, transferencia: 74500, total_ventas: 355500, monto_esperado_efectivo: 190000,
  monto_cierre_efectivo: 189500, diferencia_efectivo: -500, opened_at: '2026-12-27T12:02:00.000Z', closed_at: '2026-12-28T03:30:00.000Z',
};
const gasto = (id, monto, descripcion, extra = {}) => ({ id, fecha: caja.fecha, tipo: 'salida', origen: 'gasto', cuenta_id: api.cuentaCajaDiaId, metodo_pago: 'efectivo', monto, descripcion, created_at: '2026-12-27T15:00:00.000Z', ...extra });
const movs = [gasto('1', 9000, 'Hielo'), gasto('2', 6000, 'Servilletas'), gasto('3', 700, 'Luz', { metodo_pago: 'transferencia' }), gasto('4', 800, 'De otro turno', { created_at: '2026-12-26T15:00:00.000Z' })];
const pago = at => ({ id: at, created_at: at });
const texto = html => html.replace(/<\/(div|span)>/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

test('lleva ventas, gastos en efectivo, esperado, contado y diferencia', () => {
  const t = texto(api.ticketCierre(caja, [pago('2026-12-27T14:00:00Z'), pago('2026-12-26T14:00:00Z')], movs, 'Heladería'));
  assert.match(t, /Heladería .*CIERRE DE CAJA .*Fecha: 27\/12\/26 .*Abrió: Fran 09:02 .*Cerró: Ana &lt;b&gt; 28\/12 00:30/);
  assert.match(t, /Cobros 1 .*Total vendido \$355\.500,00/);
  assert.match(t, /Hielo \$9\.000,00 .*Servilletas \$6\.000,00 .*Total gastos \$15\.000,00/);
  assert.doesNotMatch(t, /Luz|otro turno|Otros/);
  assert.match(t, /Tenía que haber \$190\.000,00 .*Contado \$189\.500,00 .*FALTAN \$500,00 .*Firma cajero/);
});

test('sobra, justo, esperado negativo y otros movimientos', () => {
  const t = c => texto(api.ticketCierre({ ...caja, ...c }, [], movs, 'X'));
  assert.match(t({ monto_cierre_efectivo: 190250 }), /SOBRAN \$250,00/);
  assert.match(t({ monto_cierre_efectivo: 190000 }), /CAJA JUSTA/);
  assert.match(t({ monto_esperado_efectivo: -3000, monto_cierre_efectivo: 0 }), /FALTAN \$3\.000,00/, 'igual que la pantalla');
  assert.match(t({ monto_esperado_efectivo: 150000 }), /- Otros \$40\.000,00/, 'un retiro: la cuenta cierra en el papel');
});
