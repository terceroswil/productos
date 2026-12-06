# LOS CASERITOS — tienda web (`productos/`)

Tienda de venta de artículos generales (hogar, tecnología, belleza, herramientas)
para Ivirgarzama y el trópico de Cochabamba. HTML + CSS + JS puro, sin frameworks.
Se llamaba TropiMarket hasta el 23/08/2026. "Casero/casera" = el trato de confianza
del mercado boliviano.

## Arranque
- **`INICIAR.bat`** (doble clic) es la forma normal de abrirla: deja la ventana
  abierta, así se ve de un vistazo si está prendida. Celeste, para no confundirla
  con la de MOTO-IVIR que es verde. Avisa si el puerto ya estaba ocupado y avisa
  en rojo si el servidor se cayó, en vez de cerrarse sola.
- **Prende la tienda y el inventario, que desde el 12/10/2026 son UN solo
  programa** (`node serve.js`, puerto 3001): el inventario va adentro, en
  `/inventario/`. Abre las dos pantallas. `INICIAR-INVENTARIO.bat` quedó como
  reenvío a `INICIAR.bat`.
- ⚠️ **La tienda YA NO arranca sola al encender la PC** (12/10/2026, lo pidió el
  dueño: quiere abrirla él). Del 06/09 al 12/10 la levantaba una tarea
  programada de Windows, `Los Caseritos - Tienda`, que corre como SYSTEM y **sin
  ventana**: por eso "cerrá la ventana y volvé a abrir INICIAR.bat" no reiniciaba
  nada, y `INICIAR.bat` contestaba "ya estaba prendida". La tarea se borra con
  `QUITAR-ARRANQUE-AUTOMATICO.bat` (pide administrador; lo corre el dueño, no
  Claude). MOTO-IVIR y el túnel de Cloudflare **sí** siguen arrancando solos.
  Si el 3001 está ocupado y no hay ventana, es esa tarea que sigue viva.
  No volver a agregar la tienda a `herramientas/arranque-automatico.ps1`.
- `node serve.js` → tienda en `http://localhost:3001`, panel en `/admin.html`
- ✅ **El choque con AutoTrópico por el 3001 ya no existe** (07/09/2026).
  `autoventa` se mudó al **3002**: `server.js` dice `const PORT = process.env.PORT
  || 3002` y su `iniciar_servidor.bat` también. Verificado en todo el proyecto —
  no queda una sola referencia al 3001 fuera de `node_modules`. Los dos pueden
  estar abiertos a la vez.
  ⚠️ Esta nota decía lo contrario hasta hoy, y por estar desactualizada se repitió
  tres veces la advertencia de "no abras AutoTrópico" cuando ya estaba resuelto.
  El 3001 es de la tienda y de nadie más. MOTO-IVIR va en el 3000.
- `node serve.js --red` → además contesta a la WiFi, para probar en el celular.
  Qué pasa con el panel en ese modo depende de si hay clave configurada:
  - **sin `.env`**: `admin.html`, `herramientas/`, `logos/` y `data/` solo contestan a
    127.0.0.1; al resto de la WiFi le devuelven 403 (el panel no tiene contraseña).
  - **con `PANEL_CLAVE_HASH` en `.env`** (que es como está hoy): manda el login, no la IP.
    Cualquiera en la WiFi llega a `entrar.html` y entra si sabe la clave. `tienePermiso()`
    deja de mirar si la petición es local. Es a propósito: así se abre el panel desde el
    celular. El freno son los 6 intentos / 10 min por IP.
- **NO abrir el HTML con doble clic**: el catálogo se carga por `fetch` de
  `productos.json` y `file://` lo bloquea.

## Arquitectura
- `productos.json` — **fuente única de verdad**: productos, categorías, subcategorías,
  envíos por pueblo, cupones, contacto y config de analítica.
- `tienda-publicada.html` — la tienda. Ya NO tiene productos hardcodeados.
- `admin.html` — panel local (sin contraseña, solo 127.0.0.1). Edita el catálogo,
  guarda por `POST /api/guardar` y deja respaldo en `data/respaldos/`.
- `serve.js` — estáticos + API. **Dos modos según haya clave configurada**:
  sin `.env` → 127.0.0.1 y panel abierto; con `PANEL_CLAVE_HASH` → pide login y
  escucha hacia afuera si `MODO=produccion`. `tienePermiso()` decide en un solo lugar.
- `src/config.js` — lee `.env` (lector propio, sin dependencias) y variables del hosting.
- `src/seguridad.js` — scrypt para claves, cookie firmada con HMAC para sesiones,
  y freno de 6 intentos / 10 min por IP. Sin librerías externas.
- `entrar.html` — pantalla de login. `herramientas/clave.cjs` genera el hash.
- `generar-sitemap.js` — regenera `sitemap.xml` y `robots.txt` desde el catálogo.
- `herramientas/logo-dibujo.cjs` — **única fuente del dibujo del logo** (un león,
  desde el 25/08/2026; antes era una casita sobre una canasta). Solo geometría,
  no escribe nada. Lo usan los dos scripts de abajo, así no hay paths duplicados.
  Saca **tres versiones del mismo león**, y cada una tiene su lugar:
  - `LEON()` — silueta blanca calada, para el cuadrito verde. Aguanta 16 px
    porque no tiene nada que perder. Favicon, ícono de la app, panel, login.
  - `LEON_COLOR()` — la plana de tres colores. Hoy no se usa; quedó como respaldo.
  - `LEON_DETALLE()` — la ilustrada: melena en tres capas de tufos irregulares,
    cara con volumen, ojos con iris y brillo, hocico con nariz y almohadillas.
    Va en la imagen de compartir y en el encabezado de la tienda.
- ⚠️ **La variación de los tufos de la melena usa semilla fija**, no `Math.random()`.
  Con azar de verdad el logo saldría distinto en cada corrida del generador y el
  git se llenaría de ruido. Con semilla fija el archivo es siempre igual.
- **Lo que hace que un león dibujado no parezca un sol** (cada punto costó una
  vuelta): la melena no puede ser una estrella regular, tienen que ser tufos de
  largo y ancho desparejos en varias capas de tono; la cabeza tiene que ser
  ANCHA y pisar la melena —si queda un filo del fondo entre las dos, se ve
  recortada y pegada—; las orejas tienen que asomar AFUERA de la silueta de la
  cabeza o no se ven; y las almohadillas de los bigotes van en un tono cercano
  al de la cara, porque en crema se leen como un bigote blanco.
  Lo que NO funcionó: dibujar una sombra de melena sobre la frente. Se veía como
  una vincha. El volumen lo da el degradado radial de la cara y nada más.
- `herramientas/logo.cjs` — lo viste y lo reparte: genera `logo.svg`, `icono.svg`,
  `icono-mascara.svg`, el data URI del favicon, Y lo inyecta en `tienda-publicada.html`,
  `admin.html`, `entrar.html` (encabezado + favicon) y en el bloque `<!--SIMBOLO-->`
  de `herramientas/og.html`. No editar esos SVG ni esos bloques a mano.
- `herramientas/logo-franja.cjs` — la versión a color con el nombre al lado. Saca
  dos cosas distintas y **no son la misma achicada**:
  - el logo del **encabezado** (300×56), que inyecta incrustado en el
    `<svg class="marca-franja">` de `tienda-publicada.html`;
  - la **franja de la portada** (400×100, `logos/franja-{clara,oscura}.svg`),
    que sigue **sin usarse**: es la candidata para reemplazar al `<h1>`.
  Más `logos/logo-tamanos.html`, para verlo a los tamaños de uso real.
- ⚠️ **El logo del encabezado NO es la franja achicada.** En la franja el león es
  tan alto como todo el bloque y el nombre mide 38 de 100; a los ~42 px que hay
  en el encabezado eso daba "LOS CASERITOS" a 16 px y "DEL TRÓPICO" a 6 —peor
  que el texto que reemplazaba—. El que tiene que achicarse es el **león**: en la
  versión del encabezado ocupa todo el alto pero solo el 19% del ancho.
- Como la tienda ya no tiene `<svg class="marca-svg">`, `logo.cjs` dice
  "sin cambios" para `tienda-publicada.html`. No está roto: ahí ya solo le queda
  el favicon, y eso lo sigue reemplazando.
- `herramientas/og.html` — genera `img/og.jpg` (1200×630) dibujando un SVG en un canvas
  y mandándolo a `POST /api/guardar-imagen` (lista blanca: solo puede escribir og.jpg/png).
- `herramientas/publicar.cjs` — arma `publicar/` con SOLO lo que va a internet
  (tienda-publicada.html → index.html, ajusta `sw.js`, reemplaza el dominio en todos
  lados). Aborta si detecta `admin.html`/`serve.js`/`data` colados. Netlify Drop.

## Los tres aspectos (25/08/2026)
La tienda tiene **tres temas**: Claro, Oscuro y **Dorado**. El dorado traduce el
aspecto de `motoivir.com` —azul noche `#0b1020` con acento oro `#eab308`— y está
puesto **para que el comerciante compare y elija**: la idea es que al final quede
uno solo, no los tres para siempre.

- Todo sale de las **18 variables CSS** de `:root`. Un tema es un bloque más.
  `:root[data-theme="oro"]` va DESPUÉS del bloque claro: le tiene que ganar al
  `@media (prefers-color-scheme:dark)`, que cuelga de `:root` pelado.
- ⚠️ **`--green` no quiere decir "verde"**, quiere decir "el color de lo que se
  toca" — botones de comprar, precios, chips activos. Por eso el oro entra por
  esa variable y no hizo falta tocar ninguna regla de los componentes.
- ⚠️ **`--sobre-acento`**: el texto encima del acento estaba escrito a mano
  (`color:#fff`) en 4 reglas — `.btn-primary`, `.chip.active`, `.tag.nuevo` y
  `.add`. Sobre el dorado el blanco no se lee (1,9:1). Ahora sale de variable:
  blanco en claro/oscuro, `#1a1205` en dorado. Medido: **9,67:1**.
- ⚠️ **`color-scheme` en cada bloque de tema, o los `<select>` quedan ilegibles**
  (26/08/2026). La lista que se abre al tocar un desplegable **no la dibuja la
  página, la dibuja el sistema**: hereda el color del TEXTO de la hoja de estilos,
  pero el fondo lo elige el navegador — y si nadie le dice en qué tema está,
  elige blanco. En oscuro y en dorado las opciones salían con el casi blanco de
  `--ink` sobre blanco: **1,12:1**, invisibles salvo la fila resaltada que pinta
  Windows. Ahora los cuatro bloques declaran `color-scheme` (`light` en `:root` y
  en `[data-theme="light"]`; `dark` en el `@media`, en `[data-theme="dark"]` y en
  `[data-theme="oro"]`) y hay una regla `select option{background:var(--surface);
  color:var(--ink)}`, que es lo que respetan Chrome y Firefox en Windows. Medido:
  **15,09** oscuro / **15,14** dorado / **16,77** claro.
  Es el mismo error que `--sobre-acento`: un color que vivía fuera del sistema de
  variables y se rompía al cambiar de tema. **Cualquier control que pinte el
  sistema operativo hay que revisarlo tema por tema** — el CSS no lo alcanza.
  Ojo: `color-scheme` también oscurece las barras de scroll y los controles
  nativos en los temas oscuros. Es lo correcto, pero es un cambio visual de más.
  `admin.html` tenía lo mismo en sus 7 desplegables (es oscuro fijo → `dark`);
  `entrar.html` no tiene ninguno. En la tienda caían tres: Ordenar, y el Pueblo y
  la Forma de pago del paso de envío.
- El botón **abre una lista con los nombres**, no cicla. Con dos temas ciclar
  andaba; con tres, un sol que no dice qué sigue es una lotería, y el cliente
  tiene que poder ir a uno a propósito para compararlos.
- ⚠️ **Escape cierra primero el menú y recién después llama a `cerrarTodo()`**,
  que hace `history.back()`. Sin ese freno, apretar Escape con solo el menú
  abierto sacaba al cliente de la tienda.
- `.tema-lista` va con `position:absolute`, **nunca `fixed`**: el header lleva
  `backdrop-filter` y eso crea bloque contenedor (el mismo problema que la barra
  de guardar del panel).
- `.tema-lista[hidden]{display:none}` es obligatorio: es `display:grid` y el
  grid ignora el atributo `hidden`. Mismo caso que `.fila[hidden]`.
- El `<meta name="theme-color">` se reescribe con cada tema; si no, en el dorado
  la tienda es azul noche y la barra del navegador queda verde.

## Las fotos se ven enteras (13/10/2026)
- **`object-fit:contain`, no `cover`**, en la tarjeta (`.thumb`), la ficha
  (`.m-img .principal`) y las sugerencias (`.rel`). Lo que carga el comerciante
  son volantes del proveedor, con el nombre escrito en la imagen y de cualquier
  proporción: recortados a un cuadrado perdían las letras ("IDROLAVADORA").
  Las miniaturas de la galería y del carrito siguen recortadas: ahí importa
  reconocer, no leer.
- **`.con-fondo`**: lo que sobra se rellena con la misma foto desenfocada
  (`::before` con `--foto`). ⚠️ `--foto` la pone `fotoLista()` en el `onload`
  de la imagen, **no** al armar la tarjeta: como fondo de CSS bajaría las fotos
  de todo el catálogo de una y el `loading="lazy"` no serviría de nada.
- En la ficha la caja de la foto ocupa toda la columna (`flex:1 0 auto`) y la
  imagen va `position:absolute`: en la computadora quedaba un bloque liso
  vacío debajo del cuadrado, y con alto por flex el `height:100%` no resolvía.
- Queda: en el celular la tarjeta es 4:3 y un volante 4:3 la llena justo, así
  que la etiqueta "Nuevo" tapa la esquina de arriba del volante.

## La tienda en la computadora (06/12/2026)
- Un solo bloque `@media (min-width:921px)` en `tienda-publicada.html`; el
  celular no pasa por ahí. En una laptop 1366×768 el primer producto empezaba
  a 776 px (no se veía ninguno sin bajar); ahora a 388.
- Contenido hasta 1400 px, **5 por fila desde 1200 px**, descripción de la
  tarjeta en 2 líneas (`-webkit-line-clamp`). ⚠️ La `.desc` lleva `flex:none`
  y el precio `margin-top:auto`: con `flex:1` la caja crecía y el clamp dejaba
  ver la tercera línea igual.
- "Catálogo · N productos" y Ordenar/Precio van en UNA fila: en PC el
  `main.wrap` es flex y todos sus hijos van al 100% salvo esos dos.
- Sin la pill "Envíos a todo el trópico" en PC; las cifras del cuadro de
  oferta son "N pueblos con envío · Al recibir · QR" (`statPueblos`, sale de
  `envios`; "Otro pueblo…" suma un +). Antes decía "100% Garantía".
- **La etiqueta de la tarjeta muestra el descuento ("-36%") antes que
  "Nuevo"**: el comerciante marca todo como nuevo y el descuento no se veía.
- Fotos de comparación: se sacan con Edge sin ventana (CDP), no con el panel
  de vista previa, que achica la imagen.

## Guías (06/12/2026)
- `guias/dueno-facil.html`: guía FÁCIL del dueño para el celular, una tarjeta
  por tarea, foto con círculos rojos (`--x --y --w --h` en % de la foto) y 3
  pasos. Fotos `guias/img/g-*.jpg` de una copia de prueba con datos de mentira.
- `guias/guia-facil-dueno-para-enviar.html`: la MISMA con las fotos adentro
  (base64), para mandar por WhatsApp. Se arma desde la otra; no editarla a mano.
- En internet las guías piden haber entrado al panel (`PRIVADO` en `worker.js`).

## ⚠️ Gotchas
- **Regla del WhatsApp**: desde el 13/10/2026 `contacto.enlaceDirectoWhatsapp` está en
  **`false`** y `telegram`/`messenger` van **vacíos**: lo pidió el dueño de la PC, el
  número (57384971) sale solo como texto para copiar y no hay otro canal. Los de
  Telegram y Messenger que había eran de su cuenta personal, no del comerciante.
  Estuvo en `true` mientras el número era WhatsApp Business. Con una cuenta normal va en `false`:
  Meta suspende por volumen de mensajes entrantes desde `wa.me`. Con `false` la web NUNCA
  genera un `wa.me` —el número va como texto para copiar y los pedidos salen por
  Telegram/Messenger—; con `true` el enlace aparece en los tres lados a la vez: el botón
  de enviar el pedido, el contacto del pie y la consulta desde la ficha.
  El número vive en dos campos, `whatsapp` (con el 591) y `whatsappVisible`: al cambiarlo
  hay que tocar **los dos**.
- **Todo lo que entra al HTML pasa por `esc()`**. Sin eso, un nombre con comillas
  (`Televisor 43"`) rompe el atributo y la tarjeta. Ya pasó una vez.
- **`.fila[hidden]{display:none}`**: cualquier elemento con `display:flex` ignora el
  atributo `hidden` salvo que se lo anule explícitamente.
- **El stock es por producto, no por variante**: `enCarrito()` suma todas las líneas
  del mismo id antes de dejar agregar.
- **`cart` es un OBJETO indexado por `"id|variante"`, no un array.** No tiene `length`:
  se cuenta con `Object.keys(cart)`. Meterle una clave que no sea una línea rompe
  `cantidadTotal()`, que hace `cart[k].q` sobre todas las claves y devuelve NaN.
  Al restaurarlo de `localStorage` la cantidad se fuerza a entero (`Math.floor(Number())`)
  y se descarta lo que no sea >0: con un `"3"` de texto los totales se concatenaban
  en vez de sumar, y con `1e999` daban Infinity.
- Las variantes arrancan en la opción con `delta:0`, que es la que corresponde al
  nombre y al precio base del producto.
- Al publicar hay que cambiar el dominio en **4 lugares** (ver `LEEME.md`), porque
  WhatsApp no lee rutas relativas en `og:image`.
- ⚠️ **Regenerar `img/og.jpg` NO cambia lo que ve WhatsApp.** Esa imagen se cachea
  muy lejos: el servidor manda `max-age=604800` (7 días) y adelante está Cloudflare.
  Pasó de verdad (26/08/2026): el disco tenía la imagen nueva y
  `loscaseritos.com/img/og.jpg` seguía devolviendo la vieja, con
  `cf-cache-status: HIT` y 33 horas de antigüedad. Como la URL no cambia, nadie
  se entera de que hay otra versión.
  Lo resuelve **estampar una versión en la URL** (`img/og.jpg?v=mt9l3v16`), que
  `guardarImagen()` ahora hace solo cada vez que se reescribe la imagen —
  `sellarOG()` en `serve.js`. Con otra URL, Cloudflare está obligado a pedirla.
  `dominio.cjs` y `publicar.cjs` sobreviven al `?v=`: solo reemplazan el dominio.
- ⚠️ **Después de estampar la versión, la imagen queda FRÍA en Cloudflare**, y el
  primer pedido tiene que viajar hasta esta PC por el túnel. El robot de WhatsApp
  se cansa de esperar y arma la vista previa **sin imagen** — pasó el 26/08/2026.
  Y como guarda ese resultado por URL, esa dirección queda con la previa rota.
  **Antes de compartir, abrí una vez la URL nueva de la imagen en el navegador**
  para calentar la caché; con eso baja de un MISS lento a un HIT de 0,27 s.
- **Y encima WhatsApp guarda su propia vista previa por página.** Aunque la imagen
  ya esté bien, el link que ya compartiste sigue mostrando la vieja. Para forzarla,
  compartí una vez la dirección con algo pegado atrás (`loscaseritos.com/?v=2`):
  al ser otra URL de página, la vuelve a leer. Ojo — eso **solo** funciona si la
  URL de la imagen también cambió; si no, refresca la página y sigue bajando la
  imagen cacheada. Son dos cachés distintas y hay que romper las dos.
- **El logo se genera, no se edita**: si tocás un SVG a mano, el próximo
  `node herramientas/logo.cjs` lo pisa. Editá `logo-dibujo.cjs`.
- ⚠️ **`entrar.html` estaba fuera del reparto y con el dibujo copiado a mano**
  (otra clase, otra máscara), así que el reemplazo nunca la alcanzaba: al cambiar
  el logo se quedó con la canasta mientras las otras tres ya tenían el león. Ahora
  usa `<svg class="marca-svg">` y está en la lista de `logo.cjs`. **Una página
  nueva con el logo hay que agregarla a esa lista**, si no nace desincronizada.
- ⚠️ **El símbolo suelto va con `CENTRAR('1')` aunque no se achique.** La canasta
  ocupaba y10–93 y entraba sola en el viewBox; la melena del león llega a y−1, o
  sea que la punta de arriba caía afuera y el navegador la recortaba. `CENTRAR`
  no escala ahí: solo lo baja las 4 unidades que le faltan.
- **`img/og.jpg` no se regenera solo.** `logo.cjs` deja el león puesto en
  `herramientas/og.html`, pero el JPG que ve WhatsApp se dibuja abriendo esa
  página en el navegador. Hasta que se haga, la vista previa muestra el logo viejo.
- **El data URI del favicon necesita los espacios como %20**, si no algunos navegadores
  cortan la URL y no se ve el ícono.
- **El encabezado de la tienda ya no es "cuadrito + nombre escrito": es el logo
  entero** (león a color + LOS CASERITOS DEL TRÓPICO), incrustado como SVG. El
  cuadrito verde con el símbolo blanco sigue en `admin.html` y `entrar.html`.
  `.marca-franja` necesita `flex:0 0 auto`: sin eso el flex del header le come
  ancho y el logo sale deformado.
- ⚠️ **Al logo del encabezado se le fija el ANCHO, no el alto.** Con `height` fijo,
  el `max-width:58vw` del celular lo aplastaba en vez de achicarlo entero. Con
  `width` + `height:auto` el SVG saca el alto de su propia proporción.
  El `58vw` es el freno para teléfonos angostos: a 375 px el logo mide 218 y
  sobran 100 para el sol y el carrito, pero a 320 px se pasaba y empujaba el
  carrito fuera de la pantalla. Medido: encabezado 61 px y primer producto en
  387 px, los mismos que antes del cambio.
- **El service worker NO se registra en localhost ni en IPs 192.168/10./172.16-31**
  (`enDesarrollo` en el JS). Sin eso te muestra la versión cacheada de la página y
  parece que los cambios de CSS "no se aplican". Ya pasó una vez.
- **Altura de la portada en celular**: el primer producto tiene que verse sin scrollear.
  En ≤520px se ocultan `.hero .pill`, `.hero p` y `.hero-cta` (todo repetido en otro lado),
  el chat pasa a `.btn-chat` junto a la franja de ofertas, y `.barra-orden` arranca
  plegada detrás del botón ⚙ Filtros. Medido: 689px → 373px.
- `.btn-chat` se muestra recién en ≤520px, no en el bloque de 920px: entre 521 y 920
  los botones del hero siguen visibles y quedarían dos accesos al chat.
- **El botón ATRÁS del celular cierra la ficha/carrito, no la tienda.** `abrirCapa()`
  apila UNA entrada con `pushState`; pasar de ficha a carrito la reemplaza con
  `replaceState` en vez de apilar otra. Todos los cierres (✕, overlay, Escape) pasan
  por `cerrarTodo()` → `history.back()` → `popstate` → `cerrarVisual()`: una sola vía.
  NO usar `replaceState` para esto: no crea entrada y atrás sacaba al cliente del sitio.
- **El stock puede bajar mientras el cliente decide.** `problemasDeStock()` corre en cada
  `updateCart()`, bloquea `btnContinuar` y `irADatos()`/`irAEnvio()`, y ofrece
  `arreglarStock()`. Sin esto llegaban pedidos de cosas ya vendidas.
- **El teléfono se valida por cantidad de dígitos** (7 a 15), no por formato: así entran
  `71234567`, `+591 71234567` y `712-345-67`, pero no texto suelto.
- El renglón del carrito en ≤520px es **grid de 2 filas**; en una sola el nombre del
  producto se partía en tres líneas.
- **Sugerencias al pie de la ficha** (`relacionados()`): puntúa subcategoría 100,
  categoría 50, marca 25, precio parecido hasta 20, oferta +8, nuevo +4. Nunca sugiere
  agotados ni el producto que se está viendo.
- `.m-rel`, `.m-body` y `.modal-in` necesitan **`min-width:0`**: la fila de sugerencias
  (6 tarjetas en línea) estiraba el contenedor flex/grid y el botón "Agregar al carrito"
  se salía del borde del modal. El `overflow-x:auto` solo no alcanza.
- Al abrir una ficha se hace `.modal-in`.scrollTop=0: saltando entre sugerencias, la
  nueva ficha arrancaba a media altura.
- **NO usar `requestAnimationFrame` para throttlear el scroll.** Si la pestaña pasa a
  segundo plano el rAF no corre, la bandera queda trabada en `true` y el botón ↑ no
  vuelve a aparecer nunca. Va throttle por tiempo + `setTimeout` final. Ya pasó una vez.
- El botón ↑ lleva `.sobre-barra` cuando `#cartbar` está visible, si no la tapa.
- `lc_vistos` en localStorage guarda los últimos 12 productos vistos; “Lo que viste
  antes” se oculta si quedan menos de 2 disponibles (con uno solo no aporta nada).
- **Carrusel de categorías** (mismo patrón que MOTO-IVIR): `renderCats()` pinta la lista
  DOS veces y `iniciarGiroChips()` avanza 0.4px por cuadro; al pasar `scrollWidth/2`
  resta esa mitad y el salto es invisible. La copia lleva `aria-hidden` + `tabindex=-1`
  y el CSS la oculta salvo en ≤520px. Se frena con `pointerdown/touchstart/wheel/
  mouseenter` y retoma a los 3s; `debeGirar()` lo apaga si hay categoría elegida o
  búsqueda activa. Respeta `prefers-reduced-motion`.
- Acá el rAF SÍ va, porque el bucle se re-pide siempre al final (no hay bandera que
  se trabe). Lo que no se puede es usar rAF como guard de throttle — ver el botón ↑.
- `renderCats()` preserva `scrollLeft`: sin eso, tocar un chip devolvía la fila al
  inicio y el cliente perdía dónde iba.
- El buscador móvil (`.msearch`) vive DENTRO de `main.wrap`, arriba del catálogo.
- **Subida de fotos desde el panel**: `achicarFoto()` redimensiona en un canvas a
  1000px/0.82 antes de mandar nada, y `POST /api/guardar-imagen` las escribe. El nombre
  sale de `nombreDeArchivo()` (slug del producto + timestamp base36).
- `RE_FOTO` = `/^img\/[a-z0-9][a-z0-9_-]{0,60}\.(jpg|png|webp)$/` — sin puntos ni barras
  en el cuerpo del nombre, así no entran `..` ni subcarpetas. Además se verifica que la
  ruta resuelta caiga dentro de `img/`. Probado con `../`, `img/../../`, `serve.js`,
  subcarpetas y extensiones no permitidas: los cinco rechazados.
- Quitar una foto de un producto con la ✕ NO borra el archivo en el acto: puede estar
  en uso en otro producto. Lo barre el diálogo al cerrarse, o el botón 🧹.

- **El hash de la clave usa "." como separador, NO "$".** Un hash con `$` se rompe
  al pasar por variables de entorno: el shell y los paneles de hosting lo expanden
  como si fuera una variable. Ya nos pasó en las pruebas. `verificarClave()` acepta
  los dos por compatibilidad.
- `/api/evento` (analítica) es la ÚNICA ruta `/api/` sin auth: la manda la tienda
  pública. Todo lo demás pasa por `tienePermiso()`.
- En modo login, las rutas de `SOLO_LOCAL` devuelven **302 a /entrar.html**, no 403:
  así el comerciante llega solo a la pantalla de entrada.
- `.env` y `.env.ejemplo` están en `PROHIBIDOS` de `publicar.cjs`.
- ⚠️ **Los estáticos van por LISTA BLANCA** (`esPublico()`), no lista negra. Con lista
  negra el `.env` quedó descargable en las pruebas — con `SESION_SECRETO` adentro,
  o sea que se podía fabricar una sesión válida sin la clave. Un archivo nuevo debe
  nacer privado; si hay que publicarlo, se agrega a `PUBLICO_EXACTO`.
- ⚠️ **Y hay una SEGUNDA lista, `NUNCA`, que se mira ANTES del permiso** (25/08/2026).
  Son dos preguntas distintas: la lista blanca dice qué ve un desconocido; `NUNCA`
  dice qué no sale jamás. Hacía falta porque el guardián era "si no es público,
  pedí permiso" — y **una vez con permiso se servía cualquier archivo de la
  carpeta, `.env` incluido**. Con `SESION_SECRETO` en la mano se fabrican cookies
  válidas para siempre, y "Salir" no las corta (el corte es por hora de nacimiento
  y una cookie fabricada se pone la que quiera): un robo de sesión pasajero se
  volvía permanente. Cubre `.env*`, `data/`, `src/`, `.git/`, `node_modules/`,
  `*.cjs`, `serve.js`, `generar-sitemap.js` y `package*.json`. Devuelve **404 y no
  403**, que confirma que el archivo existe.
  Ojo con los `.js` sueltos: `sw.js` es público, así que van nombrados uno por uno
  y no por extensión.
- ⚠️ **Y aun así se salía de la carpeta, por una barra invertida codificada**
  (03/09/2026). Al publicar el juego se agregó a `esPublico()` una regla
  `/^\/axie(\/.*)?$/`, y ese `.*` acepta cualquier cosa. El parser de URL de Node
  normaliza los `..` escritos tal cual, pero **no** los que vienen pegados a un
  `%5c`: `/axie/..%5c.env` llegaba a `rel` como `/axie/..\.env`, pasaba la lista
  blanca (no dice ".."), pasaba `NUNCA` (no empieza con `/.env`), y
  `path.resolve` en Windows lo terminaba de armar en la raíz del proyecto.
  Resultado: **el `.env` quedó descargable desde internet**, con `SESION_SECRETO`
  adentro. Probado: devolvía 200 con el archivo entero.
  Se corta **antes de todo**, apenas se decodifica la ruta: si trae `..`, `\` o
  un NUL, va 400 y no se mira nada más. Ahí no depende de que cada regla nueva
  de la lista blanca se acuerde del problema, que es lo que falló.
  Y las reglas de la lista blanca no llevan `.*`: los segmentos van
  `[a-z0-9_-][a-z0-9._-]*`, que no puede ser `..` ni un archivo oculto.
- ⚠️ **El historial del juego se espeja a GitHub con `git subtree split`**, así
  que un mensaje de commit de `axie/` termina en un repo que puede volverse
  público. Por eso lo de arriba se cuenta acá y no en el mensaje del commit: un
  `split` rehace el historial entero y reintroduce cualquier mensaje, así que
  limpiarlo a mano en el espejo no sirve — vuelve en la próxima sincronización.
- Con `DATOS_DIR`, el catálogo y las fotos viven ahí (`cfg.CATALOGO`, `cfg.FOTOS`) y se
  copian del proyecto la primera vez. Así actualizar el código no borra lo que cargó
  el comerciante. Los estáticos de `/productos.json` y `/img/` se sirven desde ahí.
- **Todas las rutas del front son RELATIVAS** (`api/guardar`, `entrar.html`, `href="./"`).
  Nunca poner `/api/...`: rompe si algún día la tienda cuelga de una subcarpeta.
- `BASE_PATH` solo se usa para las REDIRECCIONES que emite el servidor (302 a la
  pantalla de entrada). Hoy va VACÍO: la tienda vive en la raíz de su dominio.
- El `volver=` del login va SIN barra inicial y se usa como ruta relativa.
- `herramientas/dominio.cjs` deja la dirección puesta en los 4 lugares de una. Ojo:
  además hay que cambiar el Nombre de host de la ruta en el túnel de Cloudflare.
## Panel: las dos trampas del guardado (23/08/2026)
- **Las fotos se escriben apenas se eligen**, antes de que el producto exista, para
  poder mostrar la miniatura al instante. El precio: si se cancela, el archivo queda
  tirado. Ahora `fotosDeEstaPasada` anota lo subido en cada apertura del diálogo y el
  evento `close` del `<dialog>` barre lo que sobró:
  **Cancelar** → sobran todas; **Aceptar** → sobran las que se sacaron con la ✕.
- **Botón 🧹 Fotos sueltas** (`limpiarFotos()`) para las que quedaron de antes.
  `GET /api/fotos-sin-usar`, `POST /api/limpiar-fotos`, `POST /api/borrar-foto`.
- ⚠️ **El barrido general se niega si `sucio === true`.** `fotosEnUso()` lee el catálogo
  GUARDADO; un producto que todavía está solo en memoria no aparece ahí y sus fotos se
  verían como huérfanas. Sin ese freno, limpiar borraría la foto recién subida.
- `borrarFoto()` usa la misma `RE_FOTO` que para escribir, **y además** se niega si un
  producto guardado usa esa foto (`img/og.jpg` incluida, va en `IMAGENES_PERMITIDAS`).
  Copia a `data/respaldos/borrada-<fecha>-<nombre>` antes de borrar. Probado con
  `../serve.js`, `img/../../serve.js`, subcarpetas, `.txt` y `img/../.env`: rechazados.
- ⚠️ **"Aceptar" YA GUARDA (13/10/2026).** Antes había dos guardados: la foto era
  inmediata y el producto vivía en memoria hasta tocar 💾 Guardar cambios. Se le
  puso una nota al pie, una barra fija y un borrador, y aun así pasó: el dueño
  cargó productos desde el celular, vio "Producto agregado (#15)" y se fue. Las
  fotos quedaron en `img/` y el catálogo sin tocar. (La guía además decía que el
  botón estaba "arriba", y en el celular está abajo.) Un aviso no arregla un
  diseño que contradice lo que la palabra "Aceptar" promete.
  Ahora `guardarProducto()` y `borrar()` llaman a `guardar()`, y `editarCampo()`
  (precio y stock en la tabla) a `guardarPronto()`, que junta 1,5 s para que
  varios precios seguidos salgan en un solo guardado.
  **El botón 💾 queda para dos cosas**: la pestaña "Tienda y envíos", que se
  escribe de a letras, y reintentar un guardado que falló.
- **Un guardado a la vez** (`guardando`). Cada uno manda el catálogo entero; dos
  cruzados pueden llegar al revés y dejar el viejo encima. `marcarSucio()` sube
  el contador `cambios`; `guardar()` lo anota al salir y, si al volver es otro,
  manda uno más en vez de marcar limpio. De paso arregla un error viejo: editar
  un precio mientras un guardado viajaba lo daba por guardado sin estarlo.
- **Si falla, el botón queda en rojo** ("⚠️ No se guardó · Reintentar", clase
  `fallo`) hasta que uno salga bien, y el aviso dura 9 s (`toast(m, ms)`). El
  aviso de 2,4 s en el celular pasaba de largo. Con 401 dice que se venció la
  sesión; el borrador sigue anotado y se ofrece al volver a entrar.
- `.toast` lleva `width:max-content`: con `left:50%` la caja solo dispone de
  media pantalla y un aviso largo salía de dos palabras por renglón.
- **El panel se pone al día solo al volver a la pestaña** (`ponerseAlDia()`, en
  `focus` y `visibilitychange`). Con el panel abierto en la computadora y el
  dueño cargando desde el celular, la computadora mostraba la lista vieja y, al
  guardar cualquier cosa, pisaba lo del celular. Solo se refresca si no hay
  nada a medio hacer (`ocupado()`: cambios pendientes, formulario abierto, una
  casilla en uso). **No hay control de versiones entre aparatos**: si dos
  editan a la vez con cambios pendientes, vale el último que guarda.
- Como ahora hay un respaldo por producto aceptado, se conservan **300** en vez
  de 100.
- El **borrador** sigue: cada `marcarSucio()` lo anota en `localStorage`
  (`lc_borrador`, con 700 ms de espera) y al volver el panel ofrece
  recuperarlo. `marcarLimpio()` lo borra.
- ⚠️ **"Recuperar" ya no pone el borrador tal cual** (13/10/2026). El borrador
  es una copia ENTERA del catálogo sacada en otro momento: puesta entera
  borraba lo que se cargó después desde otro aparato y pisaba un producto si
  dos compartían número. `compararBorrador()` mira qué trae: los productos
  **nuevos** se recuperan siempre (con número nuevo si el suyo ya se usó); si
  el borrador es **viejo** —a lo guardado le sobran productos, o un número
  ahora es de otro— solo se le creen esos, no sus precios ni sus datos de
  tienda. **Recuperar nunca borra**, y guarda solo. El cartel nombra los
  productos ("Quedó 1 producto sin guardar: «…»"); si no hay nada que valga
  la pena traer, no aparece.
- El borrador pendiente **queda anotado hasta que se contesta** el cartel
  (`olvidarBorrador()` lo vuelve a escribir si hay uno esperando). Antes vivía
  solo en memoria y cualquier recarga lo perdía.
- **El panel se actualiza solo cuando cambia su código** (`buscarVersionNueva()`).
  `api/quien-soy` informa `version` (la fecha de `admin.html`); la página la
  aprende al abrirse y la vuelve a preguntar al volver a la pestaña y cada 2
  min; si cambió y no está `ocupado()`, se recarga. `admin.html` sale con
  `Cache-Control: no-store`: con `no-cache` el celular guardaba copia y al
  rearmar una pestaña descartada usaba esa, sin preguntar. Lo pidió el dueño
  de la PC: "cierre la página y ábrala de nuevo" no es una instrucción para el
  comerciante. **Necesita `serve.js` reiniciado**; con un servidor que no
  informa versión no hace nada. El inventario todavía NO tiene esto.
- ⚠️ El borrador hay que **leerlo antes** de `marcarLimpio()`, que lo borra, y guardarlo
  en `borradorPendiente`: para cuando el admin toca "Recuperar", el de `localStorage`
  ya no está. Por eso `cargar()` hace `leerBorrador()` primero.
- `guardarBorrador()` llama a `recogerTienda()`: sin eso, lo que se edita en la pestaña
  "Tienda y envíos" no entra en `CFG` hasta el guardado y el borrador lo perdía.
- El pie del diálogo dice una sola cosa: que Aceptar guarda. El par
  `si-ancho`/`si-angosto` sigue en el botón 💾, que en la computadora vive en la
  cabecera y en el celular baja como barra fija al pie.

## Panel en el celular (23/08/2026)
Todo vive en un solo `@media(max-width:560px)`; la computadora no cambia.

|  | antes | ahora |
|---|---|---|
| cabecera | 275 px | 108 px |
| barra de herramientas | 198 px | 44 px |
| hasta el primer producto | 589 px | 184 px |
| alto de cada producto | 101 px | 73 px |
| productos visibles | 3 | 8 |

- **La tabla deja de ser tabla**: cada producto es una grilla de dos renglones. El
  nombre ocupa el primer renglón entero (columnas 2 a 4) y el `#id · variante` va al
  lado, no debajo; abajo van Bs, Stock y los botones. Antes el nombre compartía fila
  con los botones, le quedaban 158 px y casi todos se partían en dos líneas.
- El corte va en **560 px y no en 520**: la tabla tiene `min-width:520px` y el `.wrap`
  se lleva 32 px, así que entre 521 y 560 sobraban 16 px de scroll lateral.
- ⚠️ `#tabla td` lleva `:not(.oculta-movil)` sí o sí: pesa más que el `.oculta-movil`
  del bloque de 720 px y sin eso reaparecen las columnas que hay que esconder.
- ⚠️ **`backdrop-filter` en el `<header>` rompe cualquier `position:fixed` que cuelgue
  de él.** Crea un bloque contenedor y el elemento se ancla al header, no a la ventana:
  la barra de guardar quedaba flotando a 107 px del techo. En celular va
  `backdrop-filter:none` + fondo opaco (sin desenfoque, el 8% de transparencia deja
  ver los productos pasando por atrás).
- ⚠️ **La clase `ancho` ya estaba tomada** por `.campo.ancho` (los campos que ocupan
  las dos columnas del formulario). Usar `.ancho{display:none}` para textos
  responsivos escondía Nombre, Descripción, Palabras, Fotos y Variantes en el celular.
  Por eso el par se llama **`si-ancho` / `si-angosto`**.
- **Guardar solo existe cuando hay algo que guardar**: `marcarSucio()`/`marcarLimpio()`
  ponen y sacan `body.hay-cambios`, y el CSS cuelga de ahí la barra fija al pie. Antes
  medía 322 px de ancho y el 95% del tiempo estaba apagado.
- **El chip de estado se oculta en celular**: de sus tres textos dos son "no pasa nada"
  y el tercero ya lo dice la barra al aparecer. Eran 116 px repetidos.
- **"+ Nuevo producto" es botón flotante** abajo a la derecha; sube a `bottom:74px`
  cuando aparece la barra de guardar para no taparse.
- El `.pista` (el párrafo "Precio y stock se editan directo en la tabla…") se oculta en
  celular: se lee una vez en la vida y ocupa 35 px para siempre.
- El ancho del filtro de categorías salió del `style=` inline a CSS: un estilo inline
  le gana a cualquier regla sin `!important`, y con `min-width:150px` fijo al buscador
  le quedaban 106 px ("Buscar proc…"). Ahora se reparten 2:1 a favor del buscador.


## Control de versiones (desde el 23/08/2026)
- El proyecto **ya es un repo git**. Antes no lo era: un cambio que saliera mal no
  tenía vuelta atrás. El commit `083efb0` es el punto de partida, con todo tal
  como estaba ese día.
- Fuera del repo por `.gitignore`: `.env` (tiene `SESION_SECRETO`), `publicar/`
  (se regenera), `data/respaldos/` y `data/eventos.jsonl` (datos del comerciante).
- `tienda-publicada.html.bak` se borró (1.3 MB, decía "Tropical Store"). Quedó
  guardado en el primer commit: `git show 083efb0:tienda-publicada.html.bak`.

## Cómo está publicada (24/08/2026)
Detalle completo en **`deploy/COMO-ESTA-PUBLICADA.md`**. El resumen:

- **`https://loscaseritos.com`**, con el panel en `/panel`. Dominio propio, en la
  raíz: nada de subcarpetas, `handle_path` ni `BASE_PATH`.
- **No hay servidor alquilado.** Corre en esta computadora (`apolcalipsis`) y sale
  por un **túnel de Cloudflare** (`cloudflared`, servicio de Windows). El túnel se
  llama `moto-ivir` y publica los dos sitios: `motoivir.com` → :3000 y
  `loscaseritos.com` → :3001. Un túnel admite varias rutas.
- Por eso acá **no hay** registros A, ni Caddy, ni certificados, ni systemd.
  Cloudflare pone el HTTPS.
- Se prende con **`INICIAR.bat`** y vive mientras esa ventana esté abierta.
- ⚠️ **Con el túnel, todas las visitas llegan desde `127.0.0.1`**, porque
  `cloudflared` corre en la misma máquina. La IP real viene en `CF-Connecting-IP`
  y `ipDe()` la lee; necesita `TRAS_PROXY=1`, que ya está en el `.env`. Sin eso el
  freno de 6 intentos es un cupo único para todos y seis fallos de cualquier bot
  dejan al comerciante 10 min afuera. NO combinar `TRAS_PROXY=1` con `--red`.
- `motoivir.com/caseritos` ya no sirve la tienda: `MOTO-IVIR/src/server.js` la
  reenvía con un **301** a `loscaseritos.com` conservando la consulta, porque hay
  links viejos dando vueltas por WhatsApp. Los dos proyectos quedaron
  **desacoplados**: la tienda no vive más dentro de MOTO-IVIR.
- Para mudarla a un VPS algún día: `deploy/DESPLIEGUE.md`.

## Versión Cloudflare: `cloudflare/` (15/10/2026)
⚠️ **DESDE EL 15/10/2026 LA TIENDA DE VERDAD ES LA DE CLOUDFLARE.**
`https://loscaseritos.com` es un Custom Domain del Worker `loscaseritos` (cuenta
Cloudflare del dueño). La ruta se borró del túnel `moto-ivir`, que sigue con
`motoivir.com` → :3000 y `automototropico.com` → :3002. La dirección `workers.dev`
quedó apagada. Los datos de verdad (catálogo, fotos, inventario) están en el
Durable Object, NO en `productos.json` ni en `data/` de esta carpeta: esos archivos
quedaron como la foto del 15/10. **No abrir `INICIAR.bat`**: lo que se cargue en la
PC no llega a la nube. Para traer los datos a la PC: `cloudflare/BAJAR-RESPALDO.bat`.
Cambios de código → `cloudflare/PUBLICAR.bat`. Todo en **`cloudflare/LEEME.md`**.

- Worker (`cloudflare/src/worker.js`, la lista blanca) + **un Durable Object con
  SQLite** (`cloudflare/src/tienda.js`) que guarda catálogo, fotos, eventos e
  inventario. No D1: el DO tiene SQLite **sincrónico** y transacciones, así
  `inventario/operaciones.js` corre **sin cambios** a través de
  `cloudflare/src/base.js` (misma forma que `node:sqlite`).
- ⚠️ **La capa HTTP está copiada** en `tienda.js` (la de la PC escribe archivos).
  Ruta nueva en `serve.js` o `inventario/servidor.js` → agregarla también allá.
  Archivo público nuevo → `cloudflare/herramientas/preparar.cjs` + lista blanca de
  `worker.js`.
- Para que el mismo código cargue en Cloudflare se tocó, sin cambiar nada en la PC:
  `inventario/db.js` (pide `node:sqlite` recién en `abrir()`, `enTransaccion` usa
  `db.transaccion` si existe, exporta `ESQUEMA`/`migrar`, `PRAGMA user_version`
  tolerante porque allá da "not authorized"), `operaciones.js` (`HASH_DE_RELLENO`
  perezoso: en Cloudflare no se puede generar azar al cargar un módulo;
  `sincronizarCatalogo` acepta el catálogo ya leído) y `src/seguridad.js` (sin
  `setInterval` en Cloudflare).
- Pruebas: `node inventario/prueba.js` (63) **y** `cloudflare/PROBAR.bat` (20, levanta
  `wrangler dev` con datos de mentira). Correr las dos después de tocar
  `inventario/`, `src/seguridad.js` o `cloudflare/src/`.
- La verificación de clave (scrypt N=16384) corre en el **Durable Object**: medido en
  Cloudflare, un login con usuario inexistente (dos scrypt) gastó 79 ms de CPU con
  outcome `ok`; el Worker, 1 ms. El tope de 10 ms del plan gratis no lo cortó. Si
  algún día aparece **Error 1102** al entrar, es eso: Workers Paid o bajar el hash.
- `wrangler tail loscaseritos --format json` muestra `cpuTime` por pedido, del Worker
  y del Durable Object por separado.

## Repaso a fondo del 24/08/2026 (98 pruebas)
Se probó API, seguridad, panel y tienda de punta a punta. Lo que apareció:

- ⚠️ **"Salir" no cerraba nada.** Solo borraba la cookie del navegador; el token
  seguía siendo válido, así que quien lo tuviera copiado entraba igual. Ahora
  `crearSesion()` le pone la hora de nacimiento (`n`) y `revocarSesiones()` anota
  la hora del último Salir en `data/sesiones-cortadas`: toda sesión anterior a esa
  hora queda muerta. Va a un archivo para que el corte sobreviva a los reinicios.
  Hay un solo comerciante por tienda, así que un corte global alcanza.
- ⚠️ **`{"productos":[]}` borraba la tienda entera.** El archivo no es solo la lista
  de productos: adentro están categorías, pueblos de envío, cupones y los datos del
  negocio. `guardarCatalogo()` ahora exige `tienda`, `contacto`, `categorias` y
  `envios`, y que haya al menos una categoría y un pueblo. **Pasó de verdad durante
  las pruebas** — se recuperó del commit.
- **Freno de mano al guardar**: si un guardado deja menos de la mitad de los productos
  que había (y había 5 o más), el servidor responde **409** con `confirmable:true` en
  vez de obedecer. El panel lo convierte en una pregunta y reintenta con
  `?confirmar=1`. Perder 20 productos de golpe casi siempre es un accidente.
- ⚠️ **El freno de intentos se esquivaba con `X-Forwarded-For`.** Se tomaba el primer
  valor de la cadena, que lo escribe el cliente: mandando una IP distinta en cada
  intento se probaban claves para siempre (12 de 12 pasaron). Y no alcanzaba con estar
  detrás de Caddy, porque Caddy **agrega** la IP real al final de la lista que ya venía.
  Ahora la cabecera solo se mira si `cfg.TRAS_PROXY`, y se toma el **último** valor.
  `TRAS_PROXY` sale de `MODO=produccion`; se fuerza con `TRAS_PROXY=1` o se apaga con `0`.
- **Un cuerpo pasado de tamaño cortaba la conexión** sin contestar: `leerCuerpo()` hacía
  `req.destroy()` y el catch ya no tenía dónde escribir. Ahora devuelve **413** con
  mensaje y recién corta cuando la respuesta salió (`res.on('finish')`).
- **Las fotos descartadas no siempre se barrían.** El evento `close` del `<dialog>` es
  asincrónico: abriendo otro producto rápido, `editar()` vaciaba la lista pendiente
  antes de que corriera. Ahora `cerrarPasadaDeFotos()` no mira si se aceptó o canceló
  —borra lo que no quedó puesto en ningún producto de `CFG`— y se llama desde tres
  lados: al aceptar (sincrónico), en el `close`, y al abrir el siguiente producto.
- **`<img src="">` en la ficha**: con src vacío el navegador pide la **página entera**
  como si fuera una imagen. Una descarga de más en cada visita, y con datos móviles
  eso se paga. Se quitó el atributo; lo pone `pintarGaleria()`.
- **`imgFalla()` apilaba emojis**: al pasar de una foto a otra insertaba un div nuevo
  cada vez. Ahora es idempotente (`.sin-foto`) y `pintarGaleria()` limpia el anterior.
- El botón flotante tapaba la barra de guardar: el override iba con
  `body.hay-cambios #btnNuevo` (sin `.flotante`).

### Al probar en el navegador, cuidado con esto
- **`getComputedStyle` se atrasa un ciclo** dentro de la misma ejecución: después de
  tocar una clase, la primera lectura devuelve el valor viejo. Medir en llamadas
  separadas, o se diagnostican bugs que no existen (perdí un buen rato con eso).
- Y peor: **si la ventana no está pintando** (pestaña de fondo, vista previa
  cerrada), el navegador ni siquiera recalcula los estilos de los hijos. Las
  variables de `:root` sí responden, pero `.card` y compañía devuelven los
  valores del tema anterior. Parecía que el tema dorado no se aplicaba y estaba
  perfecto. **Para medir estilos hay que recargar la página con el tema ya
  puesto**, no cambiarlo en caliente.
- **Los `confirm()` se cancelan solos** en modo automático: hay que sustituirlos antes
  de probar `limpiarFotos()`, `borrar()` o `vaciarCarrito()`.
- **`pkill` no mata procesos en Windows.** Quedó un servidor vivo en el 4199 media
  sesión. Va `Get-NetTCPConnection -LocalPort N | Stop-Process`.
- Los eventos de analítica de las pruebas se van a `data/eventos.jsonl` y ensucian la
  pestaña "Qué buscan". Conviene filtrarlos por fecha al terminar.

## Inventario y stock (12/10/2026)
Hay un **sistema de inventario y ventas** para las cuatro tiendas (Ivirgarzama,
Chimoré, Entre Ríos y Shinahota, que entró el 02/12/2026). Vive en **`inventario/`** y se abre en
**`https://loscaseritos.com/inventario`**: `serve.js` hace `require` de
`inventario/servidor.js` y le pasa todo lo que llega a `/inventario/`. Mismo
programa, mismo puerto (3001), mismo túnel. Comparte con la tienda el `.env`,
`src/config.js`, `src/seguridad.js` y `data/`; su base es
`data/inventario/inventario.db`. Documentación: `inventario/LEEME.md`. Pruebas:
`node inventario/prueba.js` (62, con base y catálogo temporales, lo levanta
suelto en el 3999).

- **Lo decidió el dueño el 12/10/2026**: las otras tiendas tienen que entrar
  desde su pueblo. Antes era un servidor aparte (3003) que solo contestaba en
  esta PC, y antes todavía vivía en otra carpeta (`..\productos-inventario`,
  ya borrada).
- El inventario tiene **sus propios usuarios, su cookie (`inv_sesion`) y su
  lista cerrada de archivos**. Nada de `/inventario/` pasa por `tienePermiso()`
  ni por la lista blanca de la tienda: el desvío va antes, apenas después del
  corte de `..` y `\`.
- ⚠️ **La pantalla del inventario pide todo con rutas relativas** (`api/ventas`).
  Con barra adelante el pedido cae en `/api/` de la TIENDA. Y `/inventario` sin
  barra final va por 301, por lo mismo que `/axie`.
- ⚠️ **`sw.js` deja afuera `/inventario`**. Si no, el caché de la tienda
  guardaba ventas, costos y stock en el teléfono de la vendedora, y sin señal
  le mostraba un stock viejo como si fuera el de ahora.
- ⚠️ **Comparten programa: un error sin atajar en el inventario tira también
  la tienda.** `manejar()` atrapa lo suyo y `serve.js` lo envuelve otra vez. Si
  el inventario no carga al arrancar, la tienda arranca igual y `/inventario/`
  da 503.
- `/inventario/` sigue en `NUNCA` por las variantes que el desvío no agarra:
  en Windows `/Inventario/servidor.js` es el mismo archivo.
- El freno de intentos de clave del inventario está **prendido** (estuvo
  apagado del 12 al 13/10/2026 con `INV_FRENO_INTENTOS=0`; no volver a
  apagarlo: para una clave olvidada está `CAMBIAR-CLAVES.bat`).
- **Encargado de inventario (02/12/2026)**: tercer tipo de usuario, entre el
  dueño y la vendedora. Recibe, cuenta, pasa mercadería y ve el historial en
  TODAS las tiendas (elige la tienda arriba, como el dueño). **No cobra, no tiene
  caja, no anota gastos** y no ve costos, ganancias, precios ni usuarios: es la
  separación de tareas — si falta plata no pasó por ella, si falta mercadería
  responde ella. Las reglas: `manejaStock()` y `manejaPlata()` en
  `operaciones.js`. ⚠️ Los chequeos de rol van por **lista de permitidos**
  (`rol === 'dueno'`, `rol !== 'dueno'`), nunca `rol === 'vendedor'`: con un
  tercer rol, "no es vendedor" pasaba a significar "es dueño".
- ⚠️ **Agregar el rol obligó a rehacer la tabla `usuarios`** (`rehacerUsuarios()`
  en `db.js`): el `CHECK (rol IN ...)` vive dentro de la tabla y SQLite no deja
  cambiarlo. Las otras tablas apuntan a `usuarios` y Cloudflare no deja apagar
  las claves foráneas: va con `PRAGMA defer_foreign_keys`, copiando las filas
  con el MISMO número (si no, la cuenta de huérfanos no vuelve a cero y no
  confirma). Probado en la nube local con
  `node cloudflare/herramientas/prueba-migracion.cjs` (base vieja → código nuevo).
  Corre sola al arrancar si la tabla no dice `'encargado'`.
- ⚠️ **La vendedora no ve totales en plata en "Ventas de hoy"** (04/12/2026):
  solo cuántas ventas y la lista. Con "Efectivo cobrado Bs 1.500" arriba
  copiaba ese número en el cierre "a ciegas" y el cierre no servía. `veTotales`
  en `app.js`. El dueño ve todo igual.
- **Prueba final de punta a punta**: `node cloudflare/herramientas/prueba-final.cjs`
  (26): un día de trabajo del dueño, la encargada y dos vendedoras sobre la
  versión Cloudflare local, con lo que cada uno NO puede hacer. `--quedar` la
  deja prendida en el 8795 para mirar las pantallas.
- **En el celular (≤560px) Stock, Movimientos y Productos son tarjetas**: el
  nombre en una línea con "…" (tocar la fila la abre: `abrirAlTocar()`), las
  tiendas una sola vez arriba y fijas (`--cab` = alto del encabezado, lo mide un
  ResizeObserver). En Vender el nombre va en 2 líneas: ahí no se ahorra lugar.
- **Tiendas**: `TIENDAS_INICIALES` en `db.js`; `asegurarTiendas()` agrega las
  que falten por nombre (así entró Shinahota como #4 sin mover las otras). El
  dueño también crea tiendas desde Usuarios → "+ Nueva tienda"
  (`POST /api/tiendas`, `crearTienda()`). No se borran.
- **Cierre de caja y reportes** (pestañas Caja y Reportes): el cierre es POR
  PERSONA, no por tienda, porque hay turnos; a la vendedora no se le manda
  cuánto efectivo tendría que haber. Detalle en `inventario/LEEME.md`.
- **Claves olvidadas**: `CAMBIAR-CLAVES.bat` (`herramientas/cambiar-clave.cjs`)
  pone una nueva para el panel (`.env`, pide reiniciar) o para un usuario del
  inventario (vale en el momento). Las claves no se pueden recuperar.
  ⚠️ **Opción 3 = el inventario EN LA NUBE** (05/12/2026): usuario, clave o
  los dos, de cualquiera, dueño incluido. Era el agujero: si el dueño se
  olvidaba su clave nadie se la podía cambiar desde la web, y la opción 2
  solo toca la base de la PC. Va por `/__acceso` (Durable Object) con
  `.carga-secreto`, manda el RESUMEN de la clave (`op.cambiarAcceso()` exige
  formato `s1.`), y corta las sesiones. NO resolverlo "volviendo a la
  pantalla de crear dueño": en internet se la quedaría el primero que llegue.
- La cuenta del dueño solo se puede crear desde esta PC por `localhost`
  (`esLocal()` mira las cabeceras de Cloudflare, no solo la IP).
- De paso: `decodeURIComponent` reventaba con un `%` mal armado, sin nadie
  que lo atajara. Ahora da 400.

Cada dato tiene un solo dueño:
- **Productos, nombres y precios → este panel** (`productos.json`). El
  inventario los lee y se pone al día solo; allá quedan bloqueados.
- **Stock → el inventario.** Deja `stock-inventario.json` al lado del catálogo
  con el stock de UNA tienda (la que despacha los pedidos online; hoy
  Ivirgarzama, se cambia con `INV_TIENDA_WEB` en el `.env`).

Lo que cambió acá:
- `serve.js` → `catalogoConStock()`: al servir `/productos.json` pisa el `stock`
  de los productos que figuran en ese archivo y les agrega `stockInv: true`.
  **El archivo `productos.json` no se toca.** `guardarCatalogo()` saca
  `stockInv` antes de escribir.
- `admin.html`: la casilla de stock de un producto con `stockInv` sale
  bloqueada (tabla y diálogo). Escribir ahí ya no cambiaba nada.
- ⚠️ **Lo que el inventario todavía no contó sigue con el número del panel.**
  "No figura en el archivo" no es 0: si lo fuera, prender el inventario
  dejaría toda la tienda en "agotado".
- ⚠️ **Sin `stock-inventario.json` la tienda anda exactamente como antes.**
  Borrarlo es la forma de volver al stock a mano. Si está roto, se ignora.
- ⚠️ **No escribir el stock dentro de `productos.json`**: el panel guarda ese
  archivo entero desde lo que tiene en memoria y lo pisaría con el de hace un
  rato. Por eso va en un archivo aparte.
- Pendiente: las **variantes** (el inventario no las conoce y cobra el precio
  base).

### Lo que se borra y lo que vuelve (revisión del 13/10/2026, noche)
Salió de simular el recorrido del dueño: borrar todos los productos de muestra
del panel y cargar los suyos.
- ⚠️ **Borrar un producto en el panel lo da de baja en el inventario, SALVO
  que quede mercadería.** Antes solo se desvinculaba y quedaba activo: el dueño
  borró los 14 de muestra y en el mostrador seguían saliendo todos para vender.
  Ahora `sincronizarCatalogo()` mira el stock: si en alguna tienda la suma no
  es 0 (también un negativo sin aclarar), se suelta y se sigue vendiendo; si no
  queda nada, `activo = 0`. No se borra nada: vuelve con "Mostrar los dados de
  baja" o cargándolo de nuevo en la web.
- ⚠️ **Vincular por nombre reactiva.** Un producto dado de baja que se volvía a
  cargar en la web con el mismo nombre quedaba vinculado pero inactivo: salía
  en la tienda web y en el mostrador no existía, ni para venderlo ni para
  recibirlo (la lista no muestra los dados de baja).
- **El inventario se entera en el momento**: `/api/guardar` llama a
  `inventario.alDia()`. Antes esperaba al próximo pedido al inventario, y
  mientras tanto la web mostraba el stock viejo de un producto recién vinculado.
- La regla vale desde que se desvincula. Los que ya estaban sueltos de antes
  no se tocan solos: el 13/10 se dieron de baja a mano los 9 de muestra que
  nunca tuvieron movimientos. Quedaron activos y sueltos, con stock de pruebas:
  platos, Sartén, Juego de ollas y Zimba.
- **Botón Eliminar** en Productos del inventario (`eliminarProducto()`): sin historial borra, con historial da de baja. No existe para los 🌐. **El 14/10/2026 se dejó todo en limpio**, a pedido: catálogo e inventario con un solo producto (la Hidrolavadora, web #15 / inventario #16) y sin ventas, movimientos ni cierres de prueba. Respaldo de antes: `data/inventario/respaldos/antes-de-limpiar-*.db` y `data/respaldos/productos-antes-de-limpiar-*.json`; las 25 fotos sin uso están en `data/respaldos/borrada-*`. Para borrar el historial hubo que sacar los disparadores un momento dentro de la transacción y volver a ponerlos tal cual.
- **Botón Eliminar en Usuarios** (`eliminarUsuario()`): mismo criterio. Sin historial borra; con historial da de baja y corta sesiones. No aparece en la fila propia.
- Pruebas: `node inventario/prueba.js` (63).

## Revisión del 13/10/2026: lo que se encontró y se arregló
- ⚠️ **Una cookie mal armada apagaba todo el programa.** `leerCookies()` hace
  `decodeURIComponent`, que revienta con `%E0%A4%A`; `tienePermiso()` lo
  llama fuera de todo `try`, y el manejador era `async`: el error no lo
  atajaba nadie y Node cierra el proceso. Una visita a `/panel` con esa
  cookie tiraba tienda e inventario. Ahora `leerCookies` ignora la cookie
  ilegible **y** el manejador (`atender()`) va envuelto en un `.catch` que
  contesta 500. **Todo manejador `async` nuevo va con red abajo.**
- ⚠️ **`http://` abría igual que `https://`.** Ahora, si Cloudflare avisa que
  el visitante entró por http (`X-Forwarded-Proto` o `CF-Visitor`), se
  redirige con 301. Solo con `TRAS_PROXY`; en localhost no hay cabecera y no
  se toca. De paso: HSTS de un mes, `X-Frame-Options: SAMEORIGIN`.
- ⚠️ **Un número de producto no se reutiliza.** El panel numeraba "el más
  alto + 1": borrando el #1 y creando otro, el nuevo volvía a ser #1 y el
  inventario (que reconoce por ese número) le pasaba el stock, el costo y el
  historial del borrado. Ahora el catálogo guarda `ultimoId`, el panel
  numera desde ahí y `guardarCatalogo()` rechaza un producto nuevo con un
  número ya usado. (Borrar y crear en la MISMA guardada no se distingue de
  un cambio de nombre: eso lo cubre el panel, no el servidor.)
- `sitemap.xml` y `robots.txt` se rehacen solos al guardar el catálogo
  (`generar-sitemap.js` ahora exporta `generar()`). Listaban 25 productos
  cuando quedaban 4. `SIN_SITEMAP=1` es para las pruebas.
- Se guardan los últimos 300 respaldos del catálogo, no todos para siempre
  (eran 100 hasta que Aceptar empezó a guardar solo).
- Salieron los restos del juego (`/axie`) de `serve.js` y `sw.js`. El corte
  de los dos puntos seguidos y la barra invertida se queda: protege a toda la tienda.
- En el inventario (detalle en `inventario/LEEME.md`): variantes de precio,
  devoluciones en la caja, cerrar la caja de otro, alerta de entradas y de
  gastos, cada uno cambia su clave, gastos y retiros de caja, traspasos
  entre tiendas. 55 pruebas.

## Pendientes
- **El catálogo ya es el del comerciante** (14/10/2026): los de muestra se borraron. Quedan restos del nombre viejo: el cupón `TROPI10`, y dirección y horario por confirmar.
- Iconos PWA en PNG (192/512); hoy son SVG.
- Fotos a WebP.
- Registrar el nombre en Facebook / TikTok / Instagram para que coincida con la web.
- **Que la tienda no dependa de esta computadora**: hoy vive mientras el
  `INICIAR.bat` esté abierto y la PC prendida. Un VPS (~5 USD/mes) lo resuelve —
  `deploy/DESPLIEGUE.md`. No es urgente, pero es el techo del montaje actual.
- **Paso 4 pendiente**: multi-tienda (varios comerciantes en el mismo servidor, cada
  uno con su usuario y su carpeta de datos). Recién cuando haya un segundo cliente.
