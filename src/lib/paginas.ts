import type { PageId, Rol } from './types';

const gestion: Rol[] = ['admin', 'encargado'];
const caja: Rol[] = ['admin', 'encargado', 'cajero'];

/**
 * Quién puede abrir cada pantalla. El menú ya oculta lo que no corresponde, pero sin
 * este control se podía entrar igual escribiendo la dirección.
 */
export const rolesPorPagina: Record<PageId, Rol[]> = {
  dashboard: caja,
  ventas: ['admin', 'encargado', 'moza', 'cajero'],
  pedidos: ['admin', 'encargado', 'moza', 'cajero'],
  pedidos_delivery: ['admin', 'encargado', 'moza', 'cajero'],
  mesas: ['admin', 'encargado', 'moza', 'cajero'],
  cocina: ['admin', 'encargado', 'cocina'],
  caja,
  caja_dia: caja,
  caja_arqueos: caja,
  cobros: caja,
  cuenta_corriente: caja,
  facturas: caja,
  productos: gestion,
  combos: gestion,
  cartas: gestion,
  lista_precios: gestion,
  diferentes_listas: gestion,
  stock: gestion,
  stock_insumos: gestion,
  stock_consumos: gestion,
  stock_produccion: gestion,
  proveedores: gestion,
  gastos: gestion,
  gastos_pagos: gestion,
  gastos_traspasos: gestion,
  gastos_reloj: gestion,
  costos: gestion,
  reportes: gestion,
  usuarios: ['admin'],
  configuracion: gestion,
};

/**
 * Este sistema vende directo desde Cobros: no se usan comandas ni mesas. Las pantallas siguen en el
 * código; para volver a usarlas alcanza con sacarlas de esta lista.
 */
export const pantallasSinUso: PageId[] = ['ventas', 'pedidos', 'mesas'];

export const puedeVerPagina = (rol: Rol, pagina: PageId) => !pantallasSinUso.includes(pagina) && rolesPorPagina[pagina].includes(rol);

export const paginaInicial = (rol: Rol): PageId => {
  if (rol === 'cajero') return 'cobros';
  if (rol === 'cocina') return 'cocina';
  if (rol === 'moza') return 'pedidos_delivery';
  return 'dashboard';
};

type PerfilPaginas = { rol: Rol; paginas?: PageId[] | null };

/** Lo que el admin puede tildar por cuenta. Cada una abarca todos sus apartados. */
export const pantallasElegibles: { label: string; paginas: PageId[]; roles?: Rol[] }[] = [
  { label: 'Dashboard', paginas: ['dashboard'] },
  { label: 'Distribución de mesas', paginas: ['mesas'] },
  { label: 'Comandas', paginas: ['ventas', 'pedidos'] },
  { label: 'Cocina', paginas: ['cocina'] },
  { label: 'Cobros', paginas: ['cobros'] },
  { label: 'Caja y arqueos', paginas: ['caja', 'caja_dia', 'caja_arqueos'] },
  { label: 'Pedidos', paginas: ['pedidos_delivery'] },
  { label: 'Cuenta corriente', paginas: ['cuenta_corriente'] },
  // Supabase solo le muestra los comprobantes a estos roles.
  { label: 'Facturas', paginas: ['facturas'], roles: caja },
  { label: 'Productos y combos', paginas: ['productos', 'combos', 'cartas', 'lista_precios', 'diferentes_listas'] },
  { label: 'Stock', paginas: ['stock', 'stock_insumos', 'stock_consumos', 'stock_produccion'] },
  { label: 'Proveedores', paginas: ['proveedores'] },
  { label: 'Gastos', paginas: ['gastos', 'gastos_pagos', 'gastos_traspasos', 'gastos_reloj'] },
  { label: 'Costos y recetas', paginas: ['costos'] },
  { label: 'Reportes', paginas: ['reportes'] },
  { label: 'Configuración', paginas: ['configuracion'] },
];

export const pantallasDelRol = (rol: Rol) => pantallasElegibles
  .filter(p => !p.roles || p.roles.includes(rol))
  .filter(p => p.paginas.some(pagina => !pantallasSinUso.includes(pagina)));

export const paginasPorDefecto = (rol: Rol): PageId[] =>
  pantallasDelRol(rol).flatMap(p => p.paginas).filter(pagina => puedeVerPagina(rol, pagina));

/** El admin siempre ve todo, así nadie se queda afuera de Usuarios. */
export const perfilVePagina = ({ rol, paginas }: PerfilPaginas, pagina: PageId) => {
  if (pantallasSinUso.includes(pagina)) return false;
  if (rol === 'admin' || !paginas) return puedeVerPagina(rol, pagina);
  return pagina !== 'usuarios' && paginas.includes(pagina);
};

export const paginaInicialDe = (perfil: PerfilPaginas): PageId => {
  const inicial = paginaInicial(perfil.rol);
  return perfilVePagina(perfil, inicial) ? inicial : perfil.paginas?.find(pagina => perfilVePagina(perfil, pagina)) ?? inicial;
};

/** La página actual vive en la dirección (#/caja_dia): recargar no vuelve al inicio y "atrás" funciona. */
export const paginaDesdeHash = (hash: string): PageId | null => {
  const id = hash.replace(/^#\/?/, '');
  // hasOwnProperty y no "in": '#/constructor' no es una pantalla.
  return Object.prototype.hasOwnProperty.call(rolesPorPagina, id) ? (id as PageId) : null;
};

export const hashDePagina = (pagina: PageId) => `#/${pagina}`;
