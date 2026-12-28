import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import path from 'node:path';
import { build } from 'esbuild';

/* Buscar, eliminar y recuperar personal, con un Supabase en memoria. */
const storage = new Map();
globalThis.window = { localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) }, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
globalThis.localStorage = window.localStorage;
let cambios = [];
let fallo = null;
globalThis.__supabase = { from: tabla => ({ update: datos => ({ eq: async (campo, id) => { if (!fallo) cambios.push({ tabla, id, activo: datos.activo }); return { error: fallo }; } }) }) };
const compiled = await build({
  stdin: { contents: `export * from './src/lib/personal'; export { asegurarUsuarioLocal, loadUsuarios } from './src/lib/usuariosStore';`, resolveDir: process.cwd() },
  bundle: true, platform: 'node', format: 'cjs', write: false, define: { 'import.meta.env': '{}' },
  plugins: [{ name: 'supabase', setup(b) {
    b.onResolve({ filter: /\/supabase$/ }, () => ({ path: 'sb', namespace: 'sb' }));
    b.onLoad({ filter: /.*/, namespace: 'sb' }, () => ({ contents: 'export const supabase = globalThis.__supabase; export const isSupabaseConfigured = true;' }));
  } }],
});
const mod = new Module(path.resolve('tests/personal.compiled.cjs'));
mod.filename = path.resolve('tests/personal.compiled.cjs');
mod.paths = Module._nodeModulePaths(process.cwd());
mod._compile(compiled.outputFiles[0].text, mod.filename);
const p = mod.exports;

const cuenta = '3f2b8a10-1111-4222-8333-444455556666';
const fran = { id: cuenta, nombre: 'Fran', apellido: '', rol: 'cajero', activo: true };
const juan = { id: 'emp-1', nombre: 'Juan', apellido: 'Páz', rol: 'moza', activo: true, sueldo: 100 };
beforeEach(() => { storage.clear(); cambios = []; fallo = null; storage.set('restaurant-usuarios', JSON.stringify([fran, juan])); });
const de = id => p.loadUsuarios().find(u => u.id === id);

test('se busca por nombre o apellido, sin tildes y en cualquier orden', () => {
  assert.deepEqual(['paz', 'PAZ juan', 'ju', '', 'ana', 'juan ana'].map(b => p.coincideNombre(juan, b)), [true, true, true, true, false, false]);
});

test('eliminar saca el acceso y conserva el registro; recuperar lo devuelve', async () => {
  await p.eliminarPersona(fran, 'yo');
  assert.deepEqual(cambios, [{ tabla: 'profiles', id: cuenta, activo: false }]);
  assert.equal(de(cuenta).activo, false);
  assert.ok(de(cuenta).eliminado_at);
  await p.recuperarPersona(de(cuenta));
  assert.equal(cambios[1].activo, true);
  assert.equal(de(cuenta).activo, true);
  assert.equal(de(cuenta).eliminado_at, undefined);
});

test('sin cuenta no toca Supabase y no se pierde el sueldo; no te podés eliminar a vos', async () => {
  await p.eliminarPersona(juan, 'yo');
  assert.deepEqual(cambios, []);
  assert.equal(de('emp-1').sueldo, 100);
  await assert.rejects(p.eliminarPersona(fran, cuenta), /tu propio usuario/);
});

test('si no se le pudo sacar el acceso, no se lo muestra como eliminado', async () => {
  fallo = { message: 'sin conexión' };
  await assert.rejects(p.eliminarPersona(fran, 'yo'), /sin conexión/);
  assert.equal(de(cuenta).eliminado_at, undefined);
});
