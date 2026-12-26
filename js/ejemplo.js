// Datos inventados para probar la app sin registrar nada propio.
import { DIA, MEDIOS, inicioDelDia, redondear, totalLinea } from './calculos.js';

// nombre, unidad, precio y costo en céntimos, venta por día, días de stock que quedan
const CATALOGO = [
  ['Arroz superior', 'kg', 480, 395, 6, 9],
  ['Azúcar rubia', 'kg', 420, 345, 4, 2],
  ['Aceite vegetal 1 L', 'und', 980, 790, 3, 12],
  ['Leche evaporada', 'und', 410, 340, 8, 1.6],
  ['Huevos', 'kg', 850, 690, 2.5, 6],
  ['Pan chuta', 'und', 500, 380, 5, 0],
  ['Papa huayro', 'kg', 350, 230, 7, 5],
  ['Queso fresco', 'kg', 2200, 1700, 0.8, 7],
  ['Fideos tallarín 500 g', 'und', 350, 270, 5, 14],
  ['Atún en lata', 'und', 620, 480, 3, 2.4],
  ['Agua 625 ml', 'und', 150, 90, 9, 11],
  ['Gaseosa 1.5 L', 'und', 750, 600, 4, 8],
  ['Papel higiénico x2', 'und', 320, 230, 3, 20],
  ['Detergente 750 g', 'und', 890, 700, 1.5, 16],
  ['Velas x4', 'und', 300, 190, 0, 0],
  ['Café molido 200 g', 'und', 1650, 1250, 0.7, 10],
];

function azarFijo(semilla) { // siempre da la misma secuencia
  let s = semilla;
  return () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
}

export function crearEjemplo(ahora) {
  const azar = azarFijo(84);
  const hoy = inicioDelDia(ahora);
  const creado = hoy - 45 * DIA;
  const productos = CATALOGO.map(([nombre, unidad, precio, costo, ritmo, quedan], i) => ({
    id: i + 1, nombre, unidad, precio, costo, minimo: null, creado, activo: true,
    stock: nombre === 'Velas x4' ? 18 : Math.round(ritmo * quedan),
  }));
  const ventas = [];
  for (let d = 44; d >= 0; d -= 1) {
    const porHacer = [];
    CATALOGO.forEach(([, unidad, , , ritmo], i) => {
      let falta = ritmo * (0.7 + azar() * 0.6);
      while (falta > 0.25) {
        const cantidad = unidad === 'kg' ? [0.25, 0.5, 1, 1.5][Math.floor(azar() * 4)] : 1 + Math.floor(azar() * 2);
        if (unidad === 'und' && falta < 0.5 && azar() > falta) break;
        porHacer.push([productos[i], cantidad]);
        falta -= cantidad;
      }
    });
    porHacer.sort(() => azar() - 0.5);
    const delDia = [];
    while (porHacer.length) {
      const lineas = new Map();
      for (const [p, cantidad] of porHacer.splice(0, 1 + Math.floor(azar() * 3))) {
        const suma = redondear((lineas.get(p.id)?.cantidad ?? 0) + cantidad);
        lineas.set(p.id, { producto: p.id, nombre: p.nombre, unidad: p.unidad, cantidad: suma,
          precio: p.precio, costo: p.costo, total: totalLinea(p.precio, suma) });
      }
      const abre = hoy - d * DIA + 7 * 3600e3;
      const cierra = d === 0 ? Math.max(hoy, ahora) : abre + 14 * 3600e3;
      const desde = d === 0 ? Math.min(abre, cierra) : abre;
      delDia.push({ fecha: Math.round(desde + azar() * (cierra - desde)),
        medio: MEDIOS[azar() < 0.55 ? 0 : azar() < 0.9 ? 1 : 2], lineas: [...lineas.values()], anulada: false });
    }
    ventas.push(...delDia.sort((a, b) => a.fecha - b.fecha));
  }
  ventas.forEach((v, i) => { v.id = i + 1; });
  const pedido = (id, cliente, horas, estado, pares, extra = {}) => ({
    id, cliente, celular: null, direccion: '', nota: '', estado, creado: ahora - 3600e3 * (5 - id),
    para: horas === null ? null : Math.ceil(ahora / 1800e3) * 1800e3 + horas * 3600e3, ...extra,
    lineas: pares.map(([n, cantidad]) => {
      const p = productos[n];
      return { producto: p.id, nombre: p.nombre, unidad: p.unidad, cantidad, precio: p.precio, costo: p.costo,
        total: totalLinea(p.precio, cantidad) };
    }) });
  const pedidos = [
    pedido(1, 'Sra. Nélida', 2, 'pendiente', [[0, 5], [2, 2], [9, 3]], { direccion: 'Calle Recoleta, puerta verde' }),
    pedido(2, 'Comedor San Blas', 26, 'pendiente', [[6, 10], [4, 3]], { nota: 'Papa mediana' }),
    pedido(3, 'Wilber', 1, 'listo', [[11, 4], [10, 6]]),
  ];
  return { productos, ventas, movimientos: [], pedidos };
}
