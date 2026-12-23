import { useMemo, useRef, useState } from 'react';
import { Package, Search, X } from 'lucide-react';
import type { OpcionElegida, Pedido, Producto } from '../lib/types';
import { useProductos } from '../lib/productosStore';
import { useCategorias } from '../lib/categoriasStore';
import { tieneOpciones } from '../lib/opcionesProducto';
import { ElegirOpciones } from './OpcionesProducto';

const dinero = (n: number) => `$${n.toLocaleString('es-AR', { maximumFractionDigits: 2 })}`;
const normalizar = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Los productos para tocar y sumar a la venta, con buscador (también por código) y categorías. */
export default function CatalogoVenta({ venta, onAgregar }: {
  venta: Pedido | null;
  onAgregar: (producto: Producto, opciones?: OpcionElegida[], observaciones?: string) => void;
}) {
  const productos = useProductos();
  const categorias = useCategorias();
  const [busqueda, setBusqueda] = useState('');
  const [categoria, setCategoria] = useState('todos');
  const [eligiendo, setEligiendo] = useState<Producto | null>(null);
  const buscador = useRef<HTMLInputElement>(null);

  const enVenta = useMemo(() => productos.filter(p => p.activo !== false && p.disponible && !p.agotado), [productos]);
  // Solo las categorías que tienen algo para vender.
  const visibles = useMemo(
    () => [...categorias].sort((a, b) => a.orden - b.orden).filter(c => enVenta.some(p => p.categoria_id === c.id)),
    [categorias, enVenta],
  );
  const filtro = visibles.some(c => c.id === categoria) ? categoria : 'todos';
  const texto = normalizar(busqueda);
  // Al buscar se mira en toda la carta, aunque haya una categoría elegida.
  const lista = enVenta.filter(p => (texto
    ? normalizar(p.nombre).includes(texto) || normalizar(p.codigo || '').includes(texto)
    : filtro === 'todos' || p.categoria_id === filtro));

  const unidades = new Map<string, number>();
  (venta?.items || []).filter(i => i.estado !== 'cancelado')
    .forEach(i => unidades.set(i.producto_id, (unidades.get(i.producto_id) || 0) + i.cantidad));

  const tocar = (producto: Producto) => (tieneOpciones(producto) ? setEligiendo(producto) : onAgregar(producto));

  /** Enter: el del código exacto (lector de barras) o el único que quedó en la búsqueda. */
  const conEnter = () => {
    if (!texto) return;
    const producto = enVenta.find(p => p.codigo && normalizar(p.codigo) === texto) || (lista.length === 1 ? lista[0] : undefined);
    if (!producto) return;
    tocar(producto);
    setBusqueda('');
  };

  const chip = (activo: boolean) => `px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-colors ${
    activo ? 'bg-amber-500 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:border-amber-300'}`;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3.5 py-3 focus-within:border-amber-400">
        <Search size={17} className="text-slate-400 shrink-0" />
        <input
          ref={buscador}
          value={busqueda}
          onChange={e => setBusqueda(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') conEnter(); if (e.key === 'Escape') setBusqueda(''); }}
          placeholder="Buscar producto por nombre o código"
          aria-label="Buscar producto"
          className="flex-1 min-w-0 text-sm outline-none bg-transparent"
        />
        {busqueda && (
          <button onClick={() => { setBusqueda(''); buscador.current?.focus(); }} aria-label="Limpiar búsqueda" className="text-slate-400 hover:text-slate-600"><X size={16} /></button>
        )}
      </div>

      {!texto && visibles.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button onClick={() => setCategoria('todos')} aria-pressed={filtro === 'todos'} className={chip(filtro === 'todos')}>Todos</button>
          {visibles.map(c => (
            <button key={c.id} onClick={() => setCategoria(c.id)} aria-pressed={filtro === c.id} className={chip(filtro === c.id)}>{c.nombre}</button>
          ))}
        </div>
      )}

      {lista.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 py-14 px-4 text-center text-slate-400">
          <Package size={36} className="mx-auto mb-3 opacity-30" />
          <p className="text-sm">
            {enVenta.length === 0 ? 'Todavía no hay productos para vender. Cargalos en Productos → Cartas.' : 'No hay productos con esa búsqueda.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]">
          {lista.map(producto => {
            const cantidad = unidades.get(producto.id) || 0;
            return (
              <button
                key={producto.id}
                onClick={() => tocar(producto)}
                aria-label={`Agregar ${producto.nombre} ${dinero(producto.precio_venta)}`}
                className={`relative min-h-[5.5rem] flex flex-col justify-between gap-2 rounded-xl border-2 p-3 text-left transition-colors active:bg-amber-100 ${
                  cantidad ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white hover:border-amber-300'}`}
              >
                <span className={`text-sm font-medium text-slate-800 leading-snug line-clamp-3 ${cantidad ? 'pr-7' : ''}`}>{producto.nombre}</span>
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-bold text-slate-800">{dinero(producto.precio_venta)}</span>
                  {tieneOpciones(producto) && <span className="text-[11px] text-slate-400">elegir</span>}
                </span>
                {cantidad > 0 && (
                  <span className="absolute top-2 right-2 min-w-6 h-6 px-1.5 rounded-full bg-amber-500 text-white text-xs font-bold flex items-center justify-center">{cantidad}</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {eligiendo && (
        <ElegirOpciones
          producto={eligiendo}
          textoConfirmar="Agregar a la venta"
          onCerrar={() => setEligiendo(null)}
          onConfirmar={(opciones, observaciones) => { onAgregar(eligiendo, opciones, observaciones); setEligiendo(null); }}
        />
      )}
    </div>
  );
}
