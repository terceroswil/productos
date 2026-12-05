/* ══════════════════════════════════════════════════════════════════════
   Prueba de la migración v6 (tipo "encargado" + Shinahota) EN CLOUDFLARE

       node herramientas/prueba-migracion.cjs

   La prueba normal (prueba.cjs) arranca siempre con una base nueva, así
   que nunca pasa por rehacerUsuarios(). Esta sí:
     1. levanta wrangler dev con inventario/db.js en su forma VIEJA (los
        tipos de usuario dueno/vendedor y 3 tiendas) y le carga usuarios
        con ventas, movimientos y un cierre a su nombre;
     2. lo apaga, vuelve db.js a la versión nueva y lo levanta sobre LA
        MISMA base: ahí corre la migración, dentro del Durable Object.
   Datos de mentira, carpeta temporal. db.js se restaura siempre al final.
   ══════════════════════════════════════════════════════════════════════ */

const assert = require('assert/strict');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const seg = require('../../src/seguridad');

const AQUI = path.join(__dirname, '..');
const DB_JS = path.join(AQUI, '..', 'inventario', 'db.js');
const PUERTO = 8797;
const BASE = 'http://127.0.0.1:' + PUERTO;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'caseritos-migracion-'));
const CARGA = crypto.randomBytes(32).toString('hex');
fs.writeFileSync(path.join(TMP, 'vars.env'), [
  'PANEL_USUARIO=caserito',
  'PANEL_CLAVE_HASH=' + seg.hashClave('Clave-Del-Panel-9'),
  'SESION_SECRETO=' + crypto.randomBytes(32).toString('hex'),
  'INV_SECRETO=' + crypto.randomBytes(32).toString('hex'),
  'INV_TIENDA_WEB=ivirgarzama',
  'CARGA_SECRETO=' + CARGA
].join('\n') + '\n');

/* db.js como estaba antes del 02/12/2026: sin "encargado" y sin rehacer */
const NUEVO = fs.readFileSync(DB_JS, 'utf8');
function versionVieja(){
  let s = NUEVO;
  const cambiar = (a, b) => { if (!s.includes(a)) throw new Error('No encontré en db.js: ' + a); s = s.replace(a, b); };
  cambiar("CHECK (rol IN ('dueno','encargado','vendedor'))", "CHECK (rol IN ('dueno','vendedor'))");
  cambiar("CHECK (rol <> 'vendedor' OR tienda_id IS NOT NULL)", "CHECK (rol = 'dueno' OR tienda_id IS NOT NULL)");
  cambiar("if (u && !String(u.sql).includes(\"'encargado'\")) rehacerUsuarios(db);", '');
  cambiar("const TIENDAS_INICIALES = ['Ivirgarzama', 'Chimoré', 'Entre Ríos', 'Shinahota'];",
          "const TIENDAS_INICIALES = ['Ivirgarzama', 'Chimoré', 'Entre Ríos'];");
  return s;
}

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
    return { status: r.status, texto, json };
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

const ahora = Date.now();
const CARGA_VIEJA = {
  catalogo: { tienda: { nombre: 'Los Caseritos' }, contacto: {}, categorias: [{ nombre: 'Hogar' }],
              envios: [{ pueblo: 'Ivirgarzama', costo: 0 }],
              productos: [{ id: 1, name: 'Zimba', cat: 'Hogar', price: 10, stock: 50, img: [] }] },
  inventario: {
    tiendas: [{ id: 1, nombre: 'Ivirgarzama', activa: 1 }, { id: 2, nombre: 'Chimoré', activa: 1 }, { id: 3, nombre: 'Entre Ríos', activa: 1 }],
    usuarios: [
      { id: 1, usuario: 'julio', nombre: 'Don Julio', clave_hash: seg.hashClave('Mango-Canasta-7'), rol: 'dueno', tienda_id: null, activo: 1, version_sesion: 3, creado: ahora },
      { id: 4, usuario: 'ana', nombre: 'Ana', clave_hash: seg.hashClave('Papaya-Rio-22'), rol: 'vendedor', tienda_id: 2, activo: 1, version_sesion: 1, creado: ahora },
      { id: 7, usuario: 'luis', nombre: 'Luis', clave_hash: seg.hashClave('Luis-Baja-2026'), rol: 'vendedor', tienda_id: 3, activo: 0, version_sesion: 5, creado: ahora }
    ],
    productos: [{ id: 1, nombre: 'Foco', precio: 1000, creado: ahora }],
    ventas: [{ id: 1, tienda_id: 2, usuario_id: 4, fecha: ahora - 5000, total: 1000, pago: 'efectivo' },
             { id: 2, tienda_id: 3, usuario_id: 7, fecha: ahora - 4000, total: 2000, pago: 'qr' }],
    venta_items: [{ id: 1, venta_id: 1, producto_id: 1, cantidad: 1, precio_unit: 1000 },
                  { id: 2, venta_id: 2, producto_id: 1, cantidad: 2, precio_unit: 1000 }],
    movimientos: [
      { id: 1, fecha: ahora - 9000, tienda_id: 2, producto_id: 1, cantidad: 10, tipo: 'inicial', usuario_id: 1 },
      { id: 2, fecha: ahora - 9000, tienda_id: 3, producto_id: 1, cantidad: 10, tipo: 'inicial', usuario_id: 1 },
      { id: 3, fecha: ahora - 5000, tienda_id: 2, producto_id: 1, cantidad: -1, tipo: 'venta', usuario_id: 4, venta_id: 1 },
      { id: 4, fecha: ahora - 4000, tienda_id: 3, producto_id: 1, cantidad: -2, tipo: 'venta', usuario_id: 7, venta_id: 2 }
    ],
    cierres: [{ id: 1, tienda_id: 2, usuario_id: 4, desde: 0, hasta: ahora - 3000, ventas: 1, anuladas: 0,
                efectivo: 1000, qr: 0, contado: 1000, diferencia: 0 }]
  }
};

let ok = 0;
const caso = async (nombre, fn) => { await fn(); ok++; console.log('  ✔ ' + nombre); };

(async () => {
  console.log('\n  Migración v6 en Cloudflare (local, datos de mentira)\n');
  try {
    /* ── 1. base vieja ── */
    fs.writeFileSync(DB_JS, versionVieja());
    await arrancar();
    const carga = await new Navegador().post('/__carga', CARGA_VIEJA, { Authorization: 'Bearer ' + CARGA });
    assert.equal(carga.status, 200, carga.texto);
    const d0 = new Navegador();
    assert.equal((await d0.post('/inventario/api/login', { usuario: 'julio', clave: 'Mango-Canasta-7' })).status, 200);
    let r = await d0.post('/inventario/api/usuarios', { nombre: 'X', usuario: 'xx', clave: 'Inventario-2026', rol: 'encargado' });
    assert.notEqual(r.status, 200, 'la base vieja NO tendría que aceptar "encargado"');
    const ana0 = new Navegador();
    assert.equal((await ana0.post('/inventario/api/login', { usuario: 'ana', clave: 'Papaya-Rio-22' })).status, 200);
    console.log('  · base vieja cargada: 3 tiendas, 3 usuarios con ventas, movimientos y un cierre');
    apagar();
    await new Promise(r => setTimeout(r, 1500));

    /* ── 2. código nuevo sobre la misma base ── */
    fs.writeFileSync(DB_JS, NUEVO);
    await arrancar();
    const dueno = new Navegador();

    await caso('el dueño entra con su misma clave, y la vendedora sigue con su sesión abierta', async () => {
      r = await dueno.post('/inventario/api/login', { usuario: 'julio', clave: 'Mango-Canasta-7' });
      assert.equal(r.status, 200, r.texto);
      r = await ana0.get('/inventario/api/yo');
      assert.equal(r.status, 200, 'la cookie de antes de la migración sigue sirviendo (misma versión de sesión)');
      assert.equal(r.json.usuario.tienda, 'Chimoré');
    });

    await caso('Shinahota entra como tienda #4 y las otras conservan su número', async () => {
      r = await dueno.get('/inventario/api/yo');
      assert.deepEqual(r.json.tiendas.map(t => t.id + ':' + t.nombre), ['1:Ivirgarzama', '2:Chimoré', '3:Entre Ríos', '4:Shinahota']);
    });

    await caso('los usuarios quedan iguales (número, tienda, dado de baja)', async () => {
      r = await dueno.get('/inventario/api/usuarios');
      const u = Object.fromEntries(r.json.map(x => [x.usuario, x]));
      assert.equal(u.julio.id, 1); assert.equal(u.ana.id, 4); assert.equal(u.ana.tienda_id, 2);
      assert.equal(u.luis.id, 7); assert.equal(u.luis.activo, 0);
      assert.equal(r.json.length, 3);
      assert.equal((await new Navegador().post('/inventario/api/login', { usuario: 'luis', clave: 'Luis-Baja-2026' })).status, 401, 'el dado de baja sigue sin entrar');
    });

    await caso('ventas, movimientos y cierres siguen a nombre de quien los hizo', async () => {
      r = await dueno.get('/inventario/api/ventas');
      assert.deepEqual(r.json.map(v => v.id + ':' + v.vendedor).sort(), ['1:Ana', '2:Luis']);
      r = await dueno.get('/inventario/api/movimientos');
      assert.deepEqual(r.json.map(m => m.id + ':' + m.usuario).sort(), ['1:Don Julio', '2:Don Julio', '3:Ana', '4:Luis']);
      r = await dueno.get('/inventario/api/caja?tienda=1');
      assert.equal(r.status, 200, r.texto);
      assert.deepEqual(r.json.cierres.map(c => c.usuario), ['Ana']);
    });

    await caso('ya se puede crear la encargada, y trabaja en Shinahota', async () => {
      r = await dueno.post('/inventario/api/usuarios', { nombre: 'Rosa', usuario: 'rosa', clave: 'Inventario-2026', rol: 'encargado' });
      assert.equal(r.status, 200, r.texto);
      const rosa = new Navegador();
      assert.equal((await rosa.post('/inventario/api/login', { usuario: 'rosa', clave: 'Inventario-2026' })).status, 200);
      r = await rosa.post('/inventario/api/transferencias', { origen: 2, destino: 4, items: [{ producto_id: 1, cantidad: 3 }] });
      assert.equal(r.status, 200, r.texto);
      r = await rosa.get('/inventario/api/productos');
      assert.deepEqual(r.json.find(p => p.id === 1).stock_tiendas, { 2: 6, 3: 8, 4: 3 });
      assert.equal((await rosa.get('/inventario/api/caja?tienda=1')).status, 403);
    });

    await caso('eliminar a una vendedora con ventas la da de baja, no la borra', async () => {
      r = await dueno.post('/inventario/api/usuarios/eliminar', { id: 4 });
      assert.equal(r.status, 200, r.texto);
      assert.equal(r.json.borrado, false, 'tiene ventas: se da de baja, no se borra');
    });

    await caso('al reiniciar otra vez no rehace nada ni duplica tiendas', async () => {
      apagar();
      await new Promise(r => setTimeout(r, 1500));
      await arrancar();
      const d2 = new Navegador();
      assert.equal((await d2.post('/inventario/api/login', { usuario: 'julio', clave: 'Mango-Canasta-7' })).status, 200);
      r = await d2.get('/inventario/api/yo');
      assert.equal(r.json.tiendas.length, 4);
      r = await d2.get('/inventario/api/usuarios');
      assert.equal(r.json.length, 4);
    });

    console.log('\n  Todo bien: ' + ok + ' comprobaciones.\n');
  } catch (e) {
    console.error('\n  ✗ FALLÓ: ' + e.message + '\n');
    console.error(salida.split('\n').filter(l => /error|Error|✘/.test(l)).slice(-20).join('\n'));
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(DB_JS, NUEVO);
    apagar();
    await new Promise(r => setTimeout(r, 800));
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
  }
})();
