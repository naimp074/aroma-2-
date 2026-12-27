import { Printer } from 'lucide-react';
import { nombreDelLocal } from '../lib/nombreLocal';
import { guardarAjustesTickets, imprimirPrueba, useAjustesTickets, type AjustesTickets } from '../lib/ticketsVenta';

/** Los tickets que salen al cobrar, en esta compu: prender, ancho del papel y prueba. */
export default function ImpresionTickets() {
  const ajustes = useAjustesTickets();
  const cambiar = (cambio: Partial<AjustesTickets>) => guardarAjustesTickets({ ...ajustes, ...cambio });
  const campo = 'mt-1 w-full border border-slate-200 rounded-lg px-2.5 py-2 text-sm bg-white outline-none focus:border-amber-400';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4">
      <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
        <input type="checkbox" checked={ajustes.activa} onChange={e => cambiar({ activa: e.target.checked })} className="w-4 h-4 accent-amber-500" />
        Imprimir los 3 tickets al cobrar, en esta computadora
      </label>
      {ajustes.activa && (
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-slate-600">
              Ancho del papel
              <select value={ajustes.ancho} onChange={e => cambiar({ ancho: e.target.value === '58' ? 58 : 80 })} className={campo}>
                <option value="80">80 mm (el ancho)</option>
                <option value="58">58 mm (el angosto)</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Cómo se mandan
              <select value={ajustes.modo} onChange={e => cambiar({ modo: e.target.value === 'juntos' ? 'juntos' : 'separados' })} className={campo}>
                <option value="separados">3 impresiones seguidas</option>
                <option value="juntos">Una sola impresión</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => imprimirPrueba(ajustes)} className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              <Printer size={15} />Imprimir prueba
            </button>
            <p className="text-xs text-slate-500">Arriba dice <strong>{nombreDelLocal()}</strong>. Se cambia en Configuración.</p>
          </div>
        </div>
      )}
    </div>
  );
}
