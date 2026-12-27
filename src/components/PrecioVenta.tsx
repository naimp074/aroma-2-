import { useState } from 'react';
import { leerPrecio } from '../lib/ventaDirecta';

const texto = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 2 });

/** El precio de un renglón de la venta: se escribe ahí mismo y vale solo para esta venta. */
export default function PrecioVenta({ nombre, precio, onCambiar }: { nombre: string; precio: number; onCambiar: (precio: number) => void }) {
  const [escribiendo, setEscribiendo] = useState<string | null>(null);

  const confirmar = () => {
    const nuevo = escribiendo === null ? null : leerPrecio(escribiendo);
    setEscribiendo(null);
    if (nuevo !== null && nuevo !== precio) onCambiar(nuevo);
  };

  return (
    <label className="ml-1 flex h-9 min-w-0 items-center gap-1 rounded-lg border border-slate-200 px-2 text-sm focus-within:border-amber-400">
      <span className="text-slate-400">$</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={`Precio de ${nombre} en esta venta`}
        title="Cambia solo en esta venta, no en la carta"
        value={escribiendo ?? texto(precio)}
        onFocus={e => { setEscribiendo(texto(precio)); e.target.select(); }}
        onChange={e => setEscribiendo(e.target.value)}
        onBlur={confirmar}
        onKeyDown={e => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') setEscribiendo(texto(precio));
        }}
        className="w-16 min-w-0 bg-transparent font-bold text-slate-800 outline-none"
      />
    </label>
  );
}
