/**
 * Cada base (proyecto de Supabase) guarda su copia por separado en el navegador.
 *
 * El navegador separa lo guardado por dirección, no por sistema. Con varios sistemas iguales abiertos en la misma
 * dirección (por ejemplo localhost:5173), uno tomaba la copia del otro, mostraba sus datos y los podía subir a su
 * propia base. Acá `localStorage` queda reemplazado por uno que le agrega a cada clave el código de la base.
 *
 * Tiene que ser lo primero que se importa en main.tsx. Lo que haya guardado sin código no se usa ni se borra:
 * no se sabe de qué sistema es, y cada equipo vuelve a bajar lo suyo del servidor.
 */

/** "https://abcd.supabase.co" → "abcd". Sin Supabase (modo demo) no se separa nada. */
export const codigoDeBase = (url?: string) => {
  try {
    return url ? new URL(url).host.replace(/\.supabase\.co$/, '') : '';
  } catch {
    return '';
  }
};

/** La sesión de Supabase ya lleva el código de su proyecto en el nombre. */
const esCompartida = (clave: string) => clave.startsWith('sb-');

export const crearAlmacen = (real: Storage, codigo: string): Storage => {
  const prefijo = `${codigo}:`;
  const aReal = (clave: string) => (esCompartida(clave) ? clave : prefijo + clave);
  const propias = () => {
    const claves: string[] = [];
    for (let i = 0; i < real.length; i += 1) {
      const clave = real.key(i);
      if (clave?.startsWith(prefijo)) claves.push(clave.slice(prefijo.length));
    }
    return claves;
  };
  return {
    get length() { return propias().length; },
    key: i => propias()[i] ?? null,
    getItem: clave => real.getItem(aReal(String(clave))),
    setItem: (clave, valor) => real.setItem(aReal(String(clave)), valor),
    removeItem: clave => real.removeItem(aReal(String(clave))),
    clear: () => propias().forEach(clave => real.removeItem(prefijo + clave)),
  };
};

export const separarPorBase = (ventana: Window, codigo: string) => {
  if (!codigo) return;
  let real: Storage;
  try {
    real = ventana.localStorage;
  } catch {
    return; // El navegador no deja guardar: sigue igual que antes.
  }
  const almacen = crearAlmacen(real, codigo);
  Object.defineProperty(ventana, 'localStorage', { configurable: true, get: () => almacen });

  // Los avisos entre pestañas llegan con la clave completa: se pasan sin el código, y los de otro sistema se frenan.
  const prefijo = `${codigo}:`;
  ventana.addEventListener('storage', evento => {
    if (!evento.isTrusted || evento.key === null || esCompartida(evento.key)) return;
    evento.stopImmediatePropagation();
    if (!evento.key.startsWith(prefijo)) return;
    ventana.dispatchEvent(new StorageEvent('storage', {
      key: evento.key.slice(prefijo.length), oldValue: evento.oldValue, newValue: evento.newValue, url: evento.url,
    }));
  }, true);
};

if (typeof window !== 'undefined') separarPorBase(window, codigoDeBase(import.meta.env.VITE_SUPABASE_URL as string | undefined));
