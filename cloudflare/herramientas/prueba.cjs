/* ══════════════════════════════════════════════════════════════════════
   Prueba completa de la versión Cloudflare, en esta PC

       node herramientas/prueba.cjs

   Levanta la tienda de Cloudflare en local (wrangler dev, puerto 8798) con
   datos y claves DE MENTIRA en una carpeta temporal: no toca la tienda de
   la PC ni la de la nube. Carga datos, recorre tienda, panel e inventario,
   y verifica que las trabas de seguridad sigan en pie. Al final borra todo.

   Correrla después de cualquier cambio en cloudflare/src/, en
   inventario/operaciones.js o en src/seguridad.js.
   ══════════════════════════════════════════════════════════════════════ */

const assert = require('assert/strict');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const seg = require('../../src/seguridad');

const AQUI = path.join(__dirname, '..');
const PUERTO = 8798;
const BASE = 'http://127.0.0.1:' + PUERTO;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'caseritos-nube-prueba-'));

const CLAVE_PANEL = 'Clave-Del-Panel-9';
const CARGA = crypto.randomBytes(32).toString('hex');
fs.writeFileSync(path.join(TMP, 'vars.env'), [
  'PANEL_USUARIO=caserito',
  'PANEL_CLAVE_HASH=' + seg.hashClave(CLAVE_PANEL),
  'SESION_SECRETO=' + crypto.randomBytes(32).toString('hex'),
  'INV_SECRETO=' + crypto.randomBytes(32).toString('hex'),
  'INV_TIENDA_WEB=ivirgarzama',
  'CARGA_SECRETO=' + CARGA
].join('\n') + '\n');

/* ── un navegador mínimo: guarda las cookies ── */
class Navegador {
  constructor(){ this.cookies = {}; }
  async pedir(metodo, ruta, cuerpo, extra = {}){
    const headers = Object.assign({}, extra);
    const c = Object.entries(this.cookies).map(([k, v]) => k + '=' + v).join('; ');
    if (c) headers.Cookie = c;
    if (cuerpo !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    const r = await fetch(BASE + ruta, { method: metodo, headers, redirect: 'manual',
      body: cuerpo === undefined ? undefined : (typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)) });
    for (const sc of r.headers.getSetCookie ? r.headers.getSetCookie() : []){
      const [par] = sc.split(';');
      const i = par.indexOf('=');
      const v = par.slice(i + 1);
      if (v) this.cookies[par.slice(0, i)] = v; else delete this.cookies[par.slice(0, i)];
    }
    const texto = await r.text();
    let json = null; try { json = JSON.parse(texto); } catch (e) {}
    return { status: r.status, headers: r.headers, texto, json };
  }
  get(ruta, extra){ return this.pedir('GET', ruta, undefined, extra); }
  post(ruta, cuerpo, extra){ return this.pedir('POST', ruta, cuerpo, extra); }
}

/* ── los datos de mentira que se "suben desde la PC" ── */
const FOTO = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');   // un JPEG mínimo
function catalogo(productos){
  return {
    tienda: { nombre: 'Los Caseritos', urlBase: 'https://loscaseritos.com' },
    contacto: { whatsapp: '59170000000' },
    categorias: [{ nombre: 'Hogar' }, { nombre: 'Bebidas' }],
    envios: [{ pueblo: 'Ivirgarzama', costo: 0 }],
    productos
  };
}
const PRODUCTOS = [
  { id: 1, name: 'Zimba', cat: 'Hogar', price: 10, stock: 50, img: ['img/zimba.jpg'] },
  { id: 2, name: 'Cocacola', cat: 'Bebidas', price: 10.5, stock: 100, img: [] },
  { id: 3, name: 'Termo', cat: 'Hogar', price: 85, stock: 3, img: [] }
];
const ahora = Date.now();
const CARGA_INICIAL = {
  catalogo: catalogo(PRODUCTOS),
  fotos: [{ nombre: 'zimba.jpg', base64: FOTO.toString('base64') }, { nombre: 'og.jpg', base64: FOTO.toString('base64') }],
  eventos: [{ ts: ahora - 1000, tipo: 'ver', id: 1, name: 'Zimba' }, { ts: ahora, tipo: 'busqueda', q: 'olla' }],
  sesionesCortadas: 0,
  inventario: {
    tiendas: [{ id: 1, nombre: 'Ivirgarzama', activa: 1 }, { id: 2, nombre: 'Chimoré', activa: 1 }, { id: 3, nombre: 'Entre Ríos', activa: 1 }],
    usuarios: [
      { id: 1, usuario: 'julio', nombre: 'Don Julio', clave_hash: seg.hashClave('Mango-Canasta-7'), rol: 'dueno', tienda_id: null, activo: 1, version_sesion: 1, creado: ahora },
      { id: 2, usuario: 'rosa', nombre: 'Rosa', clave_hash: seg.hashClave('Papaya-Rio-22'), rol: 'vendedor', tienda_id: 1, activo: 1, version_sesion: 1, creado: ahora }
    ]
  }
};

let ok = 0;
async function caso(nombre, fn){
  await fn();
  ok++;
  console.log('  ✔ ' + nombre);
}

let servidor;
let salidaServidor = '';
function apagar(){
  if (!servidor) return;
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(servidor.pid), '/T', '/F'], { stdio: 'ignore' });
    else servidor.kill('SIGTERM');
  } catch (e) {}
  servidor = null;
}

async function arrancar(){
  const wrangler = path.join(AQUI, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  execFileSync(process.execPath, [path.join(__dirname, 'preparar.cjs')], { stdio: 'ignore' });
  servidor = spawn(process.execPath, [wrangler, 'dev', '--port', String(PUERTO), '--ip', '127.0.0.1', '--local-upstream', '127.0.0.1:' + PUERTO,
    '--persist-to', path.join(TMP, 'estado'), '--env-file', path.join(TMP, 'vars.env'),
    '--show-interactive-dev-session=false', '--log-level', 'log'], { cwd: AQUI, stdio: ['ignore', 'pipe', 'pipe'] });
  servidor.stdout.on('data', d => { salidaServidor += d; });
  servidor.stderr.on('data', d => { salidaServidor += d; });
  for (let i = 0; i < 120; i++){
    await new Promise(r => setTimeout(r, 500));
    try { const r = await fetch(BASE + '/robots.txt'); if (r.status) return; } catch (e) {}
  }
  throw new Error('wrangler dev no arrancó');
}

(async () => {
  console.log('\n  Prueba de Los Caseritos en Cloudflare (local, datos de mentira)\n');
  await arrancar();

  const extrano = new Navegador();
  const panel = new Navegador();
  const dueno = new Navegador();
  const rosa = new Navegador();
  const subir = (cuerpo, clave = CARGA) => extrano.post('/__carga', cuerpo, { Authorization: 'Bearer ' + clave });

  await caso('sin datos, el catálogo no existe y la carga sin clave no existe', async () => {
    assert.equal((await extrano.get('/productos.json')).status, 404);
    assert.equal((await extrano.post('/__carga', {})).status, 404);
    assert.equal((await subir({}, 'x'.repeat(64))).status, 404);
    assert.equal((await extrano.get('/__respaldo')).status, 404);
  });

  await caso('la carga desde la PC sube catálogo, fotos, estadísticas e inventario', async () => {
    const r = await subir(CARGA_INICIAL);
    assert.equal(r.status, 200, r.texto);
    assert.equal(r.json.cargado.fotos, 2);
    assert.equal(r.json.cargado.usuarios, 2);
    assert.equal(r.json.inventarioConLaWeb.nuevos, 3, 'el inventario toma los 3 productos de la web');
  });

  await caso('una segunda carga sin --pisar se niega', async () => {
    assert.equal((await subir(CARGA_INICIAL)).status, 409);
  });

  await caso('la tienda abre, con su catálogo y sus fotos', async () => {
    const r = await extrano.get('/');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
    const c = await extrano.get('/productos.json');
    assert.equal(c.json.productos.length, 3);
    const f = await fetch(BASE + '/img/zimba.jpg');
    assert.equal(f.status, 200);
    assert.equal(f.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(Buffer.from(await f.arrayBuffer()), FOTO);
    assert.equal((await extrano.get('/img/no-existe.jpg')).status, 404);
    assert.match((await extrano.get('/sitemap.xml')).texto, /\?p=3/);
    assert.match((await extrano.get('/robots.txt')).texto, /Disallow: \/inventario/);
  });

  await caso('no sale nada que no esté en la lista blanca', async () => {
    for (const ruta of ['/.env', '/.dev.vars', '/src/config.js', '/serve.js', '/inventario/servidor.js',
                        '/inventario/operaciones.js', '/data/eventos.jsonl', '/stock-inventario.json',
                        '/package.json', '/wrangler.jsonc', '/herramientas/clave.cjs', '/LEEME.md']){
      assert.equal((await extrano.get(ruta)).status, 404, ruta);
    }
    for (const ruta of ['/img/..%5c.env', '/x%00.html', '/%E0%A4%A']){
      assert.equal((await extrano.get(ruta)).status, 400, ruta);
    }
    /* "%2e%2e" lo normaliza el propio navegador a ".." y la ruta queda "/.env" */
    assert.ok([400, 404].includes((await extrano.get('/%2e%2e/.env')).status));
  });

  await caso('el panel pide clave, y con la clave abre', async () => {
    let r = await panel.get('/admin.html');
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), '/entrar.html?volver=admin.html');
    assert.equal((await panel.get('/panel')).status, 302);
    assert.equal((await panel.get('/guias/guia-dueno.html')).status, 302);
    assert.equal((await panel.post('/api/guardar', '{}')).status, 401);

    r = await panel.post('/api/login', { usuario: 'caserito', clave: 'otra' });
    assert.equal(r.status, 401);
    assert.equal(r.json.quedan, 5);
    r = await panel.post('/api/login', { usuario: 'CASERITO', clave: CLAVE_PANEL });
    assert.equal(r.status, 200, r.texto);
    assert.ok(panel.cookies.lc_sesion);
    r = await panel.get('/admin.html');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal((await panel.get('/guias/guia-dueno.html')).status, 200);
    assert.equal((await panel.get('/api/quien-soy')).json.dentro, true);
  });

  await caso('guardar el catálogo desde el panel llega al inventario', async () => {
    const nuevos = PRODUCTOS.concat([{ id: 4, name: 'Olla', cat: 'Hogar', price: 120, stock: 2, img: [] }]);
    let r = await panel.post('/api/guardar', catalogo(nuevos));
    assert.equal(r.status, 200, r.texto);
    assert.equal(r.json.productos, 4);
    r = await dueno.post('/inventario/api/login', { usuario: 'julio', clave: 'Mango-Canasta-7' });
    assert.equal(r.status, 200, r.texto);
    r = await dueno.get('/inventario/api/productos');
    assert.equal(r.status, 200, r.texto);
    const lista = r.json.productos || r.json;
    assert.ok(lista.some(p => p.nombre === 'Olla'), 'la Olla nueva está en el inventario');
  });

  await caso('un número de producto ya usado no se reusa', async () => {
    const sinTermo = PRODUCTOS.filter(p => p.id !== 3).concat([{ id: 4, name: 'Olla', cat: 'Hogar', price: 120, stock: 2, img: [] }]);
    assert.equal((await panel.post('/api/guardar', catalogo(sinTermo))).status, 200);
    const r = await panel.post('/api/guardar', catalogo(sinTermo.concat([{ id: 3, name: 'Licuadora', cat: 'Hogar', price: 300, stock: 1, img: [] }])));
    assert.equal(r.status, 400);
    assert.match(r.json.error, /ya fue de otro producto/);
    /* ni siquiera el mismo Termo de antes: una vez borrado, el #3 no vuelve */
    assert.equal((await panel.post('/api/guardar', catalogo(PRODUCTOS.concat([{ id: 4, name: 'Olla', cat: 'Hogar', price: 120, stock: 2, img: [] }])))).status, 400);
  });

  /* el id del inventario de un producto de la web */
  async function idInv(nombre){
    const r = await dueno.get('/inventario/api/productos');
    return (r.json.productos || r.json).find(p => p.nombre === nombre).id;
  }

  let ventaId;
  await caso('una venta del mostrador baja el stock que muestra la web', async () => {
    const zimba = await idInv('Zimba');
    let r = await dueno.post('/inventario/api/stock', { tienda_id: 1, items: [{ producto_id: zimba, cantidad: 10 }] });
    assert.equal(r.status, 200, r.texto);
    let c = (await extrano.get('/productos.json')).json;
    let z = c.productos.find(p => p.id === 1);
    assert.equal(z.stock, 10);
    assert.equal(z.stockInv, true);
    assert.equal(c.stockInvTienda, 'Ivirgarzama');

    r = await rosa.post('/inventario/api/login', { usuario: 'rosa', clave: 'Papaya-Rio-22' });
    assert.equal(r.status, 200, r.texto);
    const clave = 'cobro-' + crypto.randomBytes(6).toString('hex');
    r = await rosa.post('/inventario/api/ventas', { pago: 'efectivo', clave, items: [{ producto_id: zimba, cantidad: 3 }] });
    assert.equal(r.status, 200, r.texto);
    ventaId = r.json.id || r.json.venta_id || (r.json.venta && r.json.venta.id);
    assert.ok(ventaId, 'la venta tiene número: ' + r.texto);
    assert.equal((await extrano.get('/productos.json')).json.productos.find(p => p.id === 1).stock, 7);

    r = await rosa.post('/inventario/api/ventas', { pago: 'efectivo', clave, items: [{ producto_id: zimba, cantidad: 3 }] });
    assert.equal(r.status, 200);
    assert.equal(r.json.repetida, true, 'el mismo cobro dos veces es una sola venta');
    assert.equal((await extrano.get('/productos.json')).json.productos.find(p => p.id === 1).stock, 7);
  });

  await caso('la vendedora no puede operar en otra tienda ni ver usuarios', async () => {
    const zimba = await idInv('Zimba');
    let r = await rosa.post('/inventario/api/ventas', { tienda_id: 2, pago: 'qr', items: [{ producto_id: zimba, cantidad: 1 }] });
    assert.equal(r.status, 403);
    r = await rosa.get('/inventario/api/usuarios');
    assert.equal(r.status, 403);
  });

  await caso('anular la venta devuelve el stock', async () => {
    const r = await rosa.post('/inventario/api/ventas/anular', { id: ventaId, motivo: 'se equivocó de producto' });
    assert.equal(r.status, 200, r.texto);
    assert.equal((await extrano.get('/productos.json')).json.productos.find(p => p.id === 1).stock, 10);
  });

  await caso('el inventario rechaza lo que no es JSON y sale con sus cabeceras', async () => {
    let r = await dueno.post('/inventario/api/ventas', 'pago=efectivo', { 'Content-Type': 'application/x-www-form-urlencoded' });
    assert.equal(r.status, 415);
    r = await extrano.get('/inventario/');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal((await extrano.get('/inventario/app.js')).status, 200);
    assert.equal((await extrano.get('/inventario/db.js')).status, 404);
    assert.equal((await extrano.get('/inventario')).status, 301);
    assert.equal((await extrano.post('/inventario/api/configurar', { usuario: 'x', clave: 'y' })).status, 403);
  });

  await caso('la imagen de compartir: se guarda y la página cambia su versión', async () => {
    const antes = (await extrano.get('/')).texto.match(/og\.jpg\?v=([^"]+)"/);
    const r = await panel.post('/api/guardar-imagen', { archivo: 'img/og.jpg', dataURL: 'data:image/jpeg;base64,' + FOTO.toString('base64') });
    assert.equal(r.status, 200, r.texto);
    const despues = (await extrano.get('/')).texto.match(/og\.jpg\?v=([^"]+)"/);
    assert.ok(despues, 'la página tiene og.jpg?v=');
    assert.notEqual(antes && antes[1], despues[1]);
    assert.equal((await panel.post('/api/guardar-imagen', { archivo: '../.env', dataURL: 'data:image/jpeg;base64,AA==' })).status, 400);
  });

  await caso('fotos sin usar: se listan, la que se usa no se borra, la suelta sí', async () => {
    let r = await panel.post('/api/guardar-imagen', { archivo: 'img/suelta-1.jpg', dataURL: 'data:image/jpeg;base64,' + FOTO.toString('base64') });
    assert.equal(r.status, 200, r.texto);
    r = await panel.get('/api/fotos-sin-usar');
    assert.deepEqual(r.json.fotos.map(f => f.archivo), ['img/suelta-1.jpg']);
    assert.equal((await panel.post('/api/borrar-foto', { archivo: 'img/zimba.jpg' })).status, 400);
    r = await panel.post('/api/limpiar-fotos', {});
    assert.equal(r.json.borradas, 1);
    assert.equal((await extrano.get('/img/suelta-1.jpg')).status, 404);
  });

  await caso('las estadísticas se anotan y se resumen', async () => {
    assert.equal((await extrano.post('/api/evento', { tipo: 'ver', id: 1, name: 'Zimba' })).status, 204);
    assert.equal((await extrano.post('/api/evento', { tipo: 'pedido', total: 30, items: 3 })).status, 204);
    const r = await panel.get('/api/eventos');
    assert.equal(r.json.total, 4);
    assert.deepEqual(r.json.vistas[0], { valor: 'Zimba', veces: 2 });
    assert.equal(r.json.pedidos.cantidad, 1);
    assert.equal((await extrano.get('/api/eventos')).status, 401);
  });

  await caso('Salir corta la sesión copiada del panel', async () => {
    const copiada = panel.cookies.lc_sesion;
    assert.equal((await panel.post('/api/salir', {})).status, 200);
    const r = await extrano.get('/api/quien-soy', { Cookie: 'lc_sesion=' + copiada });
    assert.equal(r.json.dentro, false);
  });

  await caso('el respaldo baja todo y arma un inventario.db que la PC abre', async () => {
    const dir = path.join(TMP, 'respaldos');
    execFileSync(process.execPath, [path.join(__dirname, 'bajar-respaldo.cjs'), BASE], {
      env: Object.assign({}, process.env, { CARGA_SECRETO: CARGA, RESPALDO_DIR: dir }), stdio: 'ignore' });
    const [carpeta] = fs.readdirSync(dir);
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(path.join(dir, carpeta, 'inventario.db'), { readOnly: true });
    assert.equal(db.prepare('SELECT COUNT(*) n FROM ventas').get().n, 1);
    assert.equal(db.prepare('SELECT anulada FROM ventas').get().anulada, 1);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM usuarios').get().n, 2);
    db.close();
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, carpeta, 'productos.json'), 'utf8')).productos.map(p => p.name),
                     ['Zimba', 'Cocacola', 'Olla']);
    assert.ok(fs.existsSync(path.join(dir, carpeta, 'img', 'zimba.jpg')));
  });

  await caso('--pisar reemplaza todo, ventas incluidas (los triggers no lo traban)', async () => {
    const r = await subir(Object.assign({}, CARGA_INICIAL, { pisar: true }));
    assert.equal(r.status, 200, r.texto);
    assert.equal((await extrano.get('/productos.json')).json.productos.length, 3);
    /* las sesiones del inventario siguen valiendo: mismo secreto y mismos usuarios */
    assert.equal((await dueno.get('/inventario/api/yo')).status, 200);
  });

  await caso('CAMBIAR-CLAVES opción 3: el dueño olvidado recupera la entrada con usuario y clave nuevos', async () => {
    const acceso = (metodo, cuerpo, clave = CARGA) => extrano.pedir(metodo, '/__acceso', cuerpo, { Authorization: 'Bearer ' + clave });
    /* sin la clave de carga, la ruta no existe */
    assert.equal((await extrano.get('/__acceso')).status, 404);
    assert.equal((await acceso('GET', undefined, 'x'.repeat(64))).status, 404);
    let r = await acceso('GET');
    assert.equal(r.status, 200);
    assert.ok(!r.texto.includes('clave_hash'), 'la lista no lleva los resúmenes de las claves');
    /* lo que no tiene que pasar */
    assert.equal((await acceso('POST', { id: 1, usuario: 'rosa' })).status, 409, 'un usuario que ya existe');
    assert.equal((await acceso('POST', { id: 1, clave_hash: 'Mango-Canasta-7' })).status, 400, 'una clave suelta, no un resumen');
    assert.equal((await acceso('POST', { id: 99, usuario: 'nadie' })).status, 404);
    assert.equal((await acceso('POST', { id: 1 })).status, 400);

    /* la herramienta de verdad, contestando como en el teclado */
    const salida = execFileSync(process.execPath, [path.join(__dirname, '..', '..', 'herramientas', 'cambiar-clave.cjs'), '--nube', BASE], {
      env: Object.assign({}, process.env, { CARGA_SECRETO: CARGA }),
      input: ['3', '1', 'DonJulio', 'Clave-Nueva-2026', 'Clave-Nueva-2026', 's', ''].join('\n'), encoding: 'utf8' });
    assert.ok(salida.includes('✔ Listo') && salida.includes('"donjulio"'), salida);
    assert.ok(!salida.includes('Clave-Nueva-2026'), 'la clave no se muestra en pantalla');

    assert.equal((await dueno.get('/inventario/api/yo')).status, 401, 'la sesión abierta del dueño se cortó');
    const x = new Navegador();
    assert.equal((await x.post('/inventario/api/login', { usuario: 'julio', clave: 'Mango-Canasta-7' })).status, 401, 'lo viejo ya no entra');
    r = await x.post('/inventario/api/login', { usuario: 'donjulio', clave: 'Clave-Nueva-2026' });
    assert.equal(r.status, 200, r.texto);
    assert.equal((await x.get('/inventario/api/yo')).json.usuario.rol, 'dueno');
    /* rosa no se tocó */
    assert.equal((await new Navegador().post('/inventario/api/login', { usuario: 'rosa', clave: 'Papaya-Rio-22' })).status, 200);

    /* se deja como estaba, para la prueba que sigue */
    r = await acceso('POST', { id: 1, usuario: 'julio', clave_hash: seg.hashClave('Mango-Canasta-7') });
    assert.equal(r.status, 200, r.texto);
  });

  await caso('después de 6 intentos fallidos, bloquea', async () => {
    const x = new Navegador();
    let r;
    for (let i = 0; i < 6; i++) r = await x.post('/inventario/api/login', { usuario: 'julio', clave: 'mal-' + i });
    assert.equal(r.status, 429);
    r = await x.post('/inventario/api/login', { usuario: 'julio', clave: 'Mango-Canasta-7' });
    assert.equal(r.status, 429, 'ni con la clave buena mientras dura el castigo');
  });

  console.log('\n  Todo bien: ' + ok + ' comprobaciones.\n');
})().catch(e => {
  console.error('\n  ✗ FALLÓ: ' + (e && e.stack || e) + '\n');
  console.error('  Lo que dijo el servidor:\n' + salidaServidor.slice(-4000));
  process.exitCode = 1;
}).finally(() => {
  apagar();
  setTimeout(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {} }, 1500);
});
