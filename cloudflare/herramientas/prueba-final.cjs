/* ══════════════════════════════════════════════════════════════════════
   Prueba final: un día de trabajo con los tres tipos de usuario

       node herramientas/prueba-final.cjs            (corre y apaga)
       node herramientas/prueba-final.cjs --quedar   (deja la copia prendida
                                                      para mirarla en el navegador)

   Levanta la versión Cloudflare en local (wrangler dev, puerto 8795) con
   datos DE MENTIRA, como prueba.cjs, y recorre lo que pasa de verdad:
   el dueño carga un producto en el panel de la web; la encargada lo cuenta,
   lo pasa a Shinahota y recibe de un proveedor; la vendedora de Shinahota
   vende, anula, anota un gasto y cierra su caja; el dueño mira el resumen.
   En cada paso se prueba también lo que cada uno NO tiene que poder hacer.
   No toca la tienda de verdad.
   ══════════════════════════════════════════════════════════════════════ */

const assert = require('assert/strict');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const seg = require('../../src/seguridad');

const AQUI = path.join(__dirname, '..');
const PUERTO = 8795;
const BASE = 'http://127.0.0.1:' + PUERTO;
const QUEDAR = process.argv.includes('--quedar');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'caseritos-final-'));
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

class Navegador {
  constructor(){ this.cookies = {}; }
  async pedir(metodo, ruta, cuerpo, extra = {}){
    const headers = Object.assign({}, extra);
    const c = Object.entries(this.cookies).map(([k, v]) => k + '=' + v).join('; ');
    if (c) headers.Cookie = c;
    if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
    const r = await fetch(BASE + ruta, { method: metodo, headers, redirect: 'manual',
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
    for (const sc of r.headers.getSetCookie()){
      const [par] = sc.split(';');
      const i = par.indexOf('=');
      if (par.slice(i + 1)) this.cookies[par.slice(0, i)] = par.slice(i + 1); else delete this.cookies[par.slice(0, i)];
    }
    const texto = await r.text();
    let json = null; try { json = JSON.parse(texto); } catch (e) {}
    return { status: r.status, texto, json, headers: r.headers };
  }
  get(r, e){ return this.pedir('GET', r, undefined, e); }
  post(r, c, e){ return this.pedir('POST', r, c, e); }
}

let servidor, salida = '';
function apagar(){
  if (!servidor) return;
  try { execFileSync('taskkill', ['/pid', String(servidor.pid), '/T', '/F'], { stdio: 'ignore' }); } catch (e) {}
  servidor = null;
}
async function arrancar(){
  const wrangler = path.join(AQUI, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  execFileSync(process.execPath, [path.join(__dirname, 'preparar.cjs')], { stdio: 'ignore' });
  servidor = spawn(process.execPath, [wrangler, 'dev', '--port', String(PUERTO), '--ip', '127.0.0.1', '--local-upstream', '127.0.0.1:' + PUERTO,
    '--persist-to', path.join(TMP, 'estado'), '--env-file', path.join(TMP, 'vars.env'),
    '--show-interactive-dev-session=false', '--log-level', 'log'], { cwd: AQUI, stdio: ['ignore', 'pipe', 'pipe'] });
  servidor.stdout.on('data', d => { salida += d; });
  servidor.stderr.on('data', d => { salida += d; });
  for (let i = 0; i < 120; i++){
    await new Promise(r => setTimeout(r, 500));
    try { const r = await fetch(BASE + '/robots.txt'); if (r.status) return; } catch (e) {}
  }
  throw new Error('wrangler dev no arrancó');
}

/* ── el catálogo de la web ── */
const BASE_CATALOGO = {
  tienda: { nombre: 'Los Caseritos', urlBase: 'https://loscaseritos.com' },
  contacto: { whatsapp: '59157384971', whatsappVisible: '57384971', enlaceDirectoWhatsapp: false },
  categorias: [{ nombre: 'Hogar' }, { nombre: 'Tecnología' }],
  envios: [{ pueblo: 'Ivirgarzama', costo: 0 }]
};
const catalogo = productos => Object.assign({}, BASE_CATALOGO, { productos });
const HIDRO = { id: 15, name: 'Idrolavadora portatil', cat: 'Hogar', price: 350, stock: 3, img: [] };
/* el producto de prueba: nombre largo y con comillas, a propósito */
const PRUEBA = { id: 16, name: 'PRUEBA Ventilador de pie 18" con control remoto y 3 velocidades', cat: 'Hogar',
                 price: 250, precioAntes: 300, stock: 5, img: [] };

const ahora = Date.now();
let ok = 0;
const caso = async (nombre, fn) => { await fn(); ok++; console.log('  ✔ ' + nombre); };
const lista = r => r.json.productos || r.json;

(async () => {
  console.log('\n  Prueba final: dueño, encargada y vendedora (local, datos de mentira)\n');
  try {
    await arrancar();
    const web = new Navegador(), panel = new Navegador();
    const dueno = new Navegador(), enc = new Navegador(), ana = new Navegador(), luis = new Navegador();

    /* La nube como está hoy: 3 tiendas y el dueño. */
    let r = await web.post('/__carga', {
      catalogo: catalogo([HIDRO]),
      inventario: {
        tiendas: [{ id: 1, nombre: 'Ivirgarzama', activa: 1 }, { id: 2, nombre: 'Chimoré', activa: 1 }, { id: 3, nombre: 'Entre Ríos', activa: 1 }],
        usuarios: [{ id: 1, usuario: 'julio', nombre: 'Don Julio', clave_hash: seg.hashClave('Mango-Canasta-7'), rol: 'dueno',
                     tienda_id: null, activo: 1, version_sesion: 1, creado: ahora }]
      }
    }, { Authorization: 'Bearer ' + CARGA });
    assert.equal(r.status, 200, r.texto);

    let IVI, CHI, ENT, SHI, PROD;

    /* ═════════════ DUEÑO ═════════════ */
    await caso('DUEÑO: entra al inventario y ya están las 4 tiendas, Shinahota incluida', async () => {
      assert.equal((await dueno.post('/inventario/api/login', { usuario: 'julio', clave: 'Mango-Canasta-7' })).status, 200);
      r = await dueno.get('/inventario/api/yo');
      assert.deepEqual(r.json.tiendas.map(t => t.nombre), ['Ivirgarzama', 'Chimoré', 'Entre Ríos', 'Shinahota']);
      [IVI, CHI, ENT, SHI] = r.json.tiendas.map(t => t.id);
    });

    await caso('DUEÑO: carga el producto de prueba en el panel de la web y sale en la tienda', async () => {
      assert.equal((await panel.post('/api/login', { usuario: 'caserito', clave: CLAVE_PANEL })).status, 200);
      r = await panel.post('/api/guardar', catalogo([HIDRO, PRUEBA]));
      assert.equal(r.status, 200, r.texto);
      const c = (await web.get('/productos.json')).json;
      const p = c.productos.find(x => x.id === 16);
      assert.equal(p.name, PRUEBA.name);
      assert.equal(p.price, 250);
    });

    await caso('DUEÑO: el producto llega solo al inventario, con su precio y su oferta', async () => {
      r = await dueno.get('/inventario/api/productos');
      const p = lista(r).find(x => x.nombre === PRUEBA.name);
      assert.ok(p, 'está en el inventario');
      assert.equal(p.precio, 25000);
      assert.equal(p.precio_antes, 30000);
      assert.equal(p.catalogo_id, 16);
      PROD = p.id;
    });

    await caso('DUEÑO: crea a la encargada (sin tienda) y a dos vendedoras', async () => {
      r = await dueno.post('/inventario/api/usuarios', { nombre: 'Rosa', usuario: 'rosa', clave: 'Inventario-2026', rol: 'encargado' });
      assert.equal(r.status, 200, r.texto);
      r = await dueno.post('/inventario/api/usuarios', { nombre: 'Ana', usuario: 'ana', clave: 'Shinahota-2026', rol: 'vendedor', tienda_id: SHI });
      assert.equal(r.status, 200, r.texto);
      r = await dueno.post('/inventario/api/usuarios', { nombre: 'Luis', usuario: 'luis', clave: 'Ivirgarzama-2026', rol: 'vendedor', tienda_id: IVI });
      assert.equal(r.status, 200, r.texto);
      r = await dueno.post('/inventario/api/usuarios', { nombre: 'Sin tienda', usuario: 'sintienda', clave: 'Vendedor-2026', rol: 'vendedor' });
      assert.notEqual(r.status, 200, 'una vendedora sin tienda no se puede crear');
      r = await dueno.get('/inventario/api/usuarios');
      assert.equal(r.json.find(u => u.usuario === 'rosa').tienda_id, null);
    });

    /* ═════════════ ENCARGADA ═════════════ */
    await caso('ENCARGADA: entra y ve el stock de las 4 tiendas, sin el costo', async () => {
      r = await enc.post('/inventario/api/login', { usuario: 'rosa', clave: 'Inventario-2026' });
      assert.equal(r.status, 200, r.texto);
      assert.match(r.headers.get('set-cookie') || '', /Max-Age=43200/);
      r = await enc.get('/inventario/api/yo');
      assert.equal(r.json.usuario.rol, 'encargado');
      assert.equal(r.json.tiendas.length, 4);
      const p = lista(await enc.get('/inventario/api/productos')).find(x => x.id === PROD);
      assert.ok(p.stock_tiendas, 've las tiendas');
      assert.equal(p.costo, undefined, 'no ve el costo');
    });

    await caso('ENCARGADA: cuenta 20 en Ivirgarzama y la tienda web muestra 20', async () => {
      r = await enc.post('/inventario/api/stock', { tienda_id: IVI, items: [{ producto_id: PROD, cantidad: 20 }] });
      assert.equal(r.status, 200, r.texto);
      assert.equal(r.json.iniciales, 1);
      const p = (await web.get('/productos.json')).json.productos.find(x => x.id === 16);
      assert.equal(p.stock, 20);
    });

    await caso('ENCARGADA: pasa 5 a Shinahota (Ivirgarzama baja a 15 y la web también)', async () => {
      r = await enc.post('/inventario/api/transferencias', { origen: IVI, destino: SHI, nota: 'va en la flota', items: [{ producto_id: PROD, cantidad: 5 }] });
      assert.equal(r.status, 200, r.texto);
      const p = lista(await enc.get('/inventario/api/productos')).find(x => x.id === PROD);
      assert.equal(p.stock_tiendas[IVI], 15);
      assert.equal(p.stock_tiendas[SHI], 5);
      assert.equal((await web.get('/productos.json')).json.productos.find(x => x.id === 16).stock, 15);
      r = await enc.post('/inventario/api/transferencias', { origen: CHI, destino: SHI, items: [{ producto_id: PROD, cantidad: 1 }] });
      assert.equal(r.status, 409, 'no se manda lo que no hay');
    });

    await caso('ENCARGADA: recibe 10 de un proveedor en Chimoré', async () => {
      r = await enc.post('/inventario/api/entradas', { tienda_id: CHI, nota: 'Proveedor Cochabamba', items: [{ producto_id: PROD, cantidad: 10 }] });
      assert.equal(r.status, 200, r.texto);
    });

    await caso('ENCARGADA: corrige Ivirgarzama (se rompió uno) solo escribiendo el motivo', async () => {
      r = await enc.post('/inventario/api/stock', { tienda_id: IVI, items: [{ producto_id: PROD, cantidad: 14 }] });
      assert.equal(r.status, 400, 'sin motivo no');
      r = await enc.post('/inventario/api/stock', { tienda_id: IVI, nota: 'llegó uno roto', items: [{ producto_id: PROD, cantidad: 14 }] });
      assert.equal(r.status, 200, r.texto);
      assert.equal(r.json.ajustes, 1);
    });

    await caso('ENCARGADA: el historial muestra todo a su nombre', async () => {
      r = await enc.get('/inventario/api/movimientos');
      assert.equal(r.status, 200);
      const suyos = r.json.filter(m => m.usuario === 'Rosa').map(m => m.tipo).sort();
      assert.deepEqual(suyos, ['ajuste', 'entrada', 'inicial', 'transferencia', 'transferencia']);
    });

    await caso('ENCARGADA: no cobra, no ve plata ni toca precios, usuarios o tiendas (14 intentos, todos 403)', async () => {
      for (const [m, ruta, cuerpo] of [
        ['post', '/inventario/api/ventas', { tienda_id: IVI, pago: 'efectivo', items: [{ producto_id: PROD, cantidad: 1 }] }],
        ['get', '/inventario/api/ventas'], ['post', '/inventario/api/ventas/anular', { id: 1, motivo: 'probando' }],
        ['get', '/inventario/api/caja?tienda=' + IVI], ['post', '/inventario/api/caja/cerrar', { contado: '0' }],
        ['post', '/inventario/api/gastos', { tienda_id: IVI, monto: '5', motivo: 'flete' }],
        ['get', '/inventario/api/resumen'], ['get', '/inventario/api/reporte?desde=0&hasta=1000'],
        ['get', '/inventario/api/usuarios'], ['post', '/inventario/api/usuarios', { nombre: 'X', usuario: 'xx1', clave: '12345678', rol: 'dueno' }],
        ['post', '/inventario/api/productos', { nombre: 'Trucho', precio: 1 }],
        ['post', '/inventario/api/productos/eliminar', { id: PROD }], ['post', '/inventario/api/productos/importar', {}],
        ['post', '/inventario/api/tiendas', { nombre: 'Villa Tunari' }]
      ]){
        r = await enc[m](ruta, cuerpo);
        assert.equal(r.status, 403, 'encargada ' + m + ' ' + ruta + ' dio ' + r.status);
      }
      assert.equal((await enc.get('/api/quien-soy')).json.dentro, false, 'tampoco entra al panel de la web');
    });

    /* ═════════════ VENDEDORA (Shinahota) ═════════════ */
    let ventaQR;
    await caso('VENDEDORA: entra y ve solo el stock de Shinahota, sin costo', async () => {
      assert.equal((await ana.post('/inventario/api/login', { usuario: 'ana', clave: 'Shinahota-2026' })).status, 200);
      const p = lista(await ana.get('/inventario/api/productos')).find(x => x.id === PROD);
      assert.equal(p.stock, 5);
      assert.equal(p.stock_tiendas, undefined);
      assert.equal(p.costo, undefined);
    });

    await caso('VENDEDORA: vende 2 en efectivo a Bs 250 (aunque el pedido diga otro precio)', async () => {
      r = await ana.post('/inventario/api/ventas', { pago: 'efectivo', total_esperado: 50000, clave: 'cobro-' + crypto.randomBytes(5).toString('hex'),
                                                    items: [{ producto_id: PROD, cantidad: 2, precio: 1 }] });
      assert.equal(r.status, 200, r.texto);
      assert.equal(r.json.total, 50000);
      assert.equal(r.json.tienda_id, SHI);
    });

    await caso('VENDEDORA: vende 1 por QR, se equivoca y la anula: el stock vuelve', async () => {
      r = await ana.post('/inventario/api/ventas', { pago: 'qr', items: [{ producto_id: PROD, cantidad: 1 }] });
      assert.equal(r.status, 200, r.texto);
      ventaQR = r.json.id;
      r = await ana.post('/inventario/api/ventas/anular', { id: ventaQR, motivo: 'se equivocó de producto' });
      assert.equal(r.status, 200, r.texto);
      assert.equal(lista(await ana.get('/inventario/api/productos')).find(x => x.id === PROD).stock, 3);
    });

    await caso('VENDEDORA: no opera en otra tienda ni toca stock, historial, usuarios ni reportes', async () => {
      for (const [m, ruta, cuerpo] of [
        ['post', '/inventario/api/ventas', { tienda_id: IVI, pago: 'efectivo', items: [{ producto_id: PROD, cantidad: 1 }] }],
        ['post', '/inventario/api/entradas', { tienda_id: IVI, items: [{ producto_id: PROD, cantidad: 1 }] }],
        ['post', '/inventario/api/stock', { tienda_id: SHI, nota: 'x', items: [{ producto_id: PROD, cantidad: 99 }] }],
        ['post', '/inventario/api/transferencias', { origen: SHI, destino: IVI, items: [{ producto_id: PROD, cantidad: 1 }] }],
        ['get', '/inventario/api/movimientos'], ['get', '/inventario/api/resumen'], ['get', '/inventario/api/reporte?desde=0&hasta=1000'],
        ['get', '/inventario/api/usuarios'], ['post', '/inventario/api/tiendas', { nombre: 'Villa Tunari' }]
      ]){
        r = await ana[m](ruta, cuerpo);
        assert.equal(r.status, 403, 'vendedora ' + m + ' ' + ruta + ' dio ' + r.status);
      }
    });

    await caso('VENDEDORA: si el dueño cambia el precio mientras cobra, no se cobra en silencio otro monto', async () => {
      r = await panel.post('/api/guardar', catalogo([HIDRO, Object.assign({}, PRUEBA, { price: 270 })]));
      assert.equal(r.status, 200, r.texto);
      r = await ana.post('/inventario/api/ventas', { pago: 'efectivo', total_esperado: 25000, items: [{ producto_id: PROD, cantidad: 1 }] });
      assert.equal(r.status, 409, 'cambió el precio: avisa');
      assert.match(r.json.error, /270/);
      assert.equal(lista(await ana.get('/inventario/api/productos')).find(x => x.id === PROD).stock, 3, 'no se vendió nada');
      r = await panel.post('/api/guardar', catalogo([HIDRO, PRUEBA]));   // vuelve a 250
      assert.equal(r.status, 200, r.texto);
    });

    await caso('VENDEDORA: vender más de lo que hay pide confirmarlo, y queda avisado', async () => {
      r = await ana.post('/inventario/api/ventas', { pago: 'efectivo', items: [{ producto_id: PROD, cantidad: 4 }] });
      assert.equal(r.status, 409);
      r = await ana.post('/inventario/api/ventas', { pago: 'efectivo', confirmar_sin_stock: true, items: [{ producto_id: PROD, cantidad: 4 }] });
      assert.equal(r.status, 200, r.texto);
      assert.ok(r.json.avisos.length, 'le avisa que el sistema quedó en negativo');
    });

    await caso('VENDEDORA: ve sus ventas de hoy (3, una anulada)', async () => {
      r = await ana.get('/inventario/api/ventas');
      assert.equal(r.status, 200);
      assert.equal(r.json.length, 3);
      assert.equal(r.json.filter(v => v.anulada).length, 1);
    });

    await caso('VENDEDORA: anota un gasto y cierra su caja sin ver cuánto "tendría que haber"', async () => {
      assert.equal((await ana.post('/inventario/api/gastos', { tipo: 'gasto', monto: '10', motivo: 'bolsas' })).status, 200);
      r = await ana.get('/inventario/api/caja');
      assert.equal(r.status, 200, r.texto);
      assert.equal(r.json.mia.efectivo, undefined, 'no se le dice cuánto esperar');
      assert.equal(r.json.mia.ventas, 2);
      /* efectivo: 500 + 1000 = 1500; menos el gasto de 10 = 1490 */
      r = await ana.post('/inventario/api/caja/cerrar', { contado: '1400' });
      assert.equal(r.status, 409, 'si no coincide, pide contar de nuevo');
      r = await ana.post('/inventario/api/caja/cerrar', { contado: '1490' });
      assert.equal(r.status, 200, r.texto);
      assert.equal(r.json.diferencia, 0);
    });

    await caso('VENDEDORA de Ivirgarzama: vende 1 y la web baja a 13', async () => {
      assert.equal((await luis.post('/inventario/api/login', { usuario: 'luis', clave: 'Ivirgarzama-2026' })).status, 200);
      r = await luis.post('/inventario/api/ventas', { pago: 'qr', items: [{ producto_id: PROD, cantidad: 1 }] });
      assert.equal(r.status, 200, r.texto);
      assert.equal((await web.get('/productos.json')).json.productos.find(x => x.id === 16).stock, 13);
    });

    /* ═════════════ DUEÑO: lo que ve al final del día ═════════════ */
    await caso('DUEÑO: el resumen de Hoy muestra lo de cada tienda y las alertas', async () => {
      r = await dueno.get('/inventario/api/resumen');
      assert.equal(r.status, 200, r.texto);
      const t = Object.fromEntries(r.json.porTienda.map(x => [x.tienda, x]));
      assert.equal(t.Shinahota.total, 150000);       // 500 + 1000
      assert.equal(t.Shinahota.anuladas, 1);
      assert.equal(t.Ivirgarzama.total, 25000);
      const a = r.json.alertas;
      assert.ok(a.entradas.some(e => e.usuario === 'Rosa' && e.tienda === 'Chimoré'), 'la entrada de la encargada');
      assert.ok(a.ajustes.some(e => e.usuario === 'Rosa' && /roto/.test(e.nota)), 'su ajuste, con el motivo');
      assert.ok(a.negativos.some(n => n.tienda === 'Shinahota'), 'Shinahota quedó en negativo');
      assert.ok(a.anulaciones.length === 1 && a.gastos.length === 1);
    });

    await caso('DUEÑO: reportes por vendedora y cierres de caja', async () => {
      const hoy = Date.now();
      r = await dueno.get('/inventario/api/reporte?desde=' + (hoy - 86400000) + '&hasta=' + (hoy + 60000));
      assert.equal(r.status, 200, r.texto);
      assert.deepEqual(r.json.porVendedor.map(v => v.vendedor + ':' + v.total).sort(), ['Ana:150000', 'Luis:25000']);
      assert.equal(r.json.cajas.cierres, 1);
      r = await dueno.get('/inventario/api/caja?tienda=' + IVI);
      assert.equal(r.json.cierres[0].usuario, 'Ana');
      assert.ok(r.json.pendientes.some(p => p.usuario === 'Luis'), 'la caja de Luis sigue sin cerrar');
    });

    await caso('DUEÑO: el stock final cuadra en las 4 tiendas', async () => {
      const p = lista(await dueno.get('/inventario/api/productos')).find(x => x.id === PROD);
      /* Ivirgarzama 20 −5 −1 roto −1 venta = 13 · Chimoré 10 · Shinahota 5 −2 −1 +1 −4 = −1 */
      assert.deepEqual(p.stock_tiendas, { [IVI]: 13, [CHI]: 10, [SHI]: -1 });
      assert.equal(p.stock_total, 22);
    });

    await caso('DUEÑO: crea una tienda nueva; la encargada la ve al volver a entrar', async () => {
      r = await dueno.post('/inventario/api/tiendas', { nombre: 'Villa Tunari' });
      assert.equal(r.status, 200, r.texto);
      assert.equal((await enc.get('/inventario/api/yo')).json.tiendas.length, 5);
    });

    await caso('DUEÑO: si borra el producto de prueba de la web, en el inventario sigue (todavía hay mercadería)', async () => {
      r = await panel.post('/api/guardar', catalogo([HIDRO]));
      assert.equal(r.status, 200, r.texto);
      assert.equal((await web.get('/productos.json')).json.productos.some(x => x.id === 16), false, 'ya no sale en la web');
      const p = lista(await dueno.get('/inventario/api/productos')).find(x => x.id === PROD);
      assert.ok(p && p.activo, 'se sigue pudiendo vender en el mostrador');
      assert.equal(p.catalogo_id, null);
    });

    await caso('las pantallas del inventario se sirven bien (index, app.js, estilos)', async () => {
      for (const f of ['/inventario/', '/inventario/app.js', '/inventario/estilos.css']){
        assert.equal((await web.get(f)).status, 200, f);
      }
      const js = (await web.get('/inventario/app.js')).texto;
      assert.ok(js.includes('VISTAS_ENCARGADO') && js.includes('abrirAlTocar'), 'es la versión nueva');
      assert.ok(js.includes("const veTotales = estado.yo.rol === 'dueno'"), 'la vendedora no ve totales en plata en Ventas de hoy');
    });

    console.log('\n  Todo bien: ' + ok + ' comprobaciones.\n');
    if (QUEDAR){
      console.log('  QUEDA PRENDIDA en ' + BASE + '/inventario/  (crear ' + path.join(TMP, 'parar') + ' para apagar)');
      for (let i = 0; i < 1800 && !fs.existsSync(path.join(TMP, 'parar')); i++) await new Promise(r => setTimeout(r, 1000));
    }
  } catch (e) {
    console.error('\n  ✗ FALLÓ: ' + e.message + '\n');
    console.error(salida.split('\n').filter(l => /error|Error|✘/.test(l)).slice(-15).join('\n'));
    process.exitCode = 1;
  } finally {
    apagar();
    await new Promise(r => setTimeout(r, 800));
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  }
})();
