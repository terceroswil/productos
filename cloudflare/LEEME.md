# ☁️ Los Caseritos en Cloudflare

La misma tienda (página, panel e inventario de las cuatro tiendas) corriendo en
Cloudflare en vez de en la PC. Cuando esté publicada, `loscaseritos.com` no
depende de que la computadora esté prendida, ni de la luz ni del internet de
la casa.

**Nada de esto toca la tienda de la PC.** Mientras no hagas el paso 6, la
tienda de verdad sigue siendo la de siempre (`INICIAR.bat`) y la de la nube es
una copia para probar.

> ✅ **EN LA NUBE desde el 15/10/2026: todos los pasos hechos.**
> **https://loscaseritos.com** sale de Cloudflare (panel en `/panel`,
> inventario en `/inventario`). La ruta `loscaseritos.com` se borró del túnel
> `moto-ivir`, que sigue publicando `motoivir.com` (:3000) y
> `automototropico.com` (:3002) desde la PC. La dirección de prueba `workers.dev`
> quedó apagada (`"workers_dev": false` en `wrangler.jsonc`).
> ⚠️ **Ya no se abre `INICIAR.bat`**: una venta anotada en la PC no llega a la nube.

---

## Cómo está armado

```
Visitante → Cloudflare → Worker (src/worker.js) ─┬─ páginas: publico/  (las copia herramientas/preparar.cjs)
                                                 └─ datos: Durable Object (src/tienda.js)
                                                      SQLite con catálogo, fotos, estadísticas e inventario
```

| Pieza | Qué hace |
|---|---|
| `src/worker.js` | La puerta. Decide qué se ve y quién lo ve (la misma lista blanca de `serve.js`). |
| `src/tienda.js` | Los datos y el panel. Hace lo que hacían `serve.js` e `inventario/servidor.js`. |
| `src/base.js` | Hace que la base de Cloudflare se use igual que el SQLite de la PC. |
| `publico/` | Copia de las páginas. **No se edita acá**: se edita en la carpeta de la tienda y se publica. |

⚠️ **Las reglas del inventario son el MISMO archivo** que en la PC
(`inventario/operaciones.js`). Un arreglo ahí vale para los dos lados.

---

## Subirla por primera vez

### 1. Conectar esta PC con tu cuenta de Cloudflare (una sola vez)

En una terminal, dentro de esta carpeta (`cloudflare`):

```
npx wrangler login
```

Se abre el navegador: entrás con tu cuenta de Cloudflare (la de los dominios)
y tocás **Allow**. Esto lo tenés que hacer vos, no Claude.

### 2. Publicar → doble clic en `PUBLICAR.bat`

La primera vez Cloudflare puede preguntar por un subdominio `workers.dev` para
tu cuenta: elegí uno (por ejemplo `caseritos`). Al final aparece la dirección
de prueba:

```
https://loscaseritos.TU-CUENTA.workers.dev
```

Anotala, la vas a usar en los pasos que siguen.

### 3. Pasar las claves → doble clic en `SUBIR-CLAVES.bat`

Sube las **mismas claves de la PC**: el usuario y la clave del panel, y el
secreto de las sesiones del inventario. Las vendedoras y el dueño entran con
las claves de siempre. No se muestra ninguna clave en pantalla.

Crea además `cloudflare/.carga-secreto`, una clave nueva que solo sirve para
subir y bajar datos. **No la compartas ni la subas a ningún lado.**

### 4. Subir los datos → doble clic en `SUBIR-DATOS.bat`

Pega la dirección del paso 2. Sube todo lo de la PC: productos, fotos,
estadísticas y el inventario completo (usuarios, ventas, movimientos, cierres).
Se puede hacer con la tienda de la PC prendida.

### 5. Probar una o dos semanas

Abrí la dirección `workers.dev` en el celular:

- la tienda: `https://loscaseritos.TU-CUENTA.workers.dev`
- el panel: `.../panel`
- el inventario: `.../inventario`

⚠️ **Mientras probás, lo que hagas en la nube es de prueba.** Las ventas de
verdad se siguen anotando en la PC. El día del paso 6 se sube todo de nuevo
desde la PC y lo de prueba se reemplaza.

Si algo no te gusta, no pasa nada: la tienda de verdad nunca dejó de ser la
de la PC. Para borrar la copia de la nube: Cloudflare → Workers & Pages →
`loscaseritos` → Settings → Delete.

---

## 6. Pasar `loscaseritos.com` a la nube (cuando te convenza)

Hacelo en un horario tranquilo: son unos 15 minutos.

1. **Avisá a las tiendas** que no cobren por el sistema durante esos minutos.
2. **Subí los datos frescos**: `SUBIR-DATOS.bat` y respondé **S** a
   "¿Reemplazar?". Así la nube queda con las ventas de hoy.
3. **Sacá el dominio del túnel**: Cloudflare → Zero Trust → Networks →
   Tunnels → `moto-ivir` → Public Hostnames → borrar `loscaseritos.com`.
   ⚠️ **No toques `motoivir.com`**: ese sigue saliendo de la PC.
4. **Borrá el registro DNS viejo**: Cloudflare → `loscaseritos.com` → DNS →
   borrar el registro `CNAME loscaseritos.com → ...cfargotunnel.com`. Si
   queda, el paso siguiente da error.
5. **Conectá el dominio al Worker**: Workers & Pages → `loscaseritos` →
   Settings → Domains & Routes → Add → **Custom Domain** →
   `loscaseritos.com`. Si usás `www.loscaseritos.com`, agregalo igual.
6. Abrí `https://loscaseritos.com`, entrá al panel y al inventario y probá
   una venta.
7. **Cerrá la ventana de `INICIAR.bat`** y no la vuelvas a abrir: si
   alguien vende en la PC, esa venta no llega a la nube.

### Volver a la PC

1. `BAJAR-RESPALDO.bat` con `https://loscaseritos.com`: baja todo a
   `data/respaldos-nube/FECHA/`.
2. Con la tienda de la PC **cerrada**, copiá desde esa carpeta:
   - `productos.json` → a la carpeta de la tienda
   - `img/` → a la carpeta de la tienda
   - `inventario.db` → a `data/inventario/` (borrando antes
     `inventario.db-wal` e `inventario.db-shm`)
3. En Cloudflare: sacá el Custom Domain del Worker y volvé a agregar
   `loscaseritos.com` en el túnel `moto-ivir`, apuntando a
   `http://localhost:3001`.
4. Prendé la tienda con `INICIAR.bat`.

---

## El día a día, ya en la nube

| Quiero... | Hago... |
|---|---|
| Cambiar precios, productos o fotos | Desde el panel, como siempre. No hace falta publicar nada. |
| Cambiar el diseño de la tienda o del panel | Edito `tienda-publicada.html` / `admin.html` en la carpeta de la tienda y doble clic en `PUBLICAR.bat`. |
| Cambiar reglas del inventario | Edito `inventario/operaciones.js`, corro `node inventario/prueba.js` y `PROBAR.bat`, y después `PUBLICAR.bat`. |
| Tener una copia en la PC | `BAJAR-RESPALDO.bat`. **Conviene una vez por semana.** |
| Ver errores | Cloudflare → Workers & Pages → `loscaseritos` → Logs. |

`PUBLICAR.bat` sube las páginas y el programa; **los datos no se tocan**.

---

## Diferencias con la PC

- **El panel siempre pide clave.** No existe el "abrir sin clave desde esta
  computadora": en la nube no hay "esta computadora".
- **La cuenta del dueño del inventario no se crea en la nube.** Llega con
  `SUBIR-DATOS.bat`. Si algún día se arranca de cero, se crea en la PC y se
  sube.
- **Las copias del inventario ya no se hacen cada hora en el disco.**
  Cloudflare guarda la base en varios lugares a la vez, y además están los
  respaldos de `BAJAR-RESPALDO.bat`.
- **Las fotos borradas desde el panel quedan 30 días** en una papelera (no se
  muestran) y después se borran solas.
- **Claves**:
  - Vendedoras y encargada: las cambia el dueño desde el inventario (Usuarios).
  - **El dueño que olvidó su clave o su usuario** (nadie más se la puede
    cambiar desde la web): `CAMBIAR-CLAVES.bat`, **opción 3**. Cambia usuario,
    clave o los dos de cualquier persona del inventario EN LA NUBE, vale en el
    momento y corta sus sesiones. Va por la ruta `/__acceso` con
    `.carga-secreto` (la misma de BAJAR-RESPALDO), así que solo anda en esta
    PC; manda el resumen de la clave, nunca la clave. Es también la única
    forma de cambiar un **nombre de usuario** (la web no lo deja).
  - La del panel: en la PC con `CAMBIAR-CLAVES.bat` (opción 1) y después
    `SUBIR-CLAVES.bat`.
  - La opción 2 cambia la base de la PC, que ya no es la de verdad.

---

## Costos y límites

Entra en el **plan gratis** de Cloudflare con mucho margen: 100.000 visitas
por día, y 5 GB de base de datos (hoy los datos pesan menos de 1 MB).

**La entrada con clave, medida en Cloudflare (15/10/2026):** comprobar una
clave es lento a propósito, para que nadie pueda adivinarlas. Se temía que
pasara el límite de 10 ms de cálculo del plan gratis, pero ese cálculo corre
en el Durable Object, no en el Worker: el caso más pesado gastó 79 ms y
terminó normal. El Worker gastó 1 ms. Si algún día al entrar apareciera
**"Error 1102"**, la salida es **Workers Paid** (5 dólares por mes) o pedirle
a Claude que baje el costo del cálculo.

---

## Para el que programa

- `PROBAR.bat` (= `node herramientas/prueba.cjs`) levanta la versión
  Cloudflare en local con datos de mentira y recorre tienda, panel e
  inventario: 19 comprobaciones. Correrla junto con `node inventario/prueba.js`
  después de tocar `inventario/`, `src/seguridad.js` o `cloudflare/src/`.
- **Si se agrega una ruta** en `serve.js` o en `inventario/servidor.js`,
  hay que agregarla también en `src/tienda.js`: la capa HTTP está copiada,
  porque la de la PC escribe en archivos.
- **Si se agrega un archivo público** a la tienda, hay que sumarlo a
  `herramientas/preparar.cjs` (qué se copia) y a `src/worker.js` (la lista
  blanca).
- Para probar con los datos reales en local:
  `node herramientas/secretos.cjs local`, después `npx wrangler dev` y
  `node herramientas/subir-datos.cjs http://127.0.0.1:8787`.
