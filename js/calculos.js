// Cálculos del negocio. Aquí no se toca la pantalla ni la base de datos,
// así se pueden probar solos con `npm test`.
// El dinero se guarda en céntimos enteros para no arrastrar errores de decimales.

export const DIA = 24 * 60 * 60 * 1000;
export const DIAS_PROMEDIO = 30; // cuántos días atrás se mira para el promedio de venta
export const DIAS_MINIMOS = 7;   // con menos historial, el promedio engaña
export const DIAS_AVISO = 3;     // alcanza para menos de esto: se está acabando
export const DIAS_COMPRA = 7;    // la compra sugerida cubre estos días
export const DIAS_QUIETO = 60;   // alcanza para más de esto: casi no rota

/** "4,50" o "4.5" -> 4.5. Devuelve null si no es un número válido o es negativo. */
export function aNumero(texto) {
  const limpio = String(texto ?? '').trim().replace(',', '.');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(limpio)) return null;
  const n = Number(limpio);
  return Number.isFinite(n) && n < 1e7 ? n : null;
}

export function aCentimos(texto) {
  const n = aNumero(texto);
  return n === null ? null : Math.round(n * 100);
}

export function soles(centimos) {
  const signo = centimos < 0 ? '-' : '';
  const [entero, decimal] = (Math.abs(centimos) / 100).toFixed(2).split('.');
  return `${signo}S/ ${entero.replace(/\B(?=(\d{3})+$)/g, ',')}.${decimal}`;
}

/** Tres decimales alcanzan para gramos y evitan restos como 0.30000000000000004. */
export const redondear = (n) => Math.round(n * 1000) / 1000;

export const totalLinea = (precio, cantidad) => Math.round(precio * cantidad);
export const totalCarrito = (lineas) => lineas.reduce((suma, l) => suma + l.total, 0);

export function inicioDelDia(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Inicio del periodo de `dias` días que termina hoy (1 = solo hoy). */
export function inicioPeriodo(ahora, dias) {
  const d = new Date(ahora);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - dias + 1).getTime();
}

export function resumen(ventas, desde) {
  const r = { vendido: 0, ganancia: 0, sinCosto: 0, numero: 0, porMedio: {} };
  for (const v of ventas) {
    if (v.anulada || v.fecha < desde) continue;
    r.numero += 1;
    for (const l of v.lineas) {
      r.vendido += l.total;
      r.porMedio[v.medio] = (r.porMedio[v.medio] ?? 0) + l.total;
      // Sin costo no se puede saber la ganancia: se avisa en vez de inventarla
      if (l.costo === null) r.sinCosto += l.total;
      else r.ganancia += l.total - totalLinea(l.costo, l.cantidad);
    }
  }
  return r;
}

export function cantidadesVendidas(ventas, desde) {
  const mapa = new Map();
  for (const v of ventas) {
    if (v.anulada || v.fecha < desde) continue;
    for (const l of v.lineas) mapa.set(l.producto, redondear((mapa.get(l.producto) ?? 0) + l.cantidad));
  }
  return mapa;
}

/** Decide cómo está el stock de un producto y cuánto convendría comprar. */
export function estadoStock(producto, vendido, ahora) {
  const dias = Math.min(DIAS_PROMEDIO, Math.max(1, (ahora - producto.creado) / DIA));
  const promedio = vendido / dias;
  const hayHistorial = dias >= DIAS_MINIMOS;
  const cobertura = promedio > 0 ? Math.max(0, producto.stock) / promedio : null;

  let estado = 'bien';
  if (producto.stock <= 0) estado = 'agotado';
  else if (producto.minimo !== null && producto.stock <= producto.minimo) estado = 'poco';
  else if (hayHistorial && cobertura !== null && cobertura < DIAS_AVISO) estado = 'poco';
  else if (dias >= DIAS_PROMEDIO && (cobertura === null || cobertura > DIAS_QUIETO)) estado = 'quieto';

  let comprar = null;
  if ((estado === 'agotado' || estado === 'poco') && hayHistorial && promedio > 0) {
    comprar = Math.max(1, Math.ceil(promedio * DIAS_COMPRA - Math.max(0, producto.stock)));
  }
  return { estado, cobertura, comprar };
}

const dosCifras = (n) => String(n).padStart(2, '0');

/** Ventas en CSV, con columnas que entiende el proyecto consolidador-ventas. */
export function ventasACsv(ventas) {
  const celda = (valor) => {
    let t = String(valor);
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // que Excel no lo tome como fórmula
    return /[;"\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
  };
  const filas = [['Comprobante', 'Fecha', 'Producto', 'Cantidad', 'Precio', 'Medio de pago']];
  for (const v of ventas) {
    if (v.anulada) continue;
    const d = new Date(v.fecha);
    const fecha = `${dosCifras(d.getDate())}/${dosCifras(d.getMonth() + 1)}/${d.getFullYear()}`;
    for (const l of v.lineas) {
      filas.push([`V${v.id}`, fecha, l.nombre, l.cantidad, (l.precio / 100).toFixed(2), v.medio]);
    }
  }
  return '\uFEFF' + filas.map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n';
}

export const MEDIOS = ['Efectivo', 'Yape o Plin', 'Tarjeta'];

/** Revisa una copia antes de reemplazar los datos. Lanza un error si no sirve. */
export function validarCopia(copia) {
  const falla = (que) => { throw new Error(`La copia está dañada: ${que}.`); };
  if (copia?.app !== 'casera' || copia.version !== 1) throw new Error('Ese archivo no es una copia de Casera.');
  for (const t of ['productos', 'ventas', 'movimientos']) if (!Array.isArray(copia[t])) falla(`faltan los ${t}`);
  const num = Number.isFinite;
  const entero = (n) => Number.isInteger(n) && n >= 0;
  const id = (n) => Number.isInteger(n) && n > 0;
  const unicos = (lista) => new Set(lista.map((x) => x.id)).size === lista.length;
  for (const p of copia.productos) {
    if (!id(p?.id) || typeof p.nombre !== 'string' || !p.nombre || !['und', 'kg'].includes(p.unidad)
      || !entero(p.precio) || !(p.costo === null || entero(p.costo)) || !num(p.stock)
      || !(p.minimo === null || num(p.minimo)) || !num(p.creado) || typeof p.activo !== 'boolean') falla('hay un producto incompleto');
  }
  const conocidos = new Set(copia.productos.map((p) => p.id));
  for (const v of copia.ventas) {
    if (!id(v?.id) || !num(v.fecha) || !MEDIOS.includes(v.medio) || typeof v.anulada !== 'boolean'
      || !Array.isArray(v.lineas) || !v.lineas.length) falla('hay una venta incompleta');
    for (const l of v.lineas) {
      if (!conocidos.has(l?.producto) || typeof l.nombre !== 'string' || !['und', 'kg'].includes(l.unidad)
        || !num(l.cantidad) || l.cantidad <= 0 || !entero(l.precio) || !entero(l.total)
        || !(l.costo === null || entero(l.costo))) falla('hay una venta incompleta');
    }
  }
  for (const m of copia.movimientos) {
    if (!id(m?.id) || !conocidos.has(m.producto) || !num(m.fecha) || !num(m.cantidad)
      || !['entrada', 'conteo'].includes(m.tipo)) falla('hay un movimiento incompleto');
  }
  if (![copia.productos, copia.ventas, copia.movimientos].every(unicos)) falla('hay registros repetidos');
  return copia;
}
