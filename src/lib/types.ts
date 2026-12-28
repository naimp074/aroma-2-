export type Rol = 'admin' | 'encargado' | 'cajero' | 'moza' | 'cocina';

export type EstadoMesa =
  | 'libre'
  | 'ocupada'
  | 'esperando_pedido'
  | 'en_preparacion'
  | 'servida'
  | 'pendiente_cobro'
  | 'cerrada';

export type EstadoPedido = 'abierto' | 'en_preparacion' | 'listo' | 'entregado' | 'cobrado' | 'cuenta_corriente' | 'cancelado';
export type EstadoItem = 'pendiente' | 'en_preparacion' | 'listo' | 'entregado' | 'cancelado';
/** mercado_pago entra al banco igual que una transferencia, pero queda registrado como Mercado Pago. */
export type MetodoPago = 'efectivo' | 'transferencia' | 'tarjeta' | 'debito' | 'credito' | 'mercado_pago' | 'mixto';
export type MetodoListaPrecio = Exclude<MetodoPago, 'mixto' | 'mercado_pago'>;
// factura_x, factura_b y factura_a: cobros viejos, de cuando se imprimían sin CAE.
export type TipoComprobante = 'ticket' | 'factura' | 'factura_x' | 'factura_b' | 'factura_a';
export type EstadoCajaDiaria = 'abierta' | 'cerrada';
export type CategoriaGasto = 'sueldo' | 'fijo' | 'variable' | 'extra';
export type AlcanceGasto = 'caja_dia' | 'general';
export type TipoMovimiento = 'entrada' | 'salida' | 'ajuste';
export type Sector = 'salon' | 'terraza' | 'barra' | 'privado';
export type UnidadMedida = 'gramos' | 'kilos' | 'mililitros' | 'litros' | 'unidad' | 'feta' | 'porcion' | 'paquete';
export type OrigenCompra = 'manual' | 'excel' | 'pdf' | 'foto';
export type ModoCompraItem = 'existente' | 'nuevo';
export type TipoComponenteReceta = 'stock' | 'produccion';
export type TipoCuentaDinero = 'efectivo' | 'banco' | 'billetera_virtual' | 'tarjeta' | 'otra';
export type TipoMovimientoFinanciero = 'entrada' | 'salida' | 'transferencia' | 'ajuste';
export type OrigenMovimientoFinanciero = 'venta' | 'cobro_cuenta_corriente' | 'gasto' | 'pago_proveedor' | 'compra' | 'apertura_caja' | 'retiro' | 'transferencia_interna' | 'ajuste';
export type EstadoFacturaProveedor = 'pendiente' | 'por_vencer' | 'vencida' | 'pagada';
export type CondicionPagoCompra = 'pendiente' | 'pagada' | 'parcial';
export type TipoComprobanteCompra = 'factura' | 'ticket' | 'otro';

export interface Profile {
  id: string;
  nombre: string;
  apellido: string;
  rol: Rol;
  activo: boolean;
  avatar_url?: string;
  local_id?: string;
  /** Pantallas que puede abrir. Sin lista, las de su rol. */
  paginas?: PageId[] | null;
  /** Sueldo mensual acordado. Con él se arma su estado de cuenta en Gastos → Pagos. */
  sueldo?: number;
  /** Cuánto gana por hora. Con él se calcula lo que se le paga por las horas del reloj. */
  valor_hora?: number;
  /** Cuándo se lo sacó del personal. Su registro queda para el historial (ver personal.ts). */
  eliminado_at?: string;
  created_at: string;
  updated_at: string;
}

/** Un turno del reloj del personal: cuándo entró, cuándo salió y si ya se le pagó. */
export interface Fichada {
  id: string;
  empleado_id: string;
  /** Fecha y hora completas (ISO): un turno puede pasar la medianoche. */
  entrada: string;
  /** Sin salida: todavía está trabajando. */
  salida?: string;
  /** Lo que ganaba por hora al entrar: si después le suben, los turnos viejos no cambian. */
  valor_hora?: number;
  /** Gasto con el que se le pagó. Pagado, el turno ya no se puede corregir. */
  gasto_id?: string;
  pagado_at?: string;
  entrada_por?: string;
  salida_por?: string;
  /** La hora se puso a mano al marcar (se le pasó marcar en el momento). */
  entrada_manual?: boolean;
  salida_manual?: boolean;
  /** Si alguien corrigió los horarios a mano: quién y cuándo. */
  corregido_por?: string;
  corregido_at?: string;
  created_at: string;
  updated_at: string;
}

export interface Mesa {
  id: string;
  numero: number;
  nombre?: string;
  capacidad: number;
  estado: EstadoMesa;
  empleado_id?: string;
  sector: Sector;
  posicion_x: number;
  posicion_y: number;
  activa: boolean;
  created_at: string;
  updated_at: string;
  empleado?: Profile;
  /** Dónde está dibujada en el plano de su apartado. Sin esto se ubica sola en una grilla. */
  plano?: PlanoMesa;
}

export type FormaMesa = 'cuadrada' | 'rectangular' | 'redonda' | 'box' | 'alta';

/**
 * Posición en unidades del plano (el viewBox del SVG de su apartado, p. ej. 1000 × 700).
 * Como el dibujo escala entero, la mesa queda en el mismo lugar en cualquier pantalla.
 * x e y son el centro de la mesa; la rotación es en grados.
 */
export interface PlanoMesa {
  x: number;
  y: number;
  ancho: number;
  alto: number;
  rotacion: number;
  forma: FormaMesa;
}

export type TipoElementoPlano = 'pared' | 'puerta' | 'ingreso' | 'cocina' | 'bano' | 'barra' | 'zona' | 'etiqueta' | 'planta';

/** Lo que se dibuja de referencia (paredes, cocina, baño...). No se puede tocar fuera del editor. */
export interface ElementoPlano {
  id: string;
  tipo: TipoElementoPlano;
  x: number;
  y: number;
  ancho: number;
  alto: number;
  rotacion: number;
  texto?: string;
}

export interface PlanoSector {
  ancho: number;
  alto: number;
  elementos: ElementoPlano[];
  actualizado_at?: string;
}

export interface CategoriaProducto {
  id: string;
  nombre: string;
  descripcion: string;
  icono: string;
  color: string;
  orden: number;
  activa: boolean;
  created_at: string;
}

export interface Ingrediente {
  id: string;
  codigo?: string;
  nombre: string;
  unidad_medida: UnidadMedida;
  stock_actual: number;
  stock_minimo: number;
  costo_por_unidad: number;
  proveedor_id?: string;
  activo: boolean;
  created_at: string;
  updated_at: string;
  proveedor?: Proveedor;
}

/** En qué parte del ticket sale: las entradas separadas de los platos principales. */
export type SeccionTicket = 'entrada' | 'principal' | 'otro';

export interface Producto {
  id: string;
  codigo?: string;
  nombre: string;
  descripcion: string;
  categoria_id?: string;
  precio_venta: number;
  costo_produccion: number;
  margen_ganancia: number;
  /** Recargo objetivo sobre el costo. Costo 100 y venta 200 = 100. */
  margen_ideal?: number;
  imagen_url?: string;
  disponible: boolean;
  agotado: boolean;
  tiempo_preparacion: number;
  activo: boolean;
  created_at: string;
  updated_at: string;
  categoria?: CategoriaProducto;
  receta?: RecetaItem[];
  /** Lo que el cliente elige al pedirlo: "Bebida: café o té", "Aderezo: solo mayonesa"... */
  grupos_opciones?: GrupoOpciones[];
  /** Sección del ticket. Sin cargar, la carta del restaurante usa la de su grupo. */
  seccion_ticket?: SeccionTicket;
}

export interface OpcionProducto {
  id: string;
  nombre: string;
  /** Lo que suma al precio del producto. 0 si no cambia el precio. */
  precio_extra: number;
}

export interface GrupoOpciones {
  id: string;
  nombre: string;
  /** Hay que elegir al menos una para poder agregarlo al pedido. */
  obligatorio: boolean;
  /** Cuántas se pueden elegir. 1 = elegir una sola. */
  maximo: number;
  opciones: OpcionProducto[];
}

/** Copia de lo elegido: si después cambian la carta, el pedido sigue diciendo lo que se pidió. */
export interface OpcionElegida {
  grupo: string;
  opcion: string;
  precio_extra: number;
}

export interface ListaPrecio {
  id: string;
  nombre: string;
  metodo_pago: MetodoListaPrecio;
  tipo_ajuste: 'descuento' | 'recargo';
  descuento_general: number;
  descuentos_productos: Record<string, number>;
  updated_at: string;
}

export interface ProduccionPreparada {
  id: string;
  nombre: string;
  descripcion: string;
  unidad_medida: UnidadMedida;
  cantidad_producida: number;
  stock_actual: number;
  costo_unitario: number;
  receta: RecetaItem[];
  activo: boolean;
  created_at: string;
  updated_at: string;
}

export interface RegistroProduccion {
  id: string;
  produccion_id: string;
  fecha: string;
  cantidad: number;
  cantidad_base: number;
  costo_total: number;
  insumos_utilizados?: Array<{
    ingrediente_id: string;
    cantidad: number;
    costo: number;
  }>;
  responsable?: string;
  observaciones?: string;
  created_at: string;
}

export interface RecetaItem {
  id: string;
  producto_id: string;
  tipo?: TipoComponenteReceta;
  ingrediente_id?: string;
  produccion_id?: string;
  cantidad: number;
  unidad_medida: string;
  costo_calculado: number;
  created_at: string;
  ingrediente?: Ingrediente;
  produccion?: ProduccionPreparada;
}

export interface Pedido {
  id: string;
  cliente_id?: string;
  mesa_id: string;
  empleado_id?: string;
  cantidad_personas: number;
  estado: EstadoPedido;
  subtotal: number;
  descuento: number;
  recargo: number;
  total: number;
  observaciones: string;
  hora_apertura: string;
  hora_cierre?: string;
  created_at: string;
  updated_at: string;
  mesa?: Mesa;
  empleado?: Profile;
  items?: PedidoItem[];
  /** Sin canal es una comanda de salón (los pedidos guardados antes de existir los canales). */
  canal?: CanalPedido;
  /** La cargó y la cobra la cajera en Cobros: no es una comanda ni pasa por cocina (ver ventaDirecta.ts). */
  venta_directa?: boolean;
  /** Número corrido de la venta directa (ver numeroVenta.ts). */
  numero_venta?: number;
  /** Pedido solo para cocina, sin precios, de una venta directa ya cobrada (ver pedidoCocina.ts). */
  solo_cocina?: boolean;
  venta_id?: string;
  cliente_nombre?: string;
  cliente_telefono?: string;
  direccion_entrega?: string;
  costo_envio?: number;
  /** 'plataforma': lo pagó el cliente en la app; no pasa por la caja del día. */
  cobro?: 'caja' | 'plataforma';
  externo?: PedidoExterno;
  /** La mesa pidió la cuenta: en el plano se ve "Pendiente de cobro" hasta que se cobra. */
  cuenta_pedida_at?: string;
  /** El pedido de cobro que la moza mandó a caja (ver src/lib/cobroComanda.ts). */
  solicitud_cobro?: SolicitudCobro;
  /**
   * Cuenta dividida: lo que ya pagó cada persona (ver pagosParciales.ts). La mesa sigue abierta
   * hasta que se pagan todos los productos; con el último pago se cierra.
   */
  pagos_parciales?: PagoParcialComanda[];
  /** Personas que la moza mandó sueltas a caja (ver EnvioPersona). */
  envios_caja?: EnvioPersona[];
  /** Quién hizo qué con la comanda: envíos a cocina, correcciones, anulaciones y cobro. */
  historial?: EventoComanda[];
}

/**
 * Estado del cobro, separado de la preparación: una comanda puede estar entregada y
 * seguir sin pagar. 'pagada' la marca solo caja, al registrar el cobro.
 */
export type EstadoSolicitudCobro = 'solicitado' | 'ticket_emitido' | 'pagada' | 'rechazada';

export interface RepartoMixto {
  efectivo: number;
  transferencia: number;
  debito: number;
  credito: number;
}

export interface SolicitudCobro {
  id: string;
  estado: EstadoSolicitudCobro;
  /** Lo que eligió la moza. Caja puede cambiarlo si el cliente paga de otra forma. */
  metodo_pago: MetodoPago;
  /** Con pago mixto: cuánto paga con cada medio, según lo que le dijo el cliente a la moza. */
  reparto?: RepartoMixto;
  /** Importe al pedir el cobro. Si la comanda ya no suma esto, la solicitud quedó vieja. */
  subtotal: number;
  descuento: number;
  recargo: number;
  total: number;
  solicitada_at: string;
  solicitada_por_id?: string;
  solicitada_por_nombre: string;
  ticket_at?: string;
  ticket_por_nombre?: string;
  /** Lo que dice el ticket impreso. Hasta anularlo, caja cobra exactamente esto. */
  ticket?: { total: number; descuento: number; recargo: number; metodo_pago: MetodoPago };
  /**
   * Cuenta dividida armada por la moza: quién paga qué y cómo. Caja cobra cada persona por separado
   * (con su ticket o su factura) y puede cambiar lo que haga falta al cobrar.
   */
  division?: PropuestaDivision[];
  resuelta_at?: string;
  resuelta_por_id?: string;
  resuelta_por_nombre?: string;
  motivo_rechazo?: string;
  pago_id?: string;
}

export type TipoEventoComanda =
  | 'enviado_cocina'
  | 'recibido_cocina'
  | 'item_modificado'
  | 'item_eliminado'
  | 'item_anulado'
  | 'precio_cambiado'
  | 'cobro_solicitado'
  | 'cobro_cancelado'
  | 'ticket_emitido'
  | 'ticket_anulado'
  | 'cobro_rechazado'
  | 'pagada'
  | 'pago_anulado'
  | 'pago_parcial'
  | 'pago_parcial_anulado'
  | 'persona_a_caja'
  | 'persona_devuelta'
  | 'persona_cancelada'
  | 'mesa_cambiada'
  | 'comanda_liberada'
  | 'comandas_unidas';

export interface EventoComanda {
  id: string;
  at: string;
  tipo: TipoEventoComanda;
  detalle: string;
  usuario_id?: string;
  usuario_nombre: string;
  /** Importe de la comanda después del cambio. */
  total?: number;
}

export type CanalPedido = 'salon' | 'mostrador' | 'delivery' | 'pedidosya';
export type EstadoPlataforma = 'pendiente' | 'aceptado' | 'rechazado' | 'cancelado' | 'listo' | 'retirado';

/** Datos de un pedido que entró por PedidosYa (ver supabase/functions/pedidosya/mapeo.ts). */
export interface PedidoExterno {
  plataforma: 'pedidosya';
  token: string;
  codigo: string;
  codigo_corto: string;
  tipo_entrega: 'retiro' | 'delivery_plataforma' | 'delivery_local';
  pagado_online: boolean;
  estado_plataforma: EstadoPlataforma;
  vence_at: string;
  entrega_estimada: string;
  total_plataforma: number;
  prueba: boolean;
  /** Productos que no se encontraron en el catálogo: se cobran pero no descuentan stock. */
  sin_reconocer: string[];
  acciones: { aceptar: boolean; rechazar: boolean; listo: boolean; retirado: boolean };
}

export interface PedidoItem {
  id: string;
  pedido_id: string;
  producto_id: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
  observaciones: string;
  /** Opciones elegidas. precio_unitario ya incluye sus extras. */
  opciones?: OpcionElegida[];
  estado: EstadoItem;
  /** Cuándo cocina lo marcó listo: ahí se frena el reloj del ítem. */
  listo_at?: string;
  entregado_at?: string;
  /** Cuándo salió en papel para cocina: ahí deja de verse en la pantalla (ver impresoCocina.ts). */
  impreso_at?: string;
  /** Cargado en una comanda ya enviada y todavía no mandado: cocina no lo ve hasta que lo envíen. */
  sin_enviar?: boolean;
  /** Anulado después de salir de cocina: quién y por qué. */
  anulado_por?: string;
  /** En un pedido de cocina: de qué producto de la venta salió. */
  venta_item_id?: string;
  motivo_anulacion?: string;
  /** Precio que tenía antes de que se lo cambiaran a mano en la comanda (el de la carta). */
  precio_original?: number;
  created_at: string;
  updated_at: string;
  producto?: Producto;
}

/** Unidades de un producto de la comanda que paga una persona. */
export interface UnidadesPagadas {
  item_id: string;
  cantidad: number;
}

/** Lo que la moza anotó que paga una persona (cuenta dividida desde el pedido de cobro). */
export interface PropuestaDivision {
  id: string;
  persona: string;
  items: UnidadesPagadas[];
  metodo_pago: MetodoPago;
  /** Lo que sumaban sus productos al pedir el cobro. */
  subtotal: number;
}

/**
 * Una persona que la moza mandó sola a caja (ej: se va antes). La mesa sigue abierta para los demás;
 * sus productos quedan reservados hasta que caja la cobra o la devuelve.
 */
export interface EnvioPersona extends PropuestaDivision {
  estado: 'en_caja' | 'devuelto';
  enviado_at: string;
  enviado_por_id: string;
  enviado_por_nombre: string;
  devuelto_at?: string;
  devuelto_por?: string;
  motivo?: string;
}

/** Lo que pagó una persona de una cuenta dividida. */
export interface PagoParcialComanda {
  pago_id: string;
  persona: string;
  items: UnidadesPagadas[];
  /** Lo que sumaban esos productos, antes de descuento y recargo. */
  subtotal: number;
  descuento: number;
  recargo: number;
  /** Lo que se cobró. */
  total: number;
  metodo_pago: MetodoPago;
  at: string;
  cobrado_por?: string;
  /** Si salió de la división que armó la moza: cuál de sus personas es. */
  propuesta_id?: string;
}

export interface Pago {
  id: string;
  pedido_id: string;
  cajero_id?: string;
  comprador_nombre?: string;
  tipo_comprobante?: TipoComprobante;
  metodo_pago: MetodoPago;
  monto: number;
  monto_efectivo: number;
  monto_transferencia: number;
  monto_tarjeta?: number;
  monto_debito: number;
  monto_credito: number;
  descuento_aplicado: number;
  lista_precio_id?: string;
  lista_precio_nombre?: string;
  recargo_aplicado: number;
  total_cobrado: number;
  vuelto: number;
  created_at: string;
  /**
   * Cobro de una parte de la cuenta (cuenta dividida). `pedido` guarda solo los productos de esa persona,
   * para el ticket y la factura.
   */
  parcial?: { persona: string; items: UnidadesPagadas[] };
  pedido?: Pedido;
  cajero?: Profile;
}

export interface CajaDiaria {
  id: string;
  fecha: string;
  cajero_id?: string;
  cajero_nombre?: string;
  monto_inicial: number;
  efectivo: number;
  tarjeta: number;
  transferencia: number;
  total_ventas: number;
  ventas_cuenta_corriente?: number;
  cobros_cuenta_corriente?: number;
  monto_esperado_efectivo: number;
  monto_cierre_efectivo?: number;
  diferencia_efectivo?: number;
  monto_cierre_transferencia?: number;
  diferencia_transferencia?: number;
  estado: EstadoCajaDiaria;
  opened_at: string;
  closed_at?: string;
  /** Quién hizo el cierre (puede no ser quien la abrió). */
  cerrado_por_id?: string;
  cerrado_por_nombre?: string;
}

export interface Gasto {
  id: string;
  compra_id?: string;
  factura_proveedor_id?: string;
  monto_pagado?: number;
  fecha: string;
  concepto: string;
  categoria: CategoriaGasto;
  alcance: AlcanceGasto;
  metodo_pago: MetodoPago;
  monto: number;
  observaciones: string;
  created_at: string;
  creado_por?: string;
  cuenta_origen_id?: string;
  pagos_divididos?: Array<{
    metodo_pago: MetodoPago;
    cuenta_id: string;
    monto: number;
  }>;
  proveedor_id?: string;
  comprobante?: string;
  estado?: 'pendiente' | 'pagado' | 'vencido';
  vencimiento?: string;
  recurrente?: boolean;
  /** Pago de sueldo: a quién se le pagó y de qué mes (YYYY-MM). */
  empleado_id?: string;
  periodo?: string;
  /** Sueldo mensual que tenía al momento del pago: si después cambia, los meses viejos no se mueven. */
  sueldo_mes?: number;
}

export interface Proveedor {
  id: string;
  nombre: string;
  contacto: string;
  telefono: string;
  email: string;
  cuit?: string;
  direccion?: string;
  codigo_fiscal?: string;
  activo: boolean;
  created_at: string;
}

export interface Compra {
  id: string;
  proveedor_id?: string;
  empleado_id?: string;
  fecha: string;
  total: number;
  observaciones: string;
  created_at: string;
  proveedor?: Proveedor;
  empleado?: Profile;
}

export interface CompraItemDraft {
  id: string;
  modo: ModoCompraItem;
  ingrediente_id?: string;
  nombre: string;
  unidad_medida: UnidadMedida;
  cantidad: number;
  costo_unitario: number;
  proveedor_id?: string;
  stock_minimo: number;
  observaciones?: string;
  confianza?: number;
}

export interface CompraDraft {
  id: string;
  origen: OrigenCompra;
  proveedor_id?: string;
  fecha: string;
  comprobante_tipo?: TipoComprobanteCompra;
  comprobante_nombre?: string;
  total: number;
  observaciones: string;
  items: CompraItemDraft[];
  condicion_pago?: CondicionPagoCompra;
  cuenta_origen_id?: string;
  monto_pagado?: number;
  vencimiento?: string;
}

export interface MovimientoStock {
  id: string;
  ingrediente_id: string;
  tipo: TipoMovimiento;
  cantidad: number;
  motivo: string;
  compra_id?: string;
  pedido_id?: string;
  empleado_id?: string;
  stock_anterior: number;
  stock_nuevo: number;
  created_at: string;
  ingrediente?: Ingrediente;
}

export interface CuentaDinero {
  id: string;
  nombre: string;
  tipo: TipoCuentaDinero;
  saldo: number;
  activa: boolean;
  created_at: string;
  /** Día al que corresponde el saldo. Solo lo usa la caja del día, que arranca en cero cada jornada. */
  saldo_fecha?: string;
}

export interface MovimientoFinanciero {
  id: string;
  fecha: string;
  tipo: TipoMovimientoFinanciero;
  origen: OrigenMovimientoFinanciero;
  cuenta_id?: string;
  cuenta_destino_id?: string;
  monto: number;
  descripcion: string;
  proveedor_id?: string;
  factura_proveedor_id?: string;
  compra_id?: string;
  pago_id?: string;
  metodo_pago?: MetodoPago;
  created_at: string;
  creado_por?: string;
}

export interface FacturaProveedor {
  id: string;
  proveedor_id: string;
  compra_id?: string;
  numero: string;
  fecha: string;
  vencimiento: string;
  total: number;
  pagado: number;
  recargo_por_vencimiento: number;
  estado: EstadoFacturaProveedor;
  observaciones?: string;
  created_at: string;
}

export interface PagoProveedor {
  id: string;
  proveedor_id: string;
  factura_id?: string;
  cuenta_origen_id: string;
  fecha: string;
  metodo_pago: MetodoPago;
  monto: number;
  observaciones: string;
  created_at: string;
  creado_por?: string;
}

export type PageId =
  | 'cuenta_corriente'
  | 'facturas'
  | 'dashboard'
  | 'mesas'
  | 'pedidos'
  | 'pedidos_delivery'
  | 'cocina'
  | 'caja'
  | 'caja_dia'
  | 'caja_arqueos'
  | 'cobros'
  | 'ventas'
  | 'productos'
  | 'combos'
  | 'cartas'
  | 'lista_precios'
  | 'diferentes_listas'
  | 'stock'
  | 'stock_insumos'
  | 'stock_consumos'
  | 'stock_produccion'
  | 'proveedores'
  | 'gastos'
  | 'gastos_pagos'
  | 'gastos_traspasos'
  | 'gastos_reloj'
  | 'costos'
  | 'reportes'
  | 'usuarios'
  | 'configuracion';
