import type { Profile } from './types';
import { supabase } from './supabase';
import { loadUsuarios, saveUsuarios } from './usuariosStore';

/*
 * Sacar del sistema a alguien que ya no trabaja. No se borra su registro: sus pagos, ventas y horas siguen
 * mostrando su nombre, y se lo puede recuperar. Deja de estar en las listas y su cuenta queda sin acceso.
 */

const normalizar = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Por nombre o apellido, en cualquier orden y sin importar tildes. */
export const coincideNombre = (persona: Pick<Profile, 'nombre' | 'apellido'>, busqueda: string) => {
  const nombre = normalizar(`${persona.nombre} ${persona.apellido || ''}`);
  return normalizar(busqueda).split(' ').every(palabra => nombre.includes(palabra));
};

/** Las cuentas de Supabase tienen un id propio (uuid); el personal sin cuenta, uno armado acá. */
export const tieneCuenta = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

const cambiarAcceso = async (id: string, activo: boolean) => {
  if (!supabase || !tieneCuenta(id)) return;
  const { error } = await supabase.from('profiles').update({ activo, updated_at: new Date().toISOString() }).eq('id', id);
  if (error) throw new Error(`No pude ${activo ? 'devolverle' : 'sacarle'} el acceso: ${error.message}`);
};

const guardar = (persona: Profile, cambios: Partial<Profile>) => {
  const usuarios = loadUsuarios();
  const actual = usuarios.find(u => u.id === persona.id);
  const nuevo = { ...(actual || persona), ...cambios, updated_at: new Date().toISOString() };
  saveUsuarios(actual ? usuarios.map(u => (u.id === persona.id ? nuevo : u)) : [...usuarios, nuevo]);
};

/** Primero le saca el acceso: si eso falla (sin internet), no lo esconde como si ya no pudiera entrar. */
export const eliminarPersona = async (persona: Profile, quienId?: string) => {
  if (persona.id === quienId) throw new Error('No podés eliminar tu propio usuario.');
  await cambiarAcceso(persona.id, false);
  guardar(persona, { activo: false, eliminado_at: new Date().toISOString() });
};

export const recuperarPersona = async (persona: Profile) => {
  await cambiarAcceso(persona.id, true);
  guardar(persona, { activo: true, eliminado_at: undefined });
};
