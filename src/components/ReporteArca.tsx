import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { textoCantidad } from '../lib/cantidades';
import { listarAutorizadosEntre } from '../lib/facturacion';
import { usePagos } from '../lib/pagosStore';
import { useProductos } from '../lib/productosStore';
import {
  armarReporteArca, diasDelPeriodo, hoyArca, moverPeriodo, nombreDelPeriodo, rangoDelPeriodo, sinDetalleId,
  type ComprobanteReporte, type PeriodoArca,
} from '../lib/reporteArca';

const nombres: Record<PeriodoArca, string> = { dia: 'Día', semana: 'Semana', mes: 'Mes' };
const pesos = (n: number) => `$${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const paraInput = (d: Date) => `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`;

/** Cuánto se facturó con ARCA en el período y qué productos se vendieron. */
export default function ReporteArca() {
  const [periodo, setPeriodo] = useState<PeriodoArca>('dia');
  const [dia, setDia] = useState(hoyArca);
  const [vuelta, setVuelta] = useState(0);
  const [comprobantes, setComprobantes] = useState<ComprobanteReporte[] | null>(null);
  const [error, setError] = useState('');
  const pagos = usePagos();
  const productos = useProductos();

  useEffect(() => {
    let vigente = true;
    setComprobantes(null);
    setError('');
    const { desde, hasta } = rangoDelPeriodo(periodo, dia);
    listarAutorizadosEntre(desde, hasta)
      .then(lista => { if (vigente) setComprobantes(lista); })
      .catch(e => { if (vigente) setError(e instanceof Error ? e.message : 'No pude leer las facturas.'); });
    return () => { vigente = false; };
  }, [periodo, dia, vuelta]);

  const reporte = useMemo(() => comprobantes && armarReporteArca(comprobantes, pagos, productos), [comprobantes, pagos, productos]);
  const esElActual = diasDelPeriodo(periodo, dia).ultimo >= hoyArca();
  const flecha = 'w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-600 flex items-center justify-center hover:bg-slate-50 disabled:opacity-40';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 bg-white border border-slate-200 rounded-xl p-1">
          {(['dia', 'semana', 'mes'] as PeriodoArca[]).map(p => (
            <button
              key={p}
              onClick={() => { setPeriodo(p); setDia(hoyArca()); }}
              aria-pressed={periodo === p}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${periodo === p ? 'bg-amber-500 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              {nombres[p]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setDia(d => moverPeriodo(periodo, d, -1))} aria-label="Anterior" className={flecha}><ChevronLeft size={16} /></button>
          <button onClick={() => setDia(d => moverPeriodo(periodo, d, 1))} disabled={esElActual} aria-label="Siguiente" className={flecha}><ChevronRight size={16} /></button>
          <input
            type="date"
            aria-label="Ir a una fecha"
            value={paraInput(dia)}
            max={paraInput(hoyArca())}
            onChange={e => {
              const [a, m, d] = e.target.value.split('-').map(Number);
              if (a > 2000) setDia(new Date(a, m - 1, d));
            }}
            className="h-9 border border-slate-200 rounded-lg px-2.5 text-sm text-slate-700 bg-white outline-none focus:border-amber-400"
          />
          <button onClick={() => setVuelta(v => v + 1)} aria-label="Actualizar" className={flecha}><RefreshCw size={15} /></button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6">
        <p className="text-sm text-slate-500 first-letter:uppercase">{nombreDelPeriodo(periodo, dia)}</p>
        <p className="text-sm font-medium text-slate-700 mt-3">Vendido</p>
        {error ? (
          <p role="alert" className="text-sm text-red-600 mt-1">{error}</p>
        ) : !reporte ? (
          <p className="text-sm text-slate-400 mt-1">Buscando las facturas…</p>
        ) : (
          <>
            <p className="text-4xl font-bold text-slate-800 mt-1">{pesos(reporte.total)}</p>
            <p className="text-sm text-slate-500 mt-1">
              {reporte.facturas === 1 ? '1 factura' : `${reporte.facturas} facturas`}
              {reporte.anuladas > 0 && ` · ${reporte.anuladas === 1 ? '1 anulada con nota de crédito, no se cuenta' : `${reporte.anuladas} anuladas con nota de crédito, no se cuentan`}`}
              {reporte.dePrueba > 0 && ` · ${reporte.dePrueba} de prueba, sin valor fiscal, no se ${reporte.dePrueba === 1 ? 'cuenta' : 'cuentan'}`}
            </p>
          </>
        )}
      </div>

      {reporte && !error && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <h3 className="font-semibold text-slate-800 px-6 py-4">Productos vendidos</h3>
          {reporte.productos.length === 0 ? (
            <p className="text-sm text-slate-400 px-6 pb-6">No hay ventas con ARCA en este período.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-slate-100 text-left text-xs text-slate-500">
                  <th className="px-6 py-2 font-medium">Producto</th>
                  <th className="px-3 py-2 font-medium text-right">Cantidad</th>
                  <th className="px-6 py-2 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {reporte.productos.map(p => (
                  <tr key={p.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-6 py-2.5 text-slate-700">{p.nombre}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">{p.id === sinDetalleId ? '' : textoCantidad(p.cantidad)}</td>
                    <td className="px-6 py-2.5 text-right tabular-nums font-semibold text-slate-800 whitespace-nowrap">{pesos(p.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
