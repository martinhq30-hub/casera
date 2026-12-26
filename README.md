# Casera

App web para que una bodega anote sus ventas, controle el stock y sepa qué comprar. Se usa desde el celular y abre sin internet.

<p>
  <img src="docs/vender.png" width="200" alt="Productos como etiquetas de precio en un estante">
  <img src="docs/cobrar.png" width="200" alt="Cobro con cálculo de vuelto">
  <img src="docs/pedidos.png" width="200" alt="Pedidos de clientes ordenados por hora de entrega">
  <img src="docs/comprar.png" width="200" alt="Productos agotados y cantidad sugerida de compra">
  <img src="docs/cuentas.png" width="200" alt="Ventas, costo y ganancia de la semana">
</p>

Los datos de las capturas son inventados.

## Qué hace

- **Vender:** tocas el producto y se suma. Los que van por kilo se venden por peso o por monto ("dos soles de papa"). En efectivo calcula el vuelto.
- **Pedidos:** guarda los encargos con cliente, hora y dirección, ordenados por entrega. Lo pedido queda apartado y el stock baja al entregar y cobrar.
- **Stock:** registra la mercadería que llega y corrige el conteo cuando no cuadra.
- **Comprar:** avisa qué está agotado o alcanza para menos de 3 días, y cuánto pedir para una semana.
- **Cuentas:** muestra lo vendido, lo que costó y lo que quedó. Una venta equivocada se anula y el stock regresa.

No emite boletas electrónicas ni reemplaza la contabilidad.

Página para clientes: [conoce Casera](https://martinhq30-hub.github.io/casera/conoce.html).

## Probarla

Ábrela en [martinhq30-hub.github.io/casera](https://martinhq30-hub.github.io/casera/) y toca "Probar con datos de ejemplo".

Para correrla en tu PC, con Python:

```
python -m http.server 8130
```

Después abre `http://localhost:8130`. No hay nada que instalar ni compilar.

## Cómo está hecha

HTML, CSS y JavaScript sin librerías.

| Archivo | Para qué |
|---|---|
| `js/calculos.js` | Ganancia, promedio de venta, alertas y CSV. No toca la pantalla, por eso se prueba solo |
| `js/db.js` | Guarda en IndexedDB, la base de datos del navegador |
| `js/app.js` | Pantallas y formularios |
| `sw.js` | Guarda la app en el celular para abrirla sin internet |

Algunas decisiones:

- El dinero se guarda en céntimos enteros. Con decimales, `0.1 + 0.2` no da `0.3`.
- Una venta y el descuento de stock van en una sola transacción: se guarda todo o nada.
- Cada venta conserva el precio y el costo de ese momento. Si después sube el precio, las cuentas pasadas no cambian.
- Con menos de una semana de historial no se sugiere cuánto comprar, porque el promedio engaña.

## Límites

- Los datos viven solo en ese celular. Hay que guardar copias desde Cuentas.
- No sincroniza entre dos celulares ni tiene usuarios.
- No registra fiados.

## Pruebas

Con Node 20 o superior:

```
npm test
```

El archivo "Ventas para Excel" se puede procesar con [consolidador-ventas](https://github.com/martinhq30-hub/consolidador-ventas).

## Autor

Rodrigo Hurtado Quispe, estudiante de Ingeniería Informática y de Sistemas en la UNSAAC, Cusco. El código se puede leer, pero no usar comercialmente sin permiso (ver `LICENSE`). La fuente Archivo tiene su propia licencia en `fuentes/`.
