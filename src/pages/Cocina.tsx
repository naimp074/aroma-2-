import { useState, useEffect } from 'react';
import { Clock, ChefHat, History, Maximize2, Printer, X, Eye } from 'lucide-react';
import type { Pedido, PedidoItem } from '../lib/types';
import { loadDemoPedidos, saveDemoPedidos, usePedidos } from '../lib/demoStore';
import { canalDe, etiquetaPedido } from '../lib/pedidosCanal';
import { DetalleItem } from '../components/OpcionesProducto';
import { cantidadYProducto, textoCantidad } from '../lib/cantidades';
import { itemsEnPantalla, marcarImpreso, ultimosImpresos } from '../lib/impresoCocina';
import { activarImpresionAuto, cargarImpresas, guardarImpresas, htmlComanda, imprimirHtml, registrarImpresa, useImpresionAuto } from '../lib/comandaCocina';
import { loadProductos } from '../lib/productosStore';
import { useStore } from '../lib/storeSync';
import { demoraCocinaEvento, loadDemorasCocina, resumenDemoras } from '../lib/sync/demoraCocina';
import { DetalleDemorasCocina } from '../components/DetalleDemorasCocina';
import { registrarVistoEnCocina } from '../lib/sync/demoraCocina';
import { envioSinRecibir, esAgregado, marcarRecibidoEnCocina } from '../lib/recibidoCocina';
import { useAuth } from '../contexts/AuthContext';
import { pedirRevisionRapida } from '../lib/sync/estado';

const colorCanal: Record<string, string> = {
  mostrador: 'bg-violet-100 text-violet-700',
  delivery: 'bg-sky-100 text-sky-700',
  pedidosya: 'bg-rose-100 text-rose-700',
};

export default function Cocina() {
  const pedidos = usePedidos();
  const [currentTime, setCurrentTime] = useState(new Date());
  const [viewMode, setViewMode] = useState<'cards' | 'list'>('cards');
  const listaDemoras = useStore(demoraCocinaEvento, loadDemorasCocina);
  const demoras = resumenDemoras(listaDemoras);
  const [verDemoras, setVerDemoras] = useState(false);
  // Comanda abierta en grande (para leerla bien en la tablet).
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const [imprimiendo, setImprimiendo] = useState<string | null>(null);
  const [verImpresos, setVerImpresos] = useState(false);
  const impresionAuto = useImpresionAuto();
  const { user } = useAuth();

  /** Tocaron "Recibido": se ve el pedido y queda anotado cuándo lo vio la cocina. */
  const recibir = (pedidoId: string) => {
    const at = new Date().toISOString();
    let enviadoAt: string | undefined;
    saveDemoPedidos(loadDemoPedidos().map(p => {
      if (p.id !== pedidoId) return p;
      enviadoAt = envioSinRecibir(p, Date.parse(at))?.at;
      return marcarRecibidoEnCocina(p, { id: user?.id, nombre: user?.nombre || 'Cocina', rol: user?.rol }, at);
    }));
    if (enviadoAt) registrarVistoEnCocina(pedidoId, enviadoAt, Date.parse(at));
  };

  /** Desde cuándo está en esta pantalla un envío: la hora en que llegó a este equipo, o la del envío. */
  const enPantallaDesde = (pedidoId: string, enviadoAt: string) =>
    listaDemoras.find(d => d.pedido_id === pedidoId && d.enviado_at === enviadoAt)?.llegado_at || enviadoAt;

  /** Saca la comanda en papel. Al terminar de imprimirse se va de la pantalla, en todos los equipos. */
  const imprimir = (pedido: Pedido, items: PedidoItem[], tipo: 'nueva' | 'reimpresion') => {
    if (!items.length || imprimiendo) return;
    setImprimiendo(pedido.id);
    // Queda anotado en esta compu: no sale repetida y, si se anula, sale el aviso.
    guardarImpresas(registrarImpresa(cargarImpresas(), { pedido, items, tipo }));
    void imprimirHtml(htmlComanda({ pedido, items, tipo }, loadProductos())).then(() => {
      marcarImpreso(pedido.id, items.map(i => i.id));
      setImprimiendo(null);
    });
  };

  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(interval);
  }, []);

  // Mientras está abierta la pantalla de cocina: se revisa el servidor cada pocos segundos
  // y se le pide al equipo que no apague la pantalla (si se apaga, las comandas llegan al volver a prenderla).
  const [pantallaPrendida, setPantallaPrendida] = useState(false);
  useEffect(() => {
    const soltarRevision = pedirRevisionRapida();
    type Bloqueo = { release: () => Promise<void>; addEventListener: (tipo: 'release', fn: () => void) => void };
    const wakeLock = (navigator as Navigator & { wakeLock?: { request: (tipo: 'screen') => Promise<Bloqueo> } }).wakeLock;
    let bloqueo: Bloqueo | null = null;
    let activo = true;
    const pedir = async () => {
      if (!wakeLock || document.visibilityState !== 'visible' || bloqueo) return;
      try {
        bloqueo = await wakeLock.request('screen');
        if (!activo) { void bloqueo.release(); bloqueo = null; return; }
        setPantallaPrendida(true);
        bloqueo.addEventListener('release', () => { bloqueo = null; setPantallaPrendida(false); });
      } catch {
        setPantallaPrendida(false);
      }
    };
    // El navegador suelta el bloqueo al cambiar de pestaña o apagar la pantalla: se pide de nuevo al volver.
    const alVolver = () => { if (document.visibilityState === 'visible') void pedir(); };
    void pedir();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      activo = false;
      soltarRevision();
      document.removeEventListener('visibilitychange', alVolver);
      if (bloqueo) void bloqueo.release();
    };
  }, []);

  const getElapsed = (timestamp: string) => {
    const diff = Math.floor((currentTime.getTime() - new Date(timestamp).getTime()) / 1000);
    const min = Math.floor(diff / 60);
    const sec = diff % 60;
    return { min, sec, total: diff };
  };

  const getTimerColor = (seconds: number) => {
    if (seconds < 600) return 'text-emerald-600';
    if (seconds < 900) return 'text-amber-600';
    return 'text-red-600';
  };

  // Se mira lo que tiene cada producto, no el estado de la comanda: un agregado tiene que aparecer igual.
  // Lo que la moza cargó y no envió no aparece hasta que lo mande; lo que ya salió en papel, tampoco.
  const activeOrders = pedidos.filter(p => itemsEnPantalla(p).length > 0);
  const impresos = ultimosImpresos(pedidos, currentTime.getTime());
  const abiertaPedido = abiertaId ? activeOrders.find(p => p.id === abiertaId) || null : null;
  // Una comanda sin "Recibido" no se abre en grande: primero hay que tocar Recibido.
  const abierta = abiertaPedido && !envioSinRecibir(abiertaPedido, currentTime.getTime()) ? abiertaPedido : null;

  return (
    <div className="h-full flex flex-col space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-800">Pedidos en cocina{activeOrders.length > 0 && ` (${activeOrders.length})`}</h2>
          {!pantallaPrendida && (
            <p className="text-xs text-amber-700 mt-0.5" title="Este navegador no deja mantener la pantalla prendida: configurá el equipo para que no se apague.">
              Esta pantalla se puede apagar sola: si se apaga, las comandas llegan recién al prenderla.
            </p>
          )}
          {demoras && (
            <button
              type="button"
              onClick={() => setVerDemoras(true)}
              className={`block text-left text-xs mt-0.5 underline decoration-dotted underline-offset-2 hover:text-slate-800 ${demoras.promedio > 10 ? 'text-amber-700' : 'text-slate-500'}`}
              title={`Desde que se manda a cocina hasta que llega a este equipo. Últimos ${demoras.cantidad} envíos. Si los relojes de los equipos no coinciden puede salir corrido unos segundos.`}
            >
              Llegan en {demoras.promedio.toLocaleString('es-AR')} s en promedio · la más lenta {demoras.peor.segundos.toLocaleString('es-AR')} s
              {demoras.peor.mesa ? ` (mesa ${demoras.peor.mesa})` : ''} · ver uno por uno
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
        {impresos.length > 0 && (
          <button
            type="button"
            onClick={() => setVerImpresos(true)}
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            <History size={14} />Últimos impresos
          </button>
        )}
        <label
          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${impresionAuto ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600'}`}
          title="Solo en esta compu: cada comanda que llega sale sola por la impresora y se va de la pantalla. Las que ya están en pantalla no se imprimen solas."
        >
          <input
            type="checkbox"
            className="accent-emerald-600"
            checked={impresionAuto}
            onChange={e => activarImpresionAuto(e.target.checked, loadDemoPedidos())}
          />
          <Printer size={14} />Imprimir comandas automáticamente
        </label>
        <div className="flex gap-1 bg-white border border-slate-200 rounded-lg p-1">
          <button
            onClick={() => setViewMode('cards')}
            className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${viewMode === 'cards' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:text-slate-700'}`}
          >Cards</button>
          <button
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${viewMode === 'list' ? 'bg-slate-800 text-white' : 'text-slate-500 hover:text-slate-700'}`}
          >Lista</button>
        </div>
        </div>
      </div>

      {activeOrders.length === 0 ? (
        <div className="flex-1 bg-white rounded-2xl border border-slate-200 flex items-center justify-center text-slate-400">
          <div className="text-center">
            <ChefHat size={48} className="mx-auto mb-3 opacity-20" />
            <p className="text-lg font-medium">Sin pedidos pendientes</p>
            <p className="text-sm">La cocina está al día</p>
          </div>
        </div>
      ) : (
        <div className={`grid gap-4 ${viewMode === 'cards' ? 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1'}`}>
          {activeOrders.map(pedido => {
            const { min, sec, total } = getElapsed(pedido.hora_apertura);
            const timerColor = getTimerColor(total);
            const activeItems = itemsEnPantalla(pedido);
            const sinRecibir = envioSinRecibir(pedido, currentTime.getTime());

            if (sinRecibir) {
              const espera = getElapsed(enPantallaDesde(pedido.id, sinRecibir.at));
              return (
                <div key={pedido.id} className="bg-white rounded-2xl border-2 border-amber-400 shadow-lg shadow-amber-100 overflow-hidden">
                  <div className="px-4 py-3 flex items-center justify-between gap-3 bg-amber-50">
                    <div className="min-w-0">
                      <span className="text-lg font-bold text-slate-800">{etiquetaPedido(pedido)}</span>
                      {pedido.empleado?.nombre && <span className="text-sm text-slate-500 ml-2">{pedido.empleado.nombre}</span>}
                      <p className="text-xs font-bold uppercase tracking-wide text-amber-700 mt-0.5">
                        {esAgregado(pedido) ? 'Agregado nuevo' : 'Comanda nueva'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono font-bold text-amber-700" title="Hace cuánto está en esta pantalla sin que la vean">
                      <Clock size={16} />
                      <span>{String(espera.min).padStart(2, '0')}:{String(Math.max(0, espera.sec)).padStart(2, '0')}</span>
                    </div>
                  </div>
                  <div className="p-4">
                    <button
                      type="button"
                      onClick={() => recibir(pedido.id)}
                      className="w-full min-h-[72px] rounded-2xl bg-amber-500 hover:bg-amber-400 text-white text-xl font-bold flex items-center justify-center gap-2 animate-pulse"
                    >
                      <Eye size={24} />Recibido
                    </button>
                    <p className="mt-2 text-center text-xs text-slate-500">Tocá para ver el pedido</p>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={pedido.id}
                className={`bg-white rounded-2xl border-2 overflow-hidden ${
                  total > 900
                    ? 'border-red-300 shadow-red-50 shadow-lg'
                    : 'border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setAbiertaId(pedido.id)}
                  aria-label={`Ver en grande la comanda de ${etiquetaPedido(pedido)}`}
                  className={`w-full px-4 py-3 flex items-center justify-between gap-3 text-left ${
                  total > 900 ? 'bg-red-50' : 'bg-slate-50'
                }`}>
                  <div className="min-w-0">
                    <span className="text-lg font-bold text-slate-800">{etiquetaPedido(pedido)}</span>
                    {canalDe(pedido) === 'salon'
                      ? <span className="text-sm text-slate-500 ml-2">{pedido.empleado?.nombre}</span>
                      : <span className={`text-[11px] font-semibold ml-2 px-1.5 py-0.5 rounded ${colorCanal[canalDe(pedido)]}`}>{pedido.externo?.tipo_entrega === 'delivery_plataforma' ? 'Lo retira PedidosYa' : pedido.solo_cocina ? 'Mostrador' : pedido.direccion_entrega ? 'Delivery' : 'Retira en el local'}</span>}
                    {pedido.observaciones && <p className="text-sm font-medium text-amber-700 mt-0.5">* {pedido.observaciones}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className={`flex items-center gap-1.5 font-mono font-bold ${timerColor}`}>
                      <Clock size={16} />
                      <span>{String(min).padStart(2, '0')}:{String(sec).padStart(2, '0')}</span>
                    </div>
                    <span className="flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-xs font-semibold text-slate-600 border border-slate-200">
                      <Maximize2 size={13} />Ver
                    </span>
                  </div>
                </button>

                <div className="p-4 space-y-2">
                  {activeItems.map(item => (
                    <div key={item.id} className="p-3 rounded-xl bg-slate-50">
                      <p className="text-base font-semibold text-slate-800 break-words">
                        <span className="font-bold text-slate-900">{textoCantidad(item.cantidad)}×</span> {item.producto?.nombre}
                      </p>
                      <DetalleItem opciones={item.opciones} observaciones={item.observaciones} className="text-sm font-medium" />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => imprimir(pedido, activeItems, 'nueva')}
                    disabled={Boolean(imprimiendo)}
                    aria-label={`Imprimir la comanda de ${etiquetaPedido(pedido)}`}
                    className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Printer size={16} />{imprimiendo === pedido.id ? 'Imprimiendo…' : 'Imprimir'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {abierta && (() => {
        const { min, sec, total } = getElapsed(abierta.hora_apertura);
        const items = itemsEnPantalla(abierta);
        return (
          <div className="fixed inset-0 z-50 flex flex-col bg-white" role="dialog" aria-label={`Comanda de ${etiquetaPedido(abierta)}`}>
            <div className={`flex items-start justify-between gap-4 px-5 py-4 border-b ${total > 900 ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'}`}>
              <div className="min-w-0">
                <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900">{etiquetaPedido(abierta)}</h2>
                <p className="mt-1 text-base text-slate-600">
                  {canalDe(abierta) === 'salon'
                    ? abierta.empleado?.nombre && `Moza/o: ${abierta.empleado.nombre}`
                    : abierta.externo?.tipo_entrega === 'delivery_plataforma' ? 'Lo retira PedidosYa' : abierta.solo_cocina ? 'Mostrador' : abierta.direccion_entrega ? 'Delivery' : 'Retira en el local'}
                </p>
                {abierta.observaciones && (
                  <p className="mt-2 rounded-xl bg-amber-100 px-3 py-2 text-lg font-semibold text-amber-900">* {abierta.observaciones}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <div className={`flex items-center gap-2 font-mono text-2xl font-bold ${getTimerColor(total)}`}>
                  <Clock size={22} />
                  {String(min).padStart(2, '0')}:{String(sec).padStart(2, '0')}
                </div>
                <button
                  type="button"
                  onClick={() => setAbiertaId(null)}
                  className="flex h-12 w-12 items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                  aria-label="Cerrar"
                >
                  <X size={24} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
              {items.map(item => (
                <div key={item.id} className="flex flex-wrap items-center gap-4 rounded-2xl border-2 border-slate-200 p-4">
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-slate-900 text-3xl font-extrabold text-white">
                    {textoCantidad(item.cantidad)}
                  </span>
                  <div className="flex-1 min-w-[12rem]">
                    <p className="text-2xl sm:text-3xl font-bold text-slate-900 break-words">{item.producto?.nombre}</p>
                    <DetalleItem opciones={item.opciones} observaciones={item.observaciones} className="text-lg sm:text-xl font-semibold" />
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-200 p-4">
              <button
                type="button"
                onClick={() => imprimir(abierta, items, 'nueva')}
                disabled={Boolean(imprimiendo)}
                className="w-full min-h-[64px] rounded-2xl bg-slate-800 hover:bg-slate-700 text-xl font-bold text-white flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Printer size={24} />{imprimiendo === abierta.id ? 'Imprimiendo…' : 'Imprimir'}
              </button>
            </div>
          </div>
        );
      })()}
      {verImpresos && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4" role="dialog" aria-label="Últimos impresos">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 p-4">
              <div>
                <h3 className="font-bold text-slate-800">Últimos impresos</h3>
                <p className="text-sm text-slate-500">Si se trabó el papel o se perdió, volvé a sacarlo.</p>
              </div>
              <button type="button" onClick={() => setVerImpresos(false)} aria-label="Cerrar" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><X size={18} /></button>
            </div>
            <ul className="divide-y divide-slate-100 overflow-y-auto">
              {impresos.map(({ pedido, items, at }) => (
                <li key={pedido.id} className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-800">
                      {etiquetaPedido(pedido)} <span className="font-normal text-slate-500">{new Date(at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}</span>
                    </p>
                    <p className="text-sm text-slate-600 break-words">{items.map(i => cantidadYProducto(i.cantidad, i.producto?.nombre || 'Producto')).join(', ')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => imprimir(pedido, items, 'reimpresion')}
                    disabled={Boolean(imprimiendo)}
                    className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Printer size={15} />Reimprimir
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {verDemoras && <DetalleDemorasCocina demoras={listaDemoras} onClose={() => setVerDemoras(false)} />}
    </div>
  );
}
