// Base de datos en el celular (IndexedDB).
// Cada operación que toca el stock usa una sola transacción: o se guarda todo o nada.
import { redondear } from './calculos.js';

const TABLAS = ['productos', 'ventas', 'movimientos'];
let conexion;

function abrir() {
  conexion ??= new Promise((ok, mal) => {
    const pedido = indexedDB.open('casera', 1);
    pedido.onupgradeneeded = () => {
      for (const t of TABLAS) pedido.result.createObjectStore(t, { keyPath: 'id', autoIncrement: true });
    };
    pedido.onsuccess = () => ok(pedido.result);
    pedido.onerror = () => mal(pedido.error);
  });
  return conexion;
}

const esperar = (pedido) => new Promise((ok, mal) => {
  pedido.onsuccess = () => ok(pedido.result);
  pedido.onerror = () => mal(pedido.error);
});

async function transaccion(tablas, modo, trabajo) {
  const tx = (await abrir()).transaction(tablas, modo);
  const fin = new Promise((ok, mal) => {
    tx.oncomplete = ok;
    tx.onabort = () => mal(tx.error ?? new Error('No se pudo guardar.'));
  });
  fin.catch(() => {});
  let resultado;
  try {
    resultado = await trabajo((t) => tx.objectStore(t));
  } catch (error) {
    try { tx.abort(); } catch { /* ya se había cancelado sola */ }
    throw error;
  }
  await fin;
  return resultado;
}

export const leerTodo = () => transaccion(TABLAS, 'readonly', async (tabla) => {
  const [productos, ventas, movimientos] = await Promise.all(TABLAS.map((t) => esperar(tabla(t).getAll())));
  return { productos, ventas, movimientos };
});

async function moverStock(tabla, id, cantidad) {
  const p = await esperar(tabla('productos').get(id));
  if (!p) throw new Error('Ese producto ya no existe.');
  p.stock = redondear(p.stock + cantidad);
  await esperar(tabla('productos').put(p));
}

export const crearProducto = (datos, stock) =>
  transaccion(['productos', 'movimientos'], 'readwrite', async (tabla) => {
    const ahora = Date.now();
    const id = await esperar(tabla('productos').add({ ...datos, stock, creado: ahora, activo: true }));
    if (stock) await esperar(tabla('movimientos').add({ producto: id, tipo: 'entrada', cantidad: stock, fecha: ahora }));
    return id;
  });

/** Cambia los datos del producto. El stock no pasa por aquí, para no pisar ventas. */
export const editarProducto = (id, cambios) => transaccion(['productos'], 'readwrite', async (tabla) => {
  const p = await esperar(tabla('productos').get(id));
  await esperar(tabla('productos').put({ ...p, ...cambios, id, stock: p.stock }));
});

export const recibir = (id, cantidad, costo) =>
  transaccion(['productos', 'movimientos'], 'readwrite', async (tabla) => {
    await moverStock(tabla, id, cantidad);
    if (costo !== null) {
      const p = await esperar(tabla('productos').get(id));
      await esperar(tabla('productos').put({ ...p, costo }));
    }
    await esperar(tabla('movimientos').add({ producto: id, tipo: 'entrada', cantidad, fecha: Date.now() }));
  });

export const contar = (id, real) =>
  transaccion(['productos', 'movimientos'], 'readwrite', async (tabla) => {
    const p = await esperar(tabla('productos').get(id));
    const cantidad = redondear(real - p.stock);
    if (!cantidad) return;
    await moverStock(tabla, id, cantidad);
    await esperar(tabla('movimientos').add({ producto: id, tipo: 'conteo', cantidad, fecha: Date.now() }));
  });

export const vender = (lineas, medio) =>
  transaccion(['productos', 'ventas'], 'readwrite', async (tabla) => {
    for (const l of lineas) await moverStock(tabla, l.producto, -l.cantidad);
    return esperar(tabla('ventas').add({ fecha: Date.now(), medio, lineas, anulada: false }));
  });

export const anular = (id) => transaccion(['productos', 'ventas'], 'readwrite', async (tabla) => {
  const venta = await esperar(tabla('ventas').get(id));
  if (!venta || venta.anulada) return; // tocar dos veces no devuelve el stock dos veces
  for (const l of venta.lineas) await moverStock(tabla, l.producto, l.cantidad);
  await esperar(tabla('ventas').put({ ...venta, anulada: true }));
});

export const reemplazarTodo = (datos) => transaccion(TABLAS, 'readwrite', async (tabla) => {
  for (const t of TABLAS) {
    await esperar(tabla(t).clear());
    for (const fila of datos[t]) await esperar(tabla(t).add(fila));
  }
});
