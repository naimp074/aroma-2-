import type { Rol } from '../types';

/*
 * Cuánto historial guarda cada equipo.
 *
 * El navegador deja unos 5 MB por página (en iPhone, en todos los navegadores). Si cada equipo guarda
 * todas las comandas y pagos desde el primer día, tarde o temprano se llena y ya no puede guardar ni subir.
 * Por eso las comandas cerradas y los pagos viejos quedan solo en el servidor. Cada equipo guarda lo que
 * usa: la moza y cocina unos días, la caja más de un mes, el admin y el encargado todo.
 *
 * Nunca se saca de un equipo:
 * - una comanda abierta ni una de cuenta corriente,
 * - nada que tenga cambios sin subir.
 * Sacar algo de este equipo no lo borra del servidor ni de los demás equipos (ver cliente.ts).
 */

export const clavePedidosArchivo = 'restaurant-demo-pedidos';
export const clavePagosArchivo = 'restaurant-pagos';
export const clavesArchivables = [clavePedidosArchivo, clavePagosArchivo];

/** Días que guarda cada rol (null: todo). */
export const diasPorRol = (rol: Rol | undefined): number | null => {
  if (rol === 'moza' || rol === 'cocina') return 3;
  if (rol === 'cajero') return 40;
  return null;
};

/** Si el equipo se llenó igual, va bajando de a un paso. */
export const pasosParaHacerLugar = [40, 14, 3, 1];

/** Días que este equipo se tuvo que limitar porque se quedó sin lugar (vale para cualquier rol). */
export const limiteEquipoStorageKey = 'restaurant-equipo-dias';

export const leerLimiteEquipo = (): number | null => {
  if (typeof window === 'undefined') return null;
  const n = Number(window.localStorage.getItem(limiteEquipoStorageKey));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Los días que guarda este equipo: lo menor entre su rol y lo que tuvo que achicarse. */
export const diasDelEquipo = (rol: Rol | undefined): number | null => {
  const deRol = diasPorRol(rol);
  const limite = leerLimiteEquipo();
  if (deRol === null) return limite;
  if (limite === null) return deRol;
  return Math.min(deRol, limite);
};

/** El paso siguiente para hacer lugar, o null si ya está en el mínimo. */
export const siguientePaso = (actual: number | null) => {
  const siguiente = pasosParaHacerLugar.find(dias => actual === null || dias < actual);
  return siguiente ?? null;
};

const diaMs = 24 * 60 * 60 * 1000;

const fechaMs = (...valores: unknown[]) =>
  Math.max(0, ...valores.map(valor => (typeof valor === 'string' ? Date.parse(valor) : NaN)).filter(Number.isFinite));

/**
 * Si un registro (comanda o pago) se guarda en este equipo. Lo demás queda solo en el servidor.
 * Una comanda cerrada se mide desde que se cerró (o se tocó por última vez); un pago, desde que se hizo.
 */
export const seGuardaEnEquipo = (clave: string, registro: unknown, dias: number | null, ahora = Date.now()): boolean => {
  if (dias === null || !registro || typeof registro !== 'object') return true;
  const r = registro as Record<string, unknown>;
  const limite = ahora - dias * diaMs;
  if (clave === clavePedidosArchivo) {
    // Abiertas y de cuenta corriente: siempre. Solo salen las cobradas y las canceladas.
    const items = Array.isArray(r.items) ? r.items as { estado?: string; impreso_at?: string }[] : [];
    const todoImpreso = items.length > 0 && items.every(i => i.impreso_at || i.estado === 'entregado' || i.estado === 'cancelado');
    const terminadoEnCocina = Boolean(r.solo_cocina) && (r.estado === 'entregado' || todoImpreso);
    if (r.estado !== 'cobrado' && r.estado !== 'cancelado' && !terminadoEnCocina) return true;
    const cuando = fechaMs(r.updated_at, r.hora_cierre, r.created_at);
    return !cuando || cuando >= limite;
  }
  if (clave === clavePagosArchivo) {
    const cuando = fechaMs(r.created_at, r.updated_at);
    return !cuando || cuando >= limite;
  }
  return true;
};
