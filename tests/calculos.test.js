import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../js/calculos.js';
import { crearEjemplo } from '../js/ejemplo.js';

const AHORA = new Date(2026, 11, 25, 18, 0).getTime();
const producto = (cambios = {}) => ({
  id: 1, nombre: 'Leche', unidad: 'und', precio: 410, costo: 340, stock: 10, minimo: null,
  creado: AHORA - 40 * c.DIA, activo: true, ...cambios });
const linea = (cambios = {}) => ({
  producto: 1, nombre: 'Leche', unidad: 'und', cantidad: 2, precio: 410, costo: 340, total: 820, ...cambios });
const venta = (cambios = {}) => ({
  id: 1, fecha: AHORA, medio: 'Efectivo', anulada: false, lineas: [linea()], ...cambios });

test('lee montos con punto o coma y rechaza lo demás', () => {
  assert.equal(c.aCentimos('4,50'), 450);
  assert.equal(c.aCentimos(' 4.5 '), 450);
  assert.equal(c.aCentimos('1.15'), 115);
  assert.equal(c.aCentimos('0'), 0);
  for (const malo of ['', 'abc', '-3', '1.2.3', '.', '1e3', null]) assert.equal(c.aCentimos(malo), null);
});

test('escribe soles', () => {
  assert.equal(c.soles(450), 'S/ 4.50');
  assert.equal(c.soles(123456789), 'S/ 1,234,567.89');
  assert.equal(c.soles(-5), '-S/ 0.05');
});

test('el resumen ignora ventas anuladas y de otros días', () => {
  const r = c.resumen([
    venta(), venta({ medio: 'Yape o Plin' }), venta({ anulada: true }), venta({ fecha: AHORA - 2 * c.DIA }),
  ], c.inicioPeriodo(AHORA, 1));
  assert.equal(r.numero, 2);
  assert.equal(r.vendido, 1640);
  assert.equal(r.ganancia, 280);
  assert.deepEqual(r.porMedio, { Efectivo: 820, 'Yape o Plin': 820 });
});

test('lo vendido sin costo no cuenta como ganancia', () => {
  const r = c.resumen([venta({ lineas: [linea(), linea({ costo: null })] })], 0);
  assert.equal(r.ganancia, 140);
  assert.equal(r.sinCosto, 820);
});

test('avisa cuando alcanza para menos de 3 días y sugiere la compra', () => {
  // 150 en 30 días = 5 por día; quedan 10 = 2 días; para 7 días faltan 25
  const e = c.estadoStock(producto(), 150, AHORA);
  assert.deepEqual(e, { estado: 'poco', cobertura: 2, comprar: 25 });
  assert.equal(c.estadoStock(producto({ stock: 15 }), 150, AHORA).estado, 'bien');
});

test('sin una semana de historial no adivina, pero respeta el mínimo', () => {
  const nuevo = { creado: AHORA - 2 * c.DIA };
  assert.equal(c.estadoStock(producto(nuevo), 20, AHORA).estado, 'bien');
  assert.deepEqual(c.estadoStock(producto({ ...nuevo, minimo: 10 }), 20, AHORA),
    { estado: 'poco', cobertura: 1, comprar: null });
});

test('agotado y quieto', () => {
  assert.equal(c.estadoStock(producto({ stock: 0 }), 0, AHORA).estado, 'agotado');
  assert.equal(c.estadoStock(producto({ stock: -2 }), 30, AHORA).comprar, 7);
  assert.equal(c.estadoStock(producto(), 0, AHORA).estado, 'quieto');
  assert.equal(c.estadoStock(producto({ creado: AHORA - 10 * c.DIA }), 0, AHORA).estado, 'bien');
});

test('el CSV protege nombres raros y omite anuladas', () => {
  const csv = c.ventasACsv([
    venta({ lineas: [linea({ nombre: '=SUMA(1;2)' })] }), venta({ id: 2, anulada: true }),
  ]);
  const filas = csv.trim().split('\r\n');
  assert.equal(filas.length, 2);
  assert.equal(filas[1], `V1;25/12/2026;"'=SUMA(1;2)";2;4.10;Efectivo`);
});

test('el ejemplo es repetible, válido y muestra todos los estados', () => {
  const datos = crearEjemplo(AHORA);
  assert.deepEqual(datos, crearEjemplo(AHORA));
  c.validarCopia({ app: 'casera', version: 2, ...datos });
  assert.ok(datos.ventas.every((v) => v.fecha <= AHORA));
  const vendidos = c.cantidadesVendidas(datos.ventas, AHORA - 30 * c.DIA);
  const estados = new Set(datos.productos.map((p) => c.estadoStock(p, vendidos.get(p.id) ?? 0, AHORA).estado));
  assert.deepEqual([...estados].sort(), ['agotado', 'bien', 'poco', 'quieto']);
});

test('el ejemplo sirve también a medianoche', () => {
  const medianoche = new Date(2026, 11, 25, 0, 0, 1).getTime();
  assert.ok(crearEjemplo(medianoche).ventas.every((v) => v.fecha <= medianoche));
});

const pedido = (cambios = {}) => ({ id: 1, cliente: 'Ana', celular: null, direccion: '', nota: '', para: null,
  estado: 'pendiente', creado: AHORA, lineas: [linea()], ...cambios });

test('los pedidos se ordenan por hora de entrega y sin hora van al final', () => {
  const lista = [pedido({ id: 1 }), pedido({ id: 2, para: AHORA + 9 }), pedido({ id: 3, para: AHORA + 1 }),
    pedido({ id: 4, creado: AHORA - 5 })];
  assert.deepEqual(c.ordenarPedidos(lista).map((p) => p.id), [3, 2, 4, 1]);
});

test('solo los pedidos abiertos apartan stock', () => {
  const m = c.cantidadesApartadas(['pendiente', 'listo', 'entregado', 'cancelado'].map((estado) => pedido({ estado })));
  assert.equal(m.get(1), 4);
});

test('lo apartado cuenta para avisar y para comprar', () => {
  assert.equal(c.estadoStock(producto(), 30, AHORA, 8).estado, 'poco');
  assert.equal(c.estadoStock(producto(), 30, AHORA, 10).estado, 'agotado');
  assert.equal(c.estadoStock(producto(), 30, AHORA, 12).comprar, 9); // 7 de la semana + 2 prometidos que faltan
  assert.equal(c.estadoStock(producto(), 0, AHORA, 12).comprar, 2);
});

test('celulares peruanos', () => {
  assert.equal(c.celular('987 000 111'), '51987000111');
  assert.equal(c.celular('+51 987-000-111'), '51987000111');
  for (const malo of ['12345', '084 240000', '9870001112', '']) assert.equal(c.celular(malo), null);
});

test('acepta copias antiguas sin pedidos', () => {
  const vieja = { app: 'casera', version: 1, productos: [producto()], ventas: [venta()], movimientos: [] };
  assert.deepEqual(c.validarCopia(vieja).pedidos, []);
  const nueva = { ...vieja, version: 2 };
  assert.throws(() => c.validarCopia(nueva));
  assert.ok(c.validarCopia({ ...nueva, pedidos: [pedido()] }));
  assert.throws(() => c.validarCopia({ ...nueva, pedidos: [pedido({ estado: 'otro' })] }));
});

test('rechaza copias dañadas', () => {
  const buena = () => ({ app: 'casera', version: 1, productos: [producto()], ventas: [venta()], movimientos: [] });
  assert.ok(c.validarCopia(buena()));
  const casos = [
    null, {}, { ...buena(), app: 'otra' }, { ...buena(), ventas: undefined },
    { ...buena(), productos: [producto({ precio: '410' })] },
    { ...buena(), productos: [producto(), producto()] },
    { ...buena(), ventas: [venta({ lineas: [linea({ producto: 99 })] })] },
    { ...buena(), ventas: [venta({ lineas: [linea({ cantidad: -1 })] })] },
  ];
  for (const copia of casos) assert.throws(() => c.validarCopia(copia));
});
