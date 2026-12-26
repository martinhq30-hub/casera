import * as db from './db.js';
import { DIA, DIAS_PROMEDIO, MEDIOS, aCentimos, aNumero, abierto, cantidadesApartadas, cantidadesVendidas, celular, estadoStock,
  inicioDelDia, inicioPeriodo, ordenarPedidos,
  redondear, resumen, soles, totalCarrito, totalLinea, validarCopia, ventasACsv } from './calculos.js';
import { crearEjemplo } from './ejemplo.js';

const $ = (selector) => document.querySelector(selector);
const esc = (texto) => String(texto).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const TITULOS = { vender: 'Vender', pedidos: 'Pedidos', stock: 'Stock', comprar: 'Qué comprar', cuentas: 'Cuentas' };

const app = { datos: { productos: [], ventas: [], movimientos: [], pedidos: [] }, vista: 'vender', busca: '', dias: 1, estados: new Map(), vendidos: new Map(), apartados: new Map() };
const carrito = new Map(); // id del producto -> línea de venta

// ---------- Ayudas ----------
const producto = (id) => app.datos.productos.find((p) => p.id === id);
const activos = () => app.datos.productos.filter((p) => p.activo);
const sinTildes = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const cantidad = (n, unidad) => `${String(redondear(n))} ${unidad === 'kg' ? 'kg' : 'und'}`;
const esDemo = () => localStorage.getItem('demo') === '1';

async function cargar() {
  app.datos = await db.leerTodo();
  const ahora = Date.now();
  app.vendidos = cantidadesVendidas(app.datos.ventas, ahora - DIAS_PROMEDIO * DIA);
  app.apartados = cantidadesApartadas(app.datos.pedidos);
  app.estados = new Map(app.datos.productos.map((p) => [p.id, estadoStock(p, app.vendidos.get(p.id) ?? 0, ahora, app.apartados.get(p.id) ?? 0)]));
  pintar();
}

let relojAviso;
function avisar(texto, boton) {
  clearTimeout(relojAviso);
  $('#aviso').innerHTML = `<div><span>${esc(texto)}</span>${boton ? `<button data-a="${boton.a}" data-id="${boton.id}">${boton.texto}</button>` : ''}</div>`;
  relojAviso = setTimeout(() => { $('#aviso').innerHTML = ''; }, boton ? 8000 : 4000);
}

function abrirHoja(titulo, contenido) {
  $('#hoja').innerHTML = `<div class="hoja"><div class="cabeza"><h2 id="hoja-titulo" tabindex="-1">${esc(titulo)}</h2><button data-a="cerrar">Cerrar</button></div>${contenido}</div>`;
  if (!$('#hoja').open) $('#hoja').showModal();
  ($('#hoja [autofocus]') ?? $('#hoja-titulo')).focus();
}
const cerrarHoja = () => $('#hoja').close();

function descargar(nombre, contenido, tipo) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const enlace = Object.assign(document.createElement('a'), { href: url, download: nombre });
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const hoyTexto = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };

// ---------- Vistas ----------
function pintar() {
  $('#titulo').textContent = TITULOS[app.vista];
  $('#accion').innerHTML = app.vista === 'stock' && activos().length ? '<button class="boton" data-a="nuevo">Agregar producto</button>' : '';
  for (const b of document.querySelectorAll('nav button')) {
    if (b.dataset.v === app.vista) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  const porEntregar = app.datos.pedidos.filter(abierto).length;
  $('#n-pedidos').hidden = !porEntregar;
  $('#n-pedidos').textContent = porEntregar;
  const demo = esDemo() ? '<div class="demo"><span>Datos de ejemplo</span><button data-a="borrar-demo">Empezar con lo mío</button></div>' : '';
  $('#vista').innerHTML = demo + ({ vender: verVender, pedidos: verPedidos, stock: verStock, comprar: verComprar, cuentas: verCuentas })[app.vista]();
  pintarLista();
  pintarCaja();
}

const buscador = () => `<div class="buscar"><input type="search" id="busca" aria-label="Buscar producto" placeholder="Buscar producto" value="${esc(app.busca)}" autocomplete="off" enterkeyhint="search"></div><div id="resultados"></div>`;

const vacio = () => `<div class="vacio"><h2>Pon tus productos en el estante</h2>
  <p>Escribe el nombre, el precio y cuánto tienes. Después solo tocas cada producto para venderlo y Casera descuenta el stock.</p>
  <button class="boton" data-a="nuevo">Agregar mi primer producto</button>
  <button class="boton claro" data-a="demo">Probar con datos de ejemplo</button>
  <button class="boton claro" data-a="restaurar">Recuperar una copia</button></div>`;

const verVender = () => (activos().length ? buscador() : vacio());
const verStock = verVender;

function pintarLista() {
  const caja = $('#resultados');
  if (!caja) return;
  const busca = sinTildes(app.busca.trim());
  const lista = activos().filter((p) => sinTildes(p.nombre).includes(busca));
  if (!lista.length) {
    caja.innerHTML = `<div class="vacio"><p>No hay ningún producto que se llame «${esc(app.busca.trim())}».</p><button class="boton" data-a="nuevo">Agregarlo</button></div>`;
    return;
  }
  if (app.vista === 'vender') {
    // Lo que más sale va primero
    lista.sort((a, b) => (app.vendidos.get(b.id) ?? 0) - (app.vendidos.get(a.id) ?? 0) || a.nombre.localeCompare(b.nombre, 'es'));
    caja.innerHTML = `<ul class="estante">${lista.map(etiqueta).join('')}</ul>`;
  } else {
    lista.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    caja.innerHTML = `<div class="hojaancha"><ul class="lista">${lista.map((p) => `<li><button class="fila" data-a="producto" data-id="${p.id}">
      <span><b>${esc(p.nombre)}</b><br><small>${soles(p.precio)}${p.unidad === 'kg' ? ' el kilo' : ''}</small></span>
      <span class="dato">${cantidad(p.stock, p.unidad)}${marca(p)}</span></button></li>`).join('')}</ul></div>`;
  }
}

function marca(p) {
  const { estado } = app.estados.get(p.id);
  if (p.stock < 0) return '<br><small class="marca agotado">Revisa el conteo</small>';
  if (estado === 'agotado') return `<br><small class="marca agotado">${p.stock > 0 ? 'Todo apartado' : 'Agotado'}</small>`;
  if (estado === 'poco') return '<br><small class="marca">Se acaba</small>';
  return '';
}

function etiqueta(p) {
  const { estado } = app.estados.get(p.id);
  const lleva = carrito.get(p.id);
  return `<li><button class="etiqueta ${estado}" data-a="tocar" data-id="${p.id}">
    <span class="nombre">${esc(p.nombre)}</span>
    <span class="precio">${soles(p.precio)}${p.unidad === 'kg' ? ' <small>/kg</small>' : ''}</span>
    <span class="queda">${p.stock <= 0 ? 'Agotado' : estado === 'agotado' ? 'Todo apartado' : `Quedan ${cantidad(p.stock - (app.apartados.get(p.id) ?? 0), p.unidad)}`}</span>
    ${lleva ? `<span class="lleva" aria-label="En la venta: ${cantidad(lleva.cantidad, p.unidad)}">${redondear(lleva.cantidad)}</span>` : ''}</button></li>`;
}

function pintarCaja() {
  const caja = $('#caja');
  caja.hidden = app.vista !== 'vender' || !carrito.size;
  if (caja.hidden) { caja.innerHTML = ''; return; }
  const lineas = [...carrito.values()];
  caja.innerHTML = `<button data-a="cobrar"><span>${lineas.length === 1 ? '1 producto' : `${lineas.length} productos`}</span><span>Cobrar ${soles(totalCarrito(lineas))}</span></button>`;
}

function verComprar() {
  if (!activos().length) return vacio();
  const grupo = (estado) => activos().filter((p) => app.estados.get(p.id).estado === estado);
  const filas = (lista, dato) => `<ul class="lista">${lista.map((p) => {
    const e = app.estados.get(p.id);
    return `<li><button class="fila" data-a="producto" data-id="${p.id}"><span><b>${esc(p.nombre)}</b><br><small>${dato(p, e)}</small></span>
      <span class="dato">${e.comprar ? `Compra ${cantidad(e.comprar, p.unidad)}` : ''}</span></button></li>`;
  }).join('')}</ul>`;
  const [agotado, poco, quieto] = ['agotado', 'poco', 'quieto'].map(grupo);
  poco.sort((a, b) => (app.estados.get(a.id).cobertura ?? 0) - (app.estados.get(b.id).cobertura ?? 0));
  const alcanza = (e) => {
    if (e.cobertura === null) return '';
    const d = Math.floor(e.cobertura);
    return d < 1 ? ', alcanza para menos de 1 día' : `, alcanza para ${d} ${d === 1 ? 'día' : 'días'}`;
  };
  let html = '<div class="hojaancha">';
  if (!agotado.length && !poco.length) html += '<h2>Nada por acabarse</h2><p class="nota">Cuando a un producto le quede para menos de 3 días, saldrá aquí.</p>';
  else html += '<p class="nota">La cantidad sugerida cubre una semana, según lo que vendiste en los últimos 30 días.</p><button class="boton ancho" data-a="enviar-lista">Compartir lista de compras</button>';
  if (agotado.length) html += `<h2>Agotados</h2>${filas(agotado, (p) => (p.stock > 0 ? `Los ${cantidad(p.stock, p.unidad)} están en pedidos` : 'Ya no queda'))}`;
  if (poco.length) html += `<h2>Se están acabando</h2>${filas(poco, (p, e) => `Quedan ${cantidad(p.stock - (app.apartados.get(p.id) ?? 0), p.unidad)}${alcanza(e)}`)}`;
  if (quieto.length) html += `<h2>Casi no se venden</h2><p class="nota">Tienes plata parada aquí. Piensa en bajar el precio o no volver a pedirlos.</p>${filas(quieto, (p) => `Quedan ${cantidad(p.stock, p.unidad)}${p.costo ? `, ${soles(totalLinea(p.costo, p.stock))} invertidos` : ''}`)}`;
  return `${html}</div>`;
}

const TOTAL = (pedido) => soles(totalCarrito(pedido.lineas));

function cuando(ms) {
  const dias = Math.round((inicioDelDia(ms) - inicioDelDia(Date.now())) / DIA);
  const hora = new Intl.DateTimeFormat('es-PE', { timeStyle: 'short' }).format(ms);
  if (dias === 0) return `Hoy, ${hora}`;
  if (dias === 1) return `Mañana, ${hora}`;
  return `${new Intl.DateTimeFormat('es-PE', { weekday: 'short', day: 'numeric', month: 'short' }).format(ms)}, ${hora}`;
}

function verPedidos() {
  const todos = app.datos.pedidos;
  if (!todos.length) {
    return `<div class="vacio"><h2>Anota lo que te encargan</h2><p>Junta los productos en Vender, toca Cobrar y elige «Guardar como pedido». Aquí los verás ordenados por hora de entrega.</p>
      <button class="boton" data-a="ir" data-v="vender">Armar un pedido</button></div>`;
  }
  const filas = (lista) => `<ul class="lista">${lista.map((p) => `<li><button class="fila" data-a="pedido" data-id="${p.id}">
    <span><b>${esc(p.cliente)}</b><br><small>${p.para === null ? 'Sin hora' : cuando(p.para)}${p.direccion ? ', a domicilio' : ''}</small>
      ${abierto(p) && p.para !== null && p.para < Date.now() ? '<br><small class="marca agotado">Atrasado</small>' : ''}${p.estado === 'cancelado' ? '<br><small>Cancelado</small>' : ''}</span>
    <span class="dato">${TOTAL(p)}<br><small>${p.lineas.length === 1 ? '1 producto' : `${p.lineas.length} productos`}</small></span></button></li>`).join('')}</ul>`;
  const grupo = (estado) => ordenarPedidos(todos.filter((p) => p.estado === estado));
  const [pendiente, listo] = ['pendiente', 'listo'].map(grupo);
  const cerrados = todos.filter((p) => !abierto(p)).sort((a, b) => b.id - a.id).slice(0, 20);
  return `<div class="hojaancha">
    ${!pendiente.length && !listo.length ? '<h2>No tienes pedidos por entregar</h2>' : ''}
    ${pendiente.length ? `<h2>Por preparar</h2>${filas(pendiente)}` : ''}
    ${listo.length ? `<h2>Listos para entregar</h2>${filas(listo)}` : ''}
    ${cerrados.length ? `<h2>Ya cerrados</h2>${filas(cerrados)}` : ''}</div>`;
}

function verCuentas() {
  const desde = inicioPeriodo(Date.now(), app.dias);
  const r = resumen(app.datos.ventas, desde);
  const ventas = app.datos.ventas.filter((v) => v.fecha >= desde).sort((a, b) => b.fecha - a.fecha);
  const hora = new Intl.DateTimeFormat('es-PE', app.dias === 1 ? { timeStyle: 'short' } : { dateStyle: 'short', timeStyle: 'short' });
  const copia = Number(localStorage.getItem('copia'));
  return `<div class="hojaancha">
    <div class="opciones" role="group" aria-label="Periodo">${[[1, 'Hoy'], [7, '7 días'], [30, '30 días']].map(([d, t]) => `<button data-a="periodo" data-d="${d}" aria-pressed="${app.dias === d}">${t}</button>`).join('')}</div>
    <dl class="tira"><div><dt>Vendiste</dt><dd>${soles(r.vendido)}</dd></div>
      ${MEDIOS.filter((m) => r.porMedio[m]).map((m) => `<div class="sub"><dt>${m}</dt><dd>${soles(r.porMedio[m])}</dd></div>`).join('')}
      <div><dt>La mercadería te costó</dt><dd>${soles(r.vendido - r.sinCosto - r.ganancia)}</dd></div>
      <div class="total"><dt>Te quedó</dt><dd>${soles(r.ganancia)}</dd></div></dl>
    <p class="nota">Antes de descontar alquiler, luz y otros gastos.</p>
    ${r.sinCosto ? `<p class="nota">No incluye ${soles(r.sinCosto)} de productos vendidos sin costo registrado. Ponles el costo en Stock.</p>` : ''}
    <h2>${r.numero === 1 ? '1 venta' : `${r.numero} ventas`}</h2>
    ${ventas.length ? `<ul class="lista">${ventas.slice(0, 50).map((v) => `<li><details class="${v.anulada ? 'anulada' : ''}"><summary class="fila">
      <span><b>${v.lineas.map((l) => esc(l.nombre)).join(', ')}</b><br><small>${hora.format(v.fecha)}, ${v.medio}${v.anulada ? ', anulada' : ''}</small></span>
      <span class="dato">${soles(totalCarrito(v.lineas))}</span></summary><div class="detalle">
      ${v.lineas.map((l) => `<p><span>${cantidad(l.cantidad, l.unidad)} de ${esc(l.nombre)}</span><span>${soles(l.total)}</span></p>`).join('')}
      ${v.anulada ? '' : `<button class="boton claro" data-a="anular" data-id="${v.id}">Anular esta venta</button>`}</div></details></li>`).join('')}</ul>
      ${ventas.length > 50 ? '<p class="nota">Se muestran las últimas 50. El archivo para Excel las trae todas.</p>' : ''}` : '<p class="nota">Todavía no hay ventas en estos días.</p>'}
    <h2>Tus datos</h2>
    <p class="nota">Todo se guarda solo en este celular. Si lo pierdes o borras el navegador, se pierde. ${copia ? `Última copia: ${new Intl.DateTimeFormat('es-PE', { dateStyle: 'long' }).format(copia)}.` : 'Aún no has sacado ninguna copia.'}</p>
    <div class="botones"><button class="boton" data-a="copia">Guardar una copia</button><button class="boton claro" data-a="csv">Ventas para Excel</button><button class="boton claro" data-a="restaurar">Recuperar una copia</button></div></div>`;
}

// ---------- Hojas ----------
const campo = (nombre, rotulo, { valor = '', ayuda = '', extra = 'inputmode="decimal"' } = {}) =>
  `<div class="campo"><label for="f-${nombre}">${rotulo}</label><input id="f-${nombre}" name="${nombre}" value="${esc(valor)}" autocomplete="off" ${extra}>${ayuda ? `<small>${ayuda}</small>` : ''}</div>`;
const opciones = (nombre, lista, elegida) => `<div class="opciones">${lista.map(([valor, texto]) => `<label><input type="radio" name="${nombre}" value="${valor}" ${valor === elegida ? 'checked' : ''}><span>${texto}</span></label>`).join('')}</div>`;
const error = '<p class="error" role="alert"></p>';
const enSoles = (c) => (c === null || c === undefined ? '' : (c / 100).toFixed(2));

const camposProducto = (p) => `${campo('nombre', 'Nombre', { valor: p?.nombre ?? app.busca.trim(), extra: 'maxlength="60" autocapitalize="sentences"' })}
  <div class="campo"><span class="rotulo">Se vende por</span>${opciones('unidad', [['und', 'Unidad'], ['kg', 'Kilo']], p?.unidad ?? 'und')}</div>
  <div class="par">${campo('precio', 'Precio de venta (S/)', { valor: enSoles(p?.precio) })}${campo('costo', 'Lo que te cuesta (S/)', { valor: enSoles(p?.costo), ayuda: 'Opcional, para saber tu ganancia' })}</div>`;
const campoMinimo = (p) => campo('minimo', 'Avísame cuando queden', { valor: p?.minimo ?? '', ayuda: 'Opcional' });

function hojaNuevo() {
  abrirHoja('Agregar producto', `<form data-f="nuevo" novalidate>${camposProducto()}<div class="par">${campo('stock', 'Cuánto tienes ahora')}${campoMinimo()}</div>${error}<button class="boton ancho">Agregar producto</button></form>`);
  $('#f-nombre').focus();
}

function hojaProducto(id) {
  const p = producto(id);
  abrirHoja(p.nombre, `<p>Quedan <b>${cantidad(p.stock, p.unidad)}</b></p>
    <form data-f="recibir" data-id="${id}" novalidate><div class="par">${campo('llego', 'Llegó mercadería', { ayuda: p.unidad === 'kg' ? 'Kilos que se suman' : 'Unidades que se suman' })}${campo('costo-nuevo', 'Lo que costó (S/)', { valor: enSoles(p.costo), ayuda: p.unidad === 'kg' ? 'Por kilo' : 'Por unidad' })}</div>${error}<button class="boton ancho">Sumar al stock</button></form>
    <div><details class="mas"><summary>Corregir el conteo</summary><form data-f="contar" data-id="${id}" novalidate>${campo('real', 'Conté y en realidad hay')}${error}<button class="boton ancho">Guardar conteo</button></form></details>
    <details class="mas"><summary>Cambiar precio y datos</summary><form data-f="editar" data-id="${id}" novalidate>${camposProducto(p)}${campoMinimo(p)}${error}<button class="boton ancho">Guardar cambios</button></form></details>
    <details class="mas"><summary>Dejar de vender</summary><form data-f="retirar" data-id="${id}"><p>Sale del estante, pero sus ventas pasadas se conservan.</p><button class="boton peligro ancho">Retirar ${esc(p.nombre)}</button></form></details></div>`);
}

function hojaPeso(id) {
  const p = producto(id);
  const l = carrito.get(id);
  abrirHoja(p.nombre, `<p>${soles(p.precio)} el kilo. Quedan ${cantidad(p.stock, 'kg')}.</p><form data-f="peso" data-id="${id}" novalidate>
    <div class="par">${campo('kilos', 'Kilos', { valor: l?.cantidad ?? '' })}${campo('monto', 'O cuántos soles pide', { ayuda: 'Calcula el peso solo' })}</div>${error}
    <button class="boton ancho">${l ? 'Cambiar' : 'Agregar a la venta'}</button></form>`);
  $('#f-kilos').focus();
}

function hojaCobro() {
  if (!carrito.size) { cerrarHoja(); return; }
  const medio = $('#hoja input[name=medio]:checked')?.value ?? MEDIOS[0];
  const pago = $('#f-pago')?.value ?? '';
  const lineas = [...carrito.values()];
  const faltan = lineas.filter((l) => l.cantidad > producto(l.producto).stock);
  abrirHoja('Cobrar', `<ul class="lineas">${lineas.map((l) => `<li><b>${esc(l.nombre)}</b><span class="monto">${soles(l.total)}</span>
      <small>${soles(l.precio)}${l.unidad === 'kg' ? ' el kilo' : ''}</small><span class="pasos">${l.unidad === 'kg'
    ? `<button data-a="tocar" data-id="${l.producto}">${redondear(l.cantidad)} kg</button><button data-a="quitar" data-id="${l.producto}">Quitar</button>`
    : `<button data-a="menos" data-id="${l.producto}" aria-label="Quitar uno de ${esc(l.nombre)}">−</button><output>${l.cantidad}</output><button data-a="mas" data-id="${l.producto}" aria-label="Agregar uno de ${esc(l.nombre)}">+</button>`}</span></li>`).join('')}</ul>
    ${faltan.length ? `<p class="nota">Según tu stock no alcanza: ${faltan.map((l) => esc(l.nombre)).join(', ')}. Puedes vender igual y corregir el conteo después.</p>` : ''}
    <form data-f="cobrar" novalidate><div class="campo"><span class="rotulo">Paga con</span>${opciones('medio', MEDIOS.map((m) => [m, m]), medio)}</div>
    <div class="campo" id="campo-pago"><label for="f-pago">Te da (S/)</label><input id="f-pago" name="pago" inputmode="decimal" autocomplete="off" value="${esc(pago)}"><p class="vuelto" role="status"></p></div>
    ${error}<button class="boton ancho">Cobrar ${soles(totalCarrito(lineas))}</button></form>
    <button class="boton claro ancho" data-a="nuevo-pedido">Guardar como pedido</button>`);
  pintarVuelto();
}

function pintarVuelto() {
  const efectivo = $('#hoja input[name=medio]:checked')?.value === 'Efectivo';
  $('#campo-pago').hidden = !efectivo;
  const da = aCentimos($('#f-pago').value);
  const resto = da === null ? null : da - totalCarrito([...carrito.values()]);
  $('.vuelto').textContent = resto === null ? '' : resto >= 0 ? `Vuelto: ${soles(resto)}` : `Faltan ${soles(-resto)}`;
}

const paraCampo = (ms) => { // datetime-local espera la hora del celular, no la universal
  if (ms === null || ms === undefined) return '';
  const d = new Date(ms);
  return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const camposPedido = (p) => `${campo('cliente', 'Nombre del cliente', { valor: p?.cliente ?? '', extra: 'maxlength="60" autocapitalize="words"' })}
  ${campo('para', 'Para cuándo', { valor: paraCampo(p?.para), ayuda: 'Opcional', extra: 'type="datetime-local"' })}
  ${campo('celular', 'Celular', { valor: p?.celular?.slice(2) ?? '', ayuda: 'Opcional, para avisarle por WhatsApp', extra: 'type="tel"' })}
  ${campo('direccion', 'Dirección', { valor: p?.direccion ?? '', ayuda: 'Solo si se lo llevas', extra: 'maxlength="120"' })}
  ${campo('nota', 'Nota', { valor: p?.nota ?? '', ayuda: 'Opcional', extra: 'maxlength="200"' })}`;

function hojaNuevoPedido() {
  abrirHoja('Guardar pedido', `<p>${carrito.size === 1 ? '1 producto' : `${carrito.size} productos`} por <b>${soles(totalCarrito([...carrito.values()]))}</b>. Se cobra al entregar.</p>
    <form data-f="guardar-pedido" novalidate>${camposPedido()}${error}<button class="boton ancho">Guardar pedido</button></form>`);
  $('#f-cliente').focus();
}

function hojaPedido(id) {
  const p = app.datos.pedidos.find((x) => x.id === id);
  const faltan = abierto(p) ? p.lineas.filter((l) => l.cantidad > producto(l.producto).stock) : [];
  const saludo = `Hola, ${p.cliente}. Tu pedido está listo. Son ${TOTAL(p)}.`;
  abrirHoja(p.cliente, `<div class="datos"><p>${p.para === null ? 'Sin hora de entrega' : cuando(p.para)}</p>${p.direccion ? `<p>Llevar a: ${esc(p.direccion)}</p>` : ''}${p.nota ? `<p>Nota: ${esc(p.nota)}</p>` : ''}</div>
    <ul class="lineas">${p.lineas.map((l) => `<li><span>${cantidad(l.cantidad, l.unidad)} de <b>${esc(l.nombre)}</b></span><span class="monto">${soles(l.total)}</span></li>`).join('')}</ul>
    ${faltan.length ? `<p class="nota">Te falta stock para: ${faltan.map((l) => esc(l.nombre)).join(', ')}.</p>` : ''}
    ${!abierto(p) ? `<p>${p.estado === 'entregado' ? 'Entregado' : 'Cancelado'}. Total: <b>${TOTAL(p)}</b></p>` : `
    ${p.estado === 'pendiente' ? `<button class="boton ancho" data-a="listo" data-id="${id}">Ya está listo</button>` : ''}
    ${p.estado === 'listo' && p.celular ? `<a class="boton claro" href="https://wa.me/${p.celular}?text=${encodeURIComponent(saludo)}" target="_blank" rel="noopener">Avisar por WhatsApp</a>` : ''}
    <form data-f="entregar" data-id="${id}"><div class="campo"><span class="rotulo">Paga con</span>${opciones('medio', MEDIOS.map((m) => [m, m]), MEDIOS[0])}</div>
      <button class="boton ancho ${p.estado === 'pendiente' ? 'claro' : ''}">Entregar y cobrar ${TOTAL(p)}</button></form>
    <div><details class="mas"><summary>Cambiar datos del pedido</summary><form data-f="editar-pedido" data-id="${id}" novalidate>${camposPedido(p)}${error}<button class="boton ancho">Guardar cambios</button></form></details>
    <details class="mas"><summary>Cancelar pedido</summary><form data-f="cancelar-pedido" data-id="${id}"><p>Los productos dejan de estar apartados.</p><button class="boton peligro ancho">Cancelar pedido</button></form></details></div>`}`);
}

function confirmar(titulo, texto, boton, accion) {
  abrirHoja(titulo, `<p>${esc(texto)}</p><form data-f="confirmar"><button class="boton peligro ancho">${esc(boton)}</button></form>`);
  pendiente = accion;
}
let pendiente = null;

// ---------- Carrito ----------
function ponerLinea(id, cuanto, total) {
  const p = producto(id);
  if (cuanto <= 0) carrito.delete(id);
  else carrito.set(id, { producto: id, nombre: p.nombre, unidad: p.unidad, cantidad: redondear(cuanto), precio: p.precio, costo: p.costo, total: total ?? totalLinea(p.precio, redondear(cuanto)) });
}
const sumar = (id, n) => ponerLinea(id, (carrito.get(id)?.cantidad ?? 0) + n);

function refrescarVenta() {
  const alto = $('#vista').scrollTop;
  pintarLista();
  pintarCaja();
  $('#vista').scrollTop = alto;
}

// ---------- Acciones ----------
const acciones = {
  ir: ({ v }) => { app.vista = v; app.busca = ''; pintar(); $('#vista').scrollTop = 0; },
  cerrar: cerrarHoja,
  nuevo: hojaNuevo,
  producto: ({ id }) => hojaProducto(Number(id)),
  tocar: ({ id }) => {
    const p = producto(Number(id));
    if (p.unidad === 'kg') { hojaPeso(p.id); return; }
    sumar(p.id, 1);
    refrescarVenta();
    $(`.etiqueta[data-id="${p.id}"]`)?.focus({ preventScroll: true });
  },
  mas: ({ id }) => { sumar(Number(id), 1); hojaCobro(); refrescarVenta(); $(`#hoja [data-a=mas][data-id="${id}"]`)?.focus(); },
  menos: ({ id }) => { sumar(Number(id), -1); hojaCobro(); refrescarVenta(); $(`#hoja [data-a=menos][data-id="${id}"]`)?.focus(); },
  quitar: ({ id }) => { carrito.delete(Number(id)); hojaCobro(); refrescarVenta(); },
  cobrar: hojaCobro,
  'nuevo-pedido': hojaNuevoPedido,
  pedido: ({ id }) => hojaPedido(Number(id)),
  listo: async ({ id }) => { await db.cambiarPedido(Number(id), { estado: 'listo' }); await cargar(); hojaPedido(Number(id)); },
  periodo: ({ d }) => { app.dias = Number(d); pintar(); $(`[data-a=periodo][data-d="${d}"]`).focus(); },
  deshacer: async ({ id }) => { await db.anular(Number(id)); await cargar(); avisar('Venta anulada. El stock volvió al estante.'); },
  anular: ({ id }) => confirmar('¿Anular esta venta?', 'Los productos vuelven al stock y la venta deja de contar en tus cuentas. Queda en la lista como anulada.', 'Anular venta', () => acciones.deshacer({ id })),
  demo: async () => {
    await db.reemplazarTodo(crearEjemplo(Date.now()));
    localStorage.setItem('demo', '1');
    await cargar();
  },
  'borrar-demo': () => confirmar('Empezar con lo tuyo', 'Se borran los datos de ejemplo y lo que hayas probado con ellos. La app queda vacía para poner tus productos.', 'Borrar ejemplo y empezar', async () => {
    await db.reemplazarTodo({ productos: [], ventas: [], movimientos: [] });
    localStorage.removeItem('demo');
    carrito.clear();
    app.vista = 'vender';
    await cargar();
  }),
  'enviar-lista': async () => {
    const texto = ['Lista de compras', ...activos().filter((p) => ['agotado', 'poco'].includes(app.estados.get(p.id).estado))
      .map((p) => { const { comprar } = app.estados.get(p.id); return `- ${p.nombre}${comprar ? `: ${cantidad(comprar, p.unidad)}` : ''}`; })].join('\n');
    if (navigator.share) {
      try { await navigator.share({ text: texto }); } catch (e) { if (e.name !== 'AbortError') throw e; }
    } else { await navigator.clipboard.writeText(texto); avisar('Lista copiada. Pégala en WhatsApp.'); }
  },
  copia: async () => {
    descargar(`casera-copia-${hoyTexto()}.json`, JSON.stringify({ app: 'casera', version: 2, ...await db.leerTodo() }), 'application/json');
    localStorage.setItem('copia', Date.now());
    pintar();
    avisar('Copia descargada. Mándatela por WhatsApp o correo.');
  },
  csv: () => descargar(`ventas-casera-${hoyTexto()}.csv`, ventasACsv(app.datos.ventas), 'text/csv'),
  restaurar: () => $('#archivo').click(),
};

// Lee un número del formulario; si está mal, marca el campo y explica
function leer(form, nombre, convertir, mensaje, { opcional = false, positivo = false } = {}) {
  const entrada = form.elements[nombre];
  if (opcional && !entrada.value.trim()) return null;
  const n = convertir(entrada.value);
  if (n === null || (positivo && n <= 0)) {
    entrada.setAttribute('aria-invalid', 'true');
    entrada.focus();
    throw Object.assign(new Error(mensaje), { deUsuario: true });
  }
  return n;
}

function leerProducto(form) {
  const nombre = form.elements.nombre.value.trim();
  const id = Number(form.dataset.id) || 0;
  leer(form, 'nombre', () => (nombre ? 1 : null), 'Escribe el nombre del producto.');
  leer(form, 'nombre', () => (activos().some((p) => p.id !== id && sinTildes(p.nombre) === sinTildes(nombre)) ? null : 1), 'Ya tienes un producto con ese nombre.');
  return { nombre, unidad: form.elements.unidad.value,
    precio: leer(form, 'precio', aCentimos, 'Pon el precio de venta, por ejemplo 4.50.', { positivo: true }),
    costo: leer(form, 'costo', aCentimos, 'El costo debe ser un número, por ejemplo 3.80.', { opcional: true }),
    minimo: leer(form, 'minimo', aNumero, 'El aviso debe ser un número, por ejemplo 5.', { opcional: true }) };
}

function leerPedido(form) {
  const e = form.elements;
  const texto = (nombre) => e[nombre].value.trim();
  leer(form, 'cliente', () => (texto('cliente') ? 1 : null), 'Escribe el nombre del cliente.');
  const para = leer(form, 'para', (t) => { const ms = new Date(t).getTime(); return Number.isFinite(ms) ? ms : null; }, 'Revisa la fecha y la hora.', { opcional: true });
  if (e.para.validity.badInput) { e.para.focus(); throw Object.assign(new Error('Completa la fecha y la hora, o déjalas vacías.'), { deUsuario: true }); }
  return { cliente: texto('cliente'), para, direccion: texto('direccion'), nota: texto('nota'),
    celular: leer(form, 'celular', celular, 'El celular debe tener 9 dígitos y empezar con 9.', { opcional: true }) };
}

const formularios = {
  'guardar-pedido': async (f) => {
    await db.guardarPedido({ ...leerPedido(f), lineas: [...carrito.values()] });
    carrito.clear();
    app.busca = '';
    app.vista = 'pedidos';
    cerrarHoja(); await cargar(); avisar('Pedido guardado.');
  },
  'editar-pedido': async (f, id) => { await db.cambiarPedido(id, leerPedido(f)); cerrarHoja(); await cargar(); avisar('Cambios guardados.'); },
  'cancelar-pedido': async (f, id) => { await db.cambiarPedido(id, { estado: 'cancelado' }); cerrarHoja(); await cargar(); avisar('Pedido cancelado.'); },
  entregar: async (f, id) => {
    const venta = await db.entregarPedido(id, f.elements.medio.value);
    cerrarHoja(); await cargar();
    if (venta) avisar('Pedido entregado y cobrado.', { a: 'deshacer', id: venta, texto: 'Deshacer' });
  },
  nuevo: async (f) => {
    const datos = leerProducto(f);
    await db.crearProducto(datos, redondear(leer(f, 'stock', aNumero, 'Pon cuánto tienes. Si no hay, escribe 0.')));
    navigator.storage?.persist?.(); // pide al navegador que no borre los datos
    app.busca = '';
    cerrarHoja(); await cargar(); avisar(`${datos.nombre} ya está en el estante.`);
  },
  editar: async (f, id) => {
    await db.editarProducto(id, leerProducto(f));
    carrito.delete(id); // la línea tenía el precio anterior
    cerrarHoja(); await cargar(); avisar('Cambios guardados.');
  },
  recibir: async (f, id) => {
    const n = redondear(leer(f, 'llego', aNumero, 'Pon cuánto llegó, por ejemplo 12.', { positivo: true }));
    const costo = leer(f, 'costo-nuevo', aCentimos, 'El costo debe ser un número, por ejemplo 3.80.', { opcional: true });
    await db.recibir(id, n, costo);
    cerrarHoja(); await cargar(); avisar(`Se sumaron ${cantidad(n, producto(id).unidad)}.`);
  },
  contar: async (f, id) => {
    await db.contar(id, redondear(leer(f, 'real', aNumero, 'Pon cuánto contaste. Si no hay, escribe 0.')));
    cerrarHoja(); await cargar(); avisar('Conteo corregido.');
  },
  retirar: async (f, id) => {
    await db.editarProducto(id, { activo: false });
    carrito.delete(id);
    cerrarHoja(); await cargar(); avisar('Producto retirado del estante.');
  },
  peso: async (f, id) => {
    const p = producto(id);
    if (f.elements.monto.value.trim()) {
      const monto = leer(f, 'monto', aCentimos, 'Pon el monto en soles, por ejemplo 2.', { positivo: true });
      const kilos = redondear(monto / p.precio);
      if (!kilos) throw Object.assign(new Error('Ese monto es muy poco para pesarlo.'), { deUsuario: true });
      ponerLinea(id, kilos, monto);
    } else ponerLinea(id, leer(f, 'kilos', (t) => { const n = aNumero(t); return n === null ? null : redondear(n); }, 'Pon el peso en kilos, por ejemplo 0.5.', { positivo: true }));
    cerrarHoja();
    refrescarVenta();
  },
  cobrar: async (f) => {
    const lineas = [...carrito.values()];
    const total = totalCarrito(lineas);
    const medio = f.elements.medio.value;
    if (medio === 'Efectivo' && f.elements.pago.value.trim()) {
      leer(f, 'pago', (t) => { const n = aCentimos(t); return n !== null && n >= total ? n : null; }, 'Lo que te da no cubre el total.');
    }
    const id = await db.vender(lineas, medio);
    carrito.clear();
    app.busca = '';
    cerrarHoja(); await cargar(); avisar(`Venta de ${soles(total)} guardada.`, { a: 'deshacer', id, texto: 'Deshacer' });
  },
  confirmar: async () => { cerrarHoja(); await pendiente(); },
};

// ---------- Eventos ----------
document.addEventListener('click', async (e) => {
  if (e.target === $('#hoja')) { cerrarHoja(); return; } // toque fuera de la hoja
  const boton = e.target.closest('[data-a]');
  if (!boton) return;
  try { await acciones[boton.dataset.a](boton.dataset); } catch (fallo) { console.error(fallo); avisar('No se pudo completar. Inténtalo otra vez.'); }
});

document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const boton = f.querySelector('button.boton');
  const mensaje = f.querySelector('.error');
  if (boton.disabled) return; // un doble toque no registra dos ventas
  for (const i of f.querySelectorAll('[aria-invalid]')) i.removeAttribute('aria-invalid');
  if (mensaje) mensaje.textContent = '';
  boton.disabled = true;
  try { await formularios[f.dataset.f](f, Number(f.dataset.id)); } catch (fallo) {
    if (!fallo.deUsuario) console.error(fallo);
    const texto = fallo.deUsuario ? fallo.message : 'No se pudo guardar. Inténtalo otra vez.';
    if (mensaje) mensaje.textContent = texto; else avisar(texto);
  } finally { boton.disabled = false; }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'busca') { app.busca = e.target.value; pintarLista(); }
  if (e.target.name === 'medio' || e.target.id === 'f-pago') pintarVuelto();
});

$('#archivo').addEventListener('change', async (e) => {
  const archivo = e.target.files[0];
  e.target.value = '';
  if (!archivo) return;
  let copia;
  try { copia = validarCopia(JSON.parse(await archivo.text())); } catch (fallo) {
    avisar(fallo instanceof SyntaxError ? 'Ese archivo no es una copia de Casera.' : fallo.message);
    return;
  }
  confirmar('¿Recuperar esta copia?', `Trae ${copia.productos.length} productos, ${copia.ventas.length} ventas y ${copia.pedidos.length} pedidos. Reemplaza todo lo que hay ahora en este celular.`, 'Reemplazar mis datos', async () => {
    await db.reemplazarTodo(copia);
    localStorage.removeItem('demo');
    carrito.clear();
    await cargar();
    avisar('Copia recuperada.');
  });
});

// Al volver a la app puede ser otro día: se recalcula, salvo que haya algo a medias
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !$('#hoja').open && document.activeElement?.id !== 'busca') cargar();
});

cargar().catch((fallo) => {
  console.error(fallo);
  $('#vista').innerHTML = '<div class="vacio"><h2>No se pudo abrir tu información</h2><p>El navegador no deja guardar datos. Si estás en modo incógnito, abre Casera en una ventana normal.</p></div>';
});

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
if ('serviceWorker' in navigator && (!local || location.search === '?sinred')) navigator.serviceWorker.register('sw.js');
