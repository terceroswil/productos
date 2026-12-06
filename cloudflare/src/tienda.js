/* ══════════════════════════════════════════════════════════════════════
   Los Caseritos en Cloudflare — los datos y todo lo que los cambia

   Esto es un "Durable Object": UN solo programa en toda la nube que guarda
   la tienda entera en su propio SQLite y atiende los pedidos de a uno. Hace
   lo que en la PC hacían serve.js (panel de la tienda) e
   inventario/servidor.js (inventario de las tres tiendas).

   Lo que en la PC eran archivos, acá son tablas:
       productos.json            → archivos('productos.json')
       stock-inventario.json     → archivos('stock-inventario')
       data/sesiones-cortadas    → archivos('sesiones-cortadas')
       data/respaldos/*.json     → catalogo_respaldos (los últimos 300)
       img/*.jpg                 → fotos + fotos_partes
       data/eventos.jsonl        → eventos
       data/inventario/inventario.db → las tablas del inventario, tal cual

   ⚠️ Las reglas del inventario NO están copiadas acá: se usa el mismo
   inventario/operaciones.js de la PC, a través de base.js. Un arreglo en
   ese archivo vale para los dos lados. Lo que sí está copiado es la capa
   HTTP (qué ruta llama a qué), porque la de la PC escribe en archivos.
   Si se agrega una ruta en inventario/servidor.js o en serve.js, hay que
   agregarla también acá.
   ══════════════════════════════════════════════════════════════════════ */

import { DurableObject } from 'cloudflare:workers';
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import seg from '../../src/seguridad.js';
import op from '../../inventario/operaciones.js';
import dbInventario from '../../inventario/db.js';
import { abrirBase } from './base.js';
import VERSION_PANEL from './version-panel.js';

const { ESQUEMA, migrar, asegurarTiendas } = dbInventario;

/* Normaliza variantes al formato único { nombre, opciones: [{ label, delta }] } */
function normalizarVariantes(v, precioBase){
  if (!v) return null;
  const base = Number(precioBase) || 0;
  if (Array.isArray(v)){
    const opciones = v.map(o => {
      if (!o || typeof o !== 'object') return null;
      const label = String(o.label ?? o.nombre ?? '').trim();
      if (!label) return null;
      const delta = o.delta !== undefined
        ? (Number(o.delta) || 0)
        : (o.precio !== undefined && Number.isFinite(Number(o.precio)) ? Number(o.precio) - base : 0);
      return { label, delta };
    }).filter(Boolean);
    return opciones.length ? { nombre: 'Opción', opciones } : null;
  }
  if (typeof v === 'object' && Array.isArray(v.opciones)){
    const opciones = v.opciones.map(o => {
      if (!o || typeof o !== 'object') return null;
      const label = String(o.label ?? o.nombre ?? '').trim();
      if (!label) return null;
      return { label, delta: Number(o.delta) || 0 };
    }).filter(Boolean);
    return opciones.length ? { nombre: String(v.nombre || 'Opción').trim() || 'Opción', opciones } : null;
  }
  return null;
}

const ESQUEMA_TIENDA = `
CREATE TABLE IF NOT EXISTS archivos(
  nombre      TEXT PRIMARY KEY,
  contenido   TEXT NOT NULL,
  actualizado INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS catalogo_respaldos(
  id        INTEGER PRIMARY KEY,
  fecha     INTEGER NOT NULL,
  contenido TEXT NOT NULL
);
-- Una foto puede pesar más de lo que entra en una fila (2 MB): va en partes.
-- borrada: cuándo se borró. Queda 30 días por si fue un error, sin servirse.
CREATE TABLE IF NOT EXISTS fotos(
  nombre      TEXT PRIMARY KEY,
  tipo        TEXT NOT NULL,
  bytes       INTEGER NOT NULL,
  partes      INTEGER NOT NULL,
  actualizado INTEGER NOT NULL,
  borrada     INTEGER
);
CREATE TABLE IF NOT EXISTS fotos_partes(
  nombre TEXT NOT NULL,
  parte  INTEGER NOT NULL,
  datos  BLOB NOT NULL,
  PRIMARY KEY (nombre, parte)
);
CREATE TABLE IF NOT EXISTS eventos(
  id    INTEGER PRIMARY KEY,
  ts    INTEGER NOT NULL,
  tipo  TEXT NOT NULL,
  pid   INTEGER,
  name  TEXT,
  q     TEXT,
  total REAL,
  items INTEGER
);
CREATE INDEX IF NOT EXISTS eventos_tipo ON eventos(tipo);
`;

const TABLAS_INVENTARIO = ['tiendas', 'usuarios', 'productos', 'ventas', 'venta_items', 'movimientos', 'cierres', 'gastos'];
const TABLAS_TIENDA = ['archivos', 'catalogo_respaldos', 'fotos', 'fotos_partes', 'eventos'];

const PARTE_FOTO = 1500 * 1024;
const DIAS_PAPELERA = 30;
const DIA = 24 * 60 * 60 * 1000;

const IMAGENES_PERMITIDAS = ['img/og.jpg', 'img/og.png'];
const RE_FOTO = /^img\/[a-z0-9][a-z0-9_-]{0,60}\.(jpg|png|webp)$/;
const RE_FOTO_CARGA = /^[a-z0-9][a-z0-9_.-]{0,80}\.(jpg|jpeg|png|webp|avif|svg)$/i;

const TIPOS_FOTO = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' };
const tipoDeFoto = nombre => TIPOS_FOTO[String(nombre).split('.').pop().toLowerCase()] || 'application/octet-stream';

/* Inventario: lo mismo que inventario/servidor.js */
const COOKIE_INV = 'inv_sesion';
const HORAS_SESION = { vendedor: 12, encargado: 12, dueno: 30 * 24 };
const sinTildes = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/* ─────────────────────────── utilidades HTTP ─────────────────────────── */

function json(codigo, obj, extra = {}){
  return new Response(codigo === 204 ? null : JSON.stringify(obj), {
    status: codigo,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, extra)
  });
}

/* Lee el cuerpo con un tope. Pasado el tope contesta 413 legible, como la PC. */
async function leerCuerpo(req, limite){
  const largo = Number(req.headers.get('content-length') || 0);
  const demasiado = () => {
    const e = new Error('El contenido es demasiado grande (máximo ' + Math.round(limite / 1024) + ' KB)');
    e.codigo = 413;
    return e;
  };
  if (largo > limite) throw demasiado();
  const buf = await req.arrayBuffer();
  if (buf.byteLength > limite) throw demasiado();
  return new TextDecoder().decode(buf);
}

function igualesSinFiltrar(a, b){
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/* ══════════════════════════════════════════════════════════════════════ */

export class Tienda extends DurableObject {

  constructor(ctx, env){
    super(ctx, env);
    this.db = abrirBase(ctx);
    this.db.exec(ESQUEMA_TIENDA);
    this.db.exec(ESQUEMA);
    migrar(this.db);
    this.tiendasIniciales();

    /* El "Salir" del panel de la tienda: seguridad.js anota la hora en un
       archivo. Acá ese "archivo" es una fila. */
    this.fsCorte = {
      readFileSync: () => this.leer('sesiones-cortadas') ?? '0',
      writeFileSync: (_ruta, valor) => this.guardar('sesiones-cortadas', String(valor))
    };
    seg.configurarRevocacion('sesiones-cortadas', this.fsCorte);

    this.olvidarCaches();
    /* Igual que la PC al arrancar: el inventario se pone al día con la web */
    try { this.ponerAlDiaConLaWeb(); this.publicarStockWeb(); } catch (e) { /* sin catálogo todavía */ }
  }

  /* Las de TIENDAS_INICIALES que falten (así entró Shinahota): ver inventario/db.js */
  tiendasIniciales(){ asegurarTiendas(this.db); }

  olvidarCaches(){
    this.cacheCatalogo = { firma: '', cuerpo: null };
    this.firmaCatalogoInv = '';
    this.ultimoStockWeb = null;
    this._tiendaWeb = null;
  }

  /* ─────────────── "archivos" ─────────────── */

  leer(nombre){
    const r = this.db.prepare('SELECT contenido FROM archivos WHERE nombre = ?').get(nombre);
    return r ? r.contenido : null;
  }

  leerConFecha(nombre){
    return this.db.prepare('SELECT contenido, actualizado FROM archivos WHERE nombre = ?').get(nombre) || null;
  }

  /* "actualizado" sube siempre, aunque se guarde dos veces en el mismo
     milisegundo: de ese número depende saber que el catálogo cambió. */
  guardar(nombre, contenido){
    const antes = this.db.prepare('SELECT actualizado FROM archivos WHERE nombre = ?').get(nombre);
    const cuando = Math.max(Date.now(), antes ? antes.actualizado + 1 : 0);
    this.db.prepare(`INSERT INTO archivos(nombre, contenido, actualizado) VALUES (?, ?, ?)
                     ON CONFLICT(nombre) DO UPDATE SET contenido = excluded.contenido, actualizado = excluded.actualizado`)
      .run(nombre, contenido, cuando);
  }

  /* Un secreto de la configuración (wrangler secret) o, si no hay, uno
     inventado y GUARDADO: inventarlo en cada arranque sacaría a todos. */
  secreto(nombreEnv, nombreArchivo, minimo){
    const v = this.env[nombreEnv];
    if (v && String(v).length >= minimo) return String(v);
    let s = this.leer(nombreArchivo);
    if (s && s.length >= 32) return s;
    s = crypto.randomBytes(32).toString('hex');
    this.guardar(nombreArchivo, s);
    return s;
  }

  /* ─────────────── fotos ─────────────── */

  escribirFoto(nombre, bytes, tipo){
    this.db.transaccion(() => {
      this.db.prepare('DELETE FROM fotos_partes WHERE nombre = ?').run(nombre);
      let partes = 0;
      for (let desde = 0; desde < bytes.byteLength || partes === 0; desde += PARTE_FOTO){
        this.db.prepare('INSERT INTO fotos_partes(nombre, parte, datos) VALUES (?, ?, ?)')
          .run(nombre, partes++, bytes.subarray(desde, desde + PARTE_FOTO));
        if (!bytes.byteLength) break;
      }
      this.db.prepare(`INSERT INTO fotos(nombre, tipo, bytes, partes, actualizado, borrada) VALUES (?, ?, ?, ?, ?, NULL)
                       ON CONFLICT(nombre) DO UPDATE SET tipo = excluded.tipo, bytes = excluded.bytes, partes = excluded.partes,
                                                         actualizado = excluded.actualizado, borrada = NULL`)
        .run(nombre, tipo, bytes.byteLength, partes, Date.now());
    });
  }

  /* Borrar = mandar a la papelera con otro nombre. Pasados 30 días se va. */
  aLaPapelera(nombre, prefijo){
    const sello = new Date().toISOString().replace(/[:.]/g, '-');
    const nuevo = prefijo + sello + '-' + nombre;
    this.db.transaccion(() => {
      this.db.prepare('UPDATE fotos SET nombre = ?, borrada = ? WHERE nombre = ?').run(nuevo, Date.now(), nombre);
      this.db.prepare('UPDATE fotos_partes SET nombre = ? WHERE nombre = ?').run(nuevo, nombre);
      const viejas = this.db.prepare('SELECT nombre FROM fotos WHERE borrada IS NOT NULL AND borrada < ?').all(Date.now() - DIAS_PAPELERA * DIA);
      for (const v of viejas){
        this.db.prepare('DELETE FROM fotos_partes WHERE nombre = ?').run(v.nombre);
        this.db.prepare('DELETE FROM fotos WHERE nombre = ?').run(v.nombre);
      }
    });
  }

  /* RPC del Worker: los bytes de una foto, o null */
  foto(nombre){
    const f = this.db.prepare('SELECT tipo, bytes FROM fotos WHERE nombre = ? AND borrada IS NULL').get(String(nombre));
    if (!f) return null;
    const salida = new Uint8Array(f.bytes);
    let pos = 0;
    for (const p of this.db.prepare('SELECT datos FROM fotos_partes WHERE nombre = ? ORDER BY parte').all(String(nombre))){
      const u = new Uint8Array(p.datos);
      salida.set(u, pos);
      pos += u.byteLength;
    }
    return { tipo: f.tipo, datos: salida.buffer };
  }

  /* RPC: la versión que se le pega a /img/og.jpg?v=... en la página (ver
     sellarOG en serve.js). null = dejar la que trae el HTML. */
  versionOG(){
    return this.leer('og-version');
  }

  /* ─────────────── catálogo ─────────────── */

  /* RPC: productos.json con el stock del inventario puesto (catalogoConStock
     de serve.js). null si todavía no hay catálogo. */
  textoCatalogo(){
    const cat = this.leerConFecha('productos.json');
    if (!cat) return null;
    const inv = this.leerConFecha('stock-inventario');
    const firma = cat.actualizado + '|' + (inv ? inv.actualizado : 0);
    if (firma === this.cacheCatalogo.firma) return this.cacheCatalogo.cuerpo;

    let cuerpo = cat.contenido;
    if (inv){
      try {
        const delInventario = JSON.parse(inv.contenido);
        const stock = delInventario.stock;
        const datos = JSON.parse(cat.contenido);
        if (stock && typeof stock === 'object' && Array.isArray(datos.productos)){
          let tocados = 0;
          for (const p of datos.productos){
            const s = stock[p.id];
            if (Number.isInteger(s) && s >= 0){ p.stock = s; p.stockInv = true; tocados++; }
          }
          if (tocados){
            if (typeof delInventario.tienda === 'string') datos.stockInvTienda = delInventario.tienda.slice(0, 60);
            cuerpo = JSON.stringify(datos);
          }
        }
      } catch (e) { cuerpo = cat.contenido; }
    }
    this.cacheCatalogo = { firma, cuerpo };
    return cuerpo;
  }

  /* RPC: sitemap.xml y robots.txt, armados del catálogo (generar-sitemap.js
     los escribía como archivos cada vez que se guardaba). */
  textoDinamico(nombre){
    const cat = this.leerConFecha('productos.json');
    if (!cat) return null;
    let datos;
    try { datos = JSON.parse(cat.contenido); } catch (e) { return null; }
    const base = String((datos.tienda && datos.tienda.urlBase) || 'https://loscaseritos.com').replace(/\/$/, '');

    if (nombre === 'robots.txt'){
      return 'User-agent: *\nAllow: /\n' +
        'Disallow: /admin.html\nDisallow: /entrar.html\nDisallow: /panel\nDisallow: /admin\nDisallow: /api/\n' +
        'Disallow: /inventario\n\n' +
        'Sitemap: ' + base + '/sitemap.xml\n';
    }
    if (nombre !== 'sitemap.xml') return null;

    const dia = new Date(cat.actualizado).toISOString().slice(0, 10);
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const urls = [
      { loc: base + '/', prio: '1.0', freq: 'daily' },
      ...(datos.categorias || []).map(c => ({ loc: base + '/?cat=' + encodeURIComponent(c.nombre), prio: '0.7', freq: 'weekly' })),
      ...(datos.productos || []).map(p => ({ loc: base + '/?p=' + p.id, prio: '0.8', freq: 'weekly', img: p.img && p.img[0], titulo: p.name }))
    ];
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
      urls.map(u =>
        '  <url>\n' +
        '    <loc>' + esc(u.loc) + '</loc>\n' +
        '    <lastmod>' + dia + '</lastmod>\n' +
        '    <changefreq>' + u.freq + '</changefreq>\n' +
        '    <priority>' + u.prio + '</priority>\n' +
        (u.img ? '    <image:image>\n      <image:loc>' + esc(base + '/' + u.img) + '</image:loc>\n' +
                 '      <image:title>' + esc(u.titulo) + '</image:title>\n    </image:image>\n' : '') +
        '  </url>'
      ).join('\n') + '\n</urlset>\n';
  }

  /* guardarCatalogo de serve.js, con las mismas trabas: ver los comentarios
     largos allá. */
  guardarCatalogo(texto, confirmado){
    const datos = JSON.parse(texto);
    if (!Array.isArray(datos.productos)) throw new Error('Falta el arreglo "productos"');
    for (const parte of ['tienda', 'contacto', 'categorias', 'envios']){
      if (!datos[parte]) throw new Error('Falta "' + parte + '": eso no es un catálogo completo, es un pedazo suelto');
    }
    if (!Array.isArray(datos.categorias) || !datos.categorias.length) throw new Error('El catálogo necesita al menos una categoría');
    if (!Array.isArray(datos.envios) || !datos.envios.length) throw new Error('El catálogo necesita al menos un pueblo de envío');

    const ids = datos.productos.map(p => p.id);
    if (new Set(ids).size !== ids.length) throw new Error('Hay IDs de producto repetidos');

    /* Un número de producto no se usa DOS veces, nunca (ver serve.js). */
    const previoTexto = this.leer('productos.json');
    let idsDeAntes = new Set(), masAltoDeAntes = 0, previos = 0;
    if (previoTexto){
      try {
        const previo = JSON.parse(previoTexto);
        idsDeAntes = new Set((previo.productos || []).map(p => p.id));
        masAltoDeAntes = Math.max(Number(previo.ultimoId) || 0, ...[...idsDeAntes].map(Number).filter(Number.isFinite), 0);
        previos = (previo.productos || []).length;
      } catch (e) { /* catálogo roto: se acepta el nuevo */ }
    }
    const reusado = datos.productos.find(p => !idsDeAntes.has(p.id) && Number(p.id) <= masAltoDeAntes);
    if (reusado){
      throw new Error('"' + reusado.name + '" quedó con el número #' + reusado.id + ', que ya fue de otro producto. ' +
                      'Recargá el panel (F5) y volvé a crearlo: va a tomar un número nuevo.');
    }
    datos.ultimoId = Math.max(masAltoDeAntes, ...ids.map(Number).filter(Number.isFinite), 0);

    for (const p of datos.productos){
      if (!p) continue;
      delete p.stockInv;
      p.variantes = normalizarVariantes(p.variantes, p.price);
    }
    delete datos.stockInvTienda;

    if (!confirmado && previoTexto && previos >= 5 && datos.productos.length < previos / 2){
      const e = new Error('Este guardado deja ' + datos.productos.length + ' productos de los ' + previos +
                          ' que había. Si es a propósito, confirmá.');
      e.codigo = 409;
      e.confirmable = true;
      throw e;
    }

    this.db.transaccion(() => {
      if (previoTexto){
        this.db.prepare('INSERT INTO catalogo_respaldos(fecha, contenido) VALUES (?, ?)').run(Date.now(), previoTexto);
        this.db.prepare('DELETE FROM catalogo_respaldos WHERE id NOT IN (SELECT id FROM catalogo_respaldos ORDER BY id DESC LIMIT 300)').run();
      }
      this.guardar('productos.json', JSON.stringify(datos, null, 2));
    });
    return datos.productos.length;
  }

  /* guardarImagen de serve.js: la imagen de compartir o una foto de producto */
  guardarImagen({ archivo, dataURL }){
    if (!IMAGENES_PERMITIDAS.includes(archivo) && !RE_FOTO.test(archivo)){
      throw new Error('Nombre de archivo no permitido: ' + archivo);
    }
    const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataURL || '');
    if (!m) throw new Error('La imagen no llegó en el formato esperado');

    const nombre = archivo.slice(4);
    if (this.db.prepare('SELECT 1 FROM fotos WHERE nombre = ? AND borrada IS NULL').get(nombre)) this.aLaPapelera(nombre, '');
    const bytes = Buffer.from(m[2], 'base64');
    this.escribirFoto(nombre, new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), tipoDeFoto(nombre));
    /* la imagen de compartir cambia de URL para que Cloudflare y WhatsApp la pidan de nuevo */
    if (IMAGENES_PERMITIDAS.includes(archivo)) this.guardar('og-version', Date.now().toString(36));
    return { ok: true, archivo, bytes: bytes.byteLength };
  }

  fotosEnUso(){
    const usadas = new Set(IMAGENES_PERMITIDAS.map(a => a.slice(4)));
    const texto = this.leer('productos.json');
    if (!texto) return usadas;
    let datos;
    try { datos = JSON.parse(texto); } catch (e) { throw new Error('El catalogo no se puede leer, no se limpia nada'); }
    for (const p of datos.productos || []){
      for (const img of p.img || []) usadas.add(String(img).split('/').pop());
    }
    return usadas;
  }

  fotosHuerfanas(){
    const usadas = this.fotosEnUso();
    return this.db.prepare('SELECT nombre, bytes FROM fotos WHERE borrada IS NULL').all()
      .filter(f => /[.](jpg|jpeg|png|webp)$/i.test(f.nombre) && !usadas.has(f.nombre))
      .map(f => ({ archivo: 'img/' + f.nombre, bytes: f.bytes }))
      .sort((a, b) => b.bytes - a.bytes);
  }

  borrarFoto(archivo){
    if (!RE_FOTO.test(archivo)) throw new Error('Nombre de archivo no permitido: ' + archivo);
    const nombre = archivo.slice(4);
    if (this.fotosEnUso().has(nombre)) throw new Error('Esa foto la esta usando un producto: ' + archivo);
    const f = this.db.prepare('SELECT bytes FROM fotos WHERE nombre = ? AND borrada IS NULL').get(nombre);
    if (!f) return { ok: true, archivo, bytes: 0, yaNoEstaba: true };
    this.aLaPapelera(nombre, 'borrada-');
    return { ok: true, archivo, bytes: f.bytes };
  }

  /* ─────────────── analítica ─────────────── */

  registrarEvento(ev){
    this.db.prepare('INSERT INTO eventos(ts, tipo, pid, name, q, total, items) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      Date.now(),
      String(ev.tipo || '').slice(0, 24),
      ev.id != null && Number.isFinite(Number(ev.id)) ? Number(ev.id) : null,
      ev.name ? String(ev.name).slice(0, 80) : null,
      ev.q ? String(ev.q).slice(0, 60) : null,
      ev.total != null && Number.isFinite(Number(ev.total)) ? Number(ev.total) : null,
      ev.items != null && Number.isFinite(Number(ev.items)) ? Number(ev.items) : null
    );
  }

  resumenEventos(){
    const t = this.db.prepare('SELECT COUNT(*) AS n, MIN(ts) AS desde FROM eventos').get();
    if (!t.n) return { total: 0, vistas: [], busquedas: [], sinResultado: [], pedidos: [] };
    const contar = (tipo, col) => this.db.prepare(
      `SELECT ${col} AS valor, COUNT(*) AS veces FROM eventos WHERE tipo = ? AND ${col} IS NOT NULL AND ${col} <> ''
       GROUP BY ${col} ORDER BY veces DESC LIMIT 20`).all(tipo);
    const p = this.db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS suma FROM eventos WHERE tipo = 'pedido'").get();
    return {
      total: t.n,
      desde: t.desde,
      vistas: contar('ver', 'name'),
      agregados: contar('agregar', 'name'),
      busquedas: contar('busqueda', 'q'),
      sinResultado: contar('busqueda_vacia', 'q'),
      pedidos: { cantidad: p.n, montoTotal: p.suma, promedio: p.n ? Math.round(p.suma / p.n) : 0 }
    };
  }

  /* ─────────────── panel de la tienda: quién entra ─────────────── */

  get conLogin(){ return !!(this.env.PANEL_CLAVE_HASH || this.env.PANEL_CLAVE); }
  get usuarioPanel(){ return this.env.PANEL_USUARIO || 'admin'; }
  get secretoPanel(){ return this.secreto('SESION_SECRETO', 'panel-secreto', 1); }

  claveCorrecta(clave){
    if (this.env.PANEL_CLAVE_HASH) return seg.verificarClave(clave, this.env.PANEL_CLAVE_HASH);
    if (this.env.PANEL_CLAVE) return igualesSinFiltrar(clave, this.env.PANEL_CLAVE);
    return false;
  }

  /* RPC del Worker: ¿esta cookie abre el panel? */
  permiso(cookie){
    if (!this.conLogin) return false;
    const c = seg.leerCookies(cookie);
    return !!seg.leerSesion(c.lc_sesion, this.secretoPanel);
  }

  /* ─────────────── inventario: plomería ─────────────── */

  get tiendaWeb(){
    if (this._tiendaWeb) return this._tiendaWeb;
    const tiendas = op.listarTiendas(this.db);
    const pedida = this.env.INV_TIENDA_WEB;
    let t = tiendas[0];
    if (pedida){
      const x = tiendas.find(y => sinTildes(y.nombre) === sinTildes(pedida));
      if (x) t = x;
      else console.error('INV_TIENDA_WEB dice "' + pedida + '" y esa tienda no existe. Se usa ' + (t && t.nombre) + '.');
    }
    return (this._tiendaWeb = t || null);
  }

  publicarStockWeb(){
    try {
      const t = this.tiendaWeb;
      if (!t) return;
      const contenido = JSON.stringify({ tienda: t.nombre, stock: op.stockParaLaWeb(this.db, t.id) });
      if (contenido === this.ultimoStockWeb) return;
      if (this.leer('stock-inventario') !== contenido) this.guardar('stock-inventario', contenido);
      this.ultimoStockWeb = contenido;
    } catch (e) {
      console.error('no se pudo pasarle el stock a la tienda web:', e.message);
    }
  }

  ponerAlDiaConLaWeb(forzar = false){
    const cat = this.leerConFecha('productos.json');
    if (!cat){
      if (forzar) throw new op.ErrorUso('No se encuentra el catálogo de la tienda web');
      return null;
    }
    const firma = String(cat.actualizado);
    if (!forzar && firma === this.firmaCatalogoInv) return null;
    try {
      let datos;
      try { datos = JSON.parse(cat.contenido); } catch (e) { throw new op.ErrorUso('No se pudo leer el catálogo de la tienda web'); }
      const r = op.sincronizarCatalogo(this.db, datos);
      this.firmaCatalogoInv = firma;
      if (r.nuevos || r.actualizados || r.vinculados || r.desvinculados){
        console.log('catálogo de la web: ' + r.nuevos + ' nuevos, ' + r.actualizados + ' actualizados, ' +
                    r.vinculados + ' vinculados, ' + r.desvinculados + ' ya no están');
      }
      this.publicarStockWeb();
      return r;
    } catch (e) {
      if (forzar) throw e;
      console.error('no se pudo leer el catálogo de la web:', e.message);
      return null;
    }
  }

  /* ══════════════════════════ pedidos ══════════════════════════ */

  async fetch(req){
    const url = new URL(req.url);
    const ruta = decodeURIComponent(url.pathname);   // el Worker ya la revisó
    const ip = req.headers.get('x-caseritos-ip') || 'desconocida';

    if (ruta.startsWith('/inventario/api/')) return this.apiInventario(req, url, ruta.slice('/inventario'.length), ip);
    if (ruta.startsWith('/api/')) return this.apiTienda(req, url, ruta, ip);
    if (ruta === '/__carga' && req.method === 'POST') return this.carga(req);
    if (ruta === '/__respaldo' && req.method === 'GET') return this.respaldo(req);
    if (ruta === '/__acceso') return this.acceso(req);
    return new Response('No existe', { status: 404 });
  }

  /* ─────────────── API del panel de la tienda (serve.js) ─────────────── */

  async apiTienda(req, url, ruta, ip){
    const GET = req.method === 'GET', POST = req.method === 'POST';
    const seguro = url.protocol === 'https:' ? '; Secure' : '';
    try {
      if (ruta === '/api/evento' && POST){
        this.registrarEvento(JSON.parse(await leerCuerpo(req, 8 * 1024)));
        return json(204);
      }

      if (ruta === '/api/login' && POST){
        if (!this.conLogin) return json(503, { error: 'Falta configurar la clave del panel (PANEL_CLAVE_HASH)' });
        const espera = seg.estaBloqueado(ip);
        if (espera) return json(429, { error: 'Demasiados intentos. Probá en ' + Math.ceil(espera / 60) + ' minutos.' });

        const { usuario, clave } = JSON.parse(await leerCuerpo(req, 4 * 1024));
        const usuarioOk = String(usuario || '').trim().toLowerCase() === this.usuarioPanel.toLowerCase();
        if (!usuarioOk || !this.claveCorrecta(String(clave ?? ''))){
          seg.anotarFallo(ip);
          console.log('intento fallido en el panel desde ' + ip);
          const bloqueo = seg.estaBloqueado(ip);
          if (bloqueo) return json(429, { error: 'Demasiados intentos. Probá en ' + Math.ceil(bloqueo / 60) + ' minutos.' });
          return json(401, { error: 'Usuario o clave incorrectos', quedan: seg.intentosRestantes(ip) });
        }
        seg.limpiarIntentos(ip);
        const sesion = seg.crearSesion(this.usuarioPanel, this.secretoPanel);
        console.log('entró al panel desde ' + ip);
        return json(200, { ok: true }, {
          'Set-Cookie': 'lc_sesion=' + sesion + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (30 * 24 * 60 * 60) + seguro
        });
      }

      if (ruta === '/api/salir' && POST){
        seg.revocarSesiones(this.fsCorte);
        return json(200, { ok: true }, { 'Set-Cookie': 'lc_sesion=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' + seguro });
      }

      if (ruta === '/api/quien-soy' && GET){
        /* conLogin siempre true: en la nube el panel NUNCA se abre sin clave */
        return json(200, { conLogin: true, dentro: this.permiso(req.headers.get('cookie')), usuario: this.usuarioPanel, version: VERSION_PANEL });
      }

      /* ── de acá para abajo hay que tener permiso ── */
      if (!this.permiso(req.headers.get('cookie'))) return json(401, { error: 'Necesitás entrar con tu clave' });

      if (ruta === '/api/eventos' && GET) return json(200, this.resumenEventos());

      if (ruta === '/api/guardar' && POST){
        const n = this.guardarCatalogo(await leerCuerpo(req, 2 * 1024 * 1024), url.searchParams.get('confirmar') === '1');
        console.log('catálogo guardado (' + n + ' productos)');
        try { this.ponerAlDiaConLaWeb(); } catch (e) { /* el catálogo ya quedó guardado */ }
        return json(200, { ok: true, productos: n });
      }
      if (ruta === '/api/guardar-imagen' && POST){
        const r = this.guardarImagen(JSON.parse(await leerCuerpo(req, 12 * 1024 * 1024)));
        console.log('imagen guardada: ' + r.archivo + ' (' + Math.round(r.bytes / 1024) + ' KB)');
        return json(200, r);
      }
      if (ruta === '/api/fotos-sin-usar' && GET){
        const fotos = this.fotosHuerfanas();
        return json(200, { fotos, total: fotos.length, bytes: fotos.reduce((s, f) => s + f.bytes, 0) });
      }
      if (ruta === '/api/borrar-foto' && POST){
        const { archivo } = JSON.parse(await leerCuerpo(req, 4 * 1024));
        return json(200, this.borrarFoto(archivo));
      }
      if (ruta === '/api/limpiar-fotos' && POST){
        let n = 0, bytes = 0;
        const fallaron = [];
        for (const f of this.fotosHuerfanas()){
          try { const r = this.borrarFoto(f.archivo); n++; bytes += r.bytes; }
          catch (e) { fallaron.push(f.archivo + ': ' + e.message); }
        }
        return json(200, { ok: true, borradas: n, bytes, fallaron });
      }
      return json(404, { error: 'Ruta no encontrada' });
    } catch (e) {
      if (!e.codigo && !(e instanceof SyntaxError)) console.error('error en ' + req.method + ' ' + ruta + ':', e);
      return json(e.codigo || 400, { error: e.message, confirmable: !!e.confirmable });
    }
  }

  /* ─────────────── API del inventario (inventario/servidor.js) ─────────────── */

  async apiInventario(req, url, ruta, ip){
    const GET = req.method === 'GET', POST = req.method === 'POST';
    const db = this.db;
    const cabeceras = {};
    const responder = (codigo, obj) => json(codigo, obj, cabeceras);
    const SECRETO = this.secreto('INV_SECRETO', 'inv-secreto', 32);
    const FRENO_DE_INTENTOS = this.env.INV_FRENO_INTENTOS !== '0';
    const seguro = url.protocol === 'https:' ? '; Secure' : '';

    const ponerSesion = u => {
      const horas = HORAS_SESION[u.rol] || 12;
      const valor = seg.crearSesion(op.idDeSesion(u), SECRETO, horas / 24);
      cabeceras['Set-Cookie'] = COOKIE_INV + '=' + valor + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + (horas * 3600) + seguro;
    };
    const usuarioActual = () => {
      const cookies = seg.leerCookies(req.headers.get('cookie'));
      return op.usuarioDeSesion(db, seg.leerSesion(cookies[COOKIE_INV], SECRETO));
    };

    try {
      if (!GET && !POST) return responder(405, { error: 'Método no permitido' });

      let d = {};
      if (POST){
        if (!String(req.headers.get('content-type') || '').startsWith('application/json')){
          return responder(415, { error: 'El pedido tiene que ir en JSON' });
        }
        const texto = await leerCuerpo(req, 256 * 1024);
        d = texto ? JSON.parse(texto) : {};
        if (!d || typeof d !== 'object' || Array.isArray(d)) return responder(400, { error: 'El pedido llegó mal' });
      }
      const q = Object.fromEntries(url.searchParams);

      /* ── sin sesión ── */
      if (GET && ruta === '/api/estado'){
        return responder(200, { configurado: op.contarUsuarios(db) > 0, esLocal: false });
      }
      if (POST && ruta === '/api/configurar'){
        /* En la PC la cuenta del dueño se crea desde esa computadora. En la
           nube no hay "esta computadora": las cuentas llegan con la carga de
           datos (cloudflare/herramientas/subir-datos.cjs). */
        return responder(403, { error: 'La primera configuración se hace en la computadora y después se suben los datos' });
      }

      if (POST && ruta === '/api/login'){
        const espera = FRENO_DE_INTENTOS ? seg.estaBloqueado(ip) : 0;
        if (espera) return responder(429, { error: 'Demasiados intentos. Pruebe de nuevo en ' + Math.ceil(espera / 60) + ' minutos.' });
        const u = op.verificarLogin(db, d.usuario, d.clave);
        if (!u){
          console.log('intento fallido en el inventario desde ' + ip);
          if (!FRENO_DE_INTENTOS) return responder(401, { error: 'Usuario o clave incorrectos' });
          seg.anotarFallo(ip);
          const bloqueo = seg.estaBloqueado(ip);
          if (bloqueo) return responder(429, { error: 'Demasiados intentos. Pruebe de nuevo en ' + Math.ceil(bloqueo / 60) + ' minutos.' });
          return responder(401, { error: 'Usuario o clave incorrectos', quedan: seg.intentosRestantes(ip) });
        }
        seg.limpiarIntentos(ip);
        ponerSesion(u);
        console.log('entró ' + u.usuario + ' (' + u.rol + ') desde ' + ip);
        return responder(200, { ok: true });
      }

      if (POST && ruta === '/api/salir'){
        const u = usuarioActual();
        if (u) op.cerrarSesiones(db, u.id);
        cabeceras['Set-Cookie'] = COOKIE_INV + '=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' + seguro;
        return responder(200, { ok: true });
      }

      /* ── de acá para abajo hay que haber entrado ── */
      const yo = usuarioActual();
      if (!yo) return responder(401, { error: 'La sesión terminó. Hay que entrar de nuevo.' });

      const tiendaWeb = this.tiendaWeb;

      if (GET && ruta === '/api/yo'){
        return responder(200, { usuario: op.datosPublicos(yo), tiendas: op.listarTiendas(db),
                                minutosParaAnular: op.MINUTOS_PARA_ANULAR, inicioDelDia: op.inicioDelDia(),
                                tiendaWeb: tiendaWeb && tiendaWeb.id });
      }

      if (GET && ruta === '/api/productos'){
        this.ponerAlDiaConLaWeb();
        return responder(200, op.listarProductos(db, yo, { inactivos: q.inactivos === '1' }));
      }
      if (POST && ruta === '/api/productos'){
        return responder(200, { ok: true, id: op.guardarProducto(db, yo, d) });
      }
      if (POST && ruta === '/api/productos/eliminar'){
        const r = op.eliminarProducto(db, yo, d);
        this.publicarStockWeb();
        return responder(200, r);
      }
      if (POST && ruta === '/api/productos/importar'){
        if (yo.rol !== 'dueno') return responder(403, { error: 'Esto lo puede hacer solo el dueño' });
        return responder(200, this.ponerAlDiaConLaWeb(true));
      }

      if (POST && ruta === '/api/ventas'){
        this.ponerAlDiaConLaWeb();
        const r = op.registrarVenta(db, yo, d);
        this.publicarStockWeb();
        return responder(200, r);
      }
      if (GET && ruta === '/api/ventas'){
        return responder(200, op.listarVentas(db, yo, q));
      }
      if (POST && ruta === '/api/ventas/anular'){
        const r = op.anularVenta(db, yo, d.id, d.motivo);
        this.publicarStockWeb();
        console.log('venta #' + r.id + ' anulada por ' + yo.usuario);
        return responder(200, r);
      }

      if (POST && ruta === '/api/entradas'){
        const r = op.registrarEntrada(db, yo, d);
        this.publicarStockWeb();
        return responder(200, r);
      }
      if (POST && ruta === '/api/stock'){
        const r = op.establecerStock(db, yo, d);
        this.publicarStockWeb();
        return responder(200, r);
      }

      if (GET && ruta === '/api/movimientos') return responder(200, op.listarMovimientos(db, yo, q));
      if (GET && ruta === '/api/resumen') return responder(200, op.resumenHoy(db, yo));

      if (POST && ruta === '/api/mi-clave'){
        const id = op.cambiarMiClave(db, yo, d);
        const renovado = op.usuarioDeSesion(db, { u: id + '.' + db.prepare('SELECT version_sesion v FROM usuarios WHERE id = ?').get(id).v });
        if (renovado) ponerSesion(renovado);
        console.log(yo.usuario + ' cambió su clave');
        return responder(200, { ok: true });
      }

      if (POST && ruta === '/api/gastos'){
        const r = op.registrarGasto(db, yo, d);
        return responder(200, r);
      }
      if (POST && ruta === '/api/transferencias'){
        const r = op.transferir(db, yo, d);
        this.publicarStockWeb();
        return responder(200, r);
      }

      if (GET && ruta === '/api/caja'){
        return responder(200, Object.assign(op.estadoDeCaja(db, yo, q.tienda), { cierres: op.listarCierres(db, yo) }));
      }
      if (POST && ruta === '/api/caja/cerrar') return responder(200, op.cerrarCaja(db, yo, d));
      if (GET && ruta === '/api/reporte') return responder(200, op.reporte(db, yo, q));

      if (GET && ruta === '/api/usuarios'){
        if (yo.rol !== 'dueno') return responder(403, { error: 'Esto lo puede hacer solo el dueño' });
        return responder(200, op.listarUsuarios(db));
      }
      if (POST && ruta === '/api/tiendas'){
        const r = op.crearTienda(db, yo, d);
        return responder(200, Object.assign({ ok: true, tiendas: op.listarTiendas(db) }, r));
      }
      if (POST && ruta === '/api/usuarios/eliminar') return responder(200, op.eliminarUsuario(db, yo, d));
      if (POST && ruta === '/api/usuarios'){
        const id = op.guardarUsuario(db, yo, d);
        if (id === yo.id){
          const renovado = op.usuarioDeSesion(db, { u: id + '.' + db.prepare('SELECT version_sesion v FROM usuarios WHERE id = ?').get(id).v });
          if (renovado) ponerSesion(renovado);
        }
        return responder(200, { ok: true, id });
      }

      return responder(404, { error: 'Ruta no encontrada' });
    } catch (e) {
      if (e instanceof op.ErrorUso || e.codigo) return responder(e.codigo || 400, Object.assign({ error: e.message }, e.extra));
      if (e instanceof SyntaxError) return responder(400, { error: 'El pedido llegó mal' });
      console.error('error en ' + req.method + ' ' + ruta + ':', e);
      return responder(500, { error: 'Algo falló en el servidor. Intente de nuevo.' });
    }
  }

  /* ══════════════ carga desde la PC y respaldo hacia la PC ══════════════
     Solo con CARGA_SECRETO (wrangler secret). Sin ese secreto, o con otro,
     estas dos rutas contestan 404 como si no existieran. */

  autorizado(req){
    const s = this.env.CARGA_SECRETO;
    if (!s || String(s).length < 32) return false;
    return igualesSinFiltrar(req.headers.get('authorization') || '', 'Bearer ' + s);
  }

  async carga(req){
    if (!this.autorizado(req)) return new Response('No existe', { status: 404 });
    let d;
    try { d = JSON.parse(await leerCuerpo(req, 90 * 1024 * 1024)); }
    catch (e) { return json(e.codigo || 400, { error: e.message }); }

    const vacia = !this.leer('productos.json') && op.contarUsuarios(this.db) === 0 &&
                  this.db.prepare('SELECT COUNT(*) AS n FROM movimientos').get().n === 0;
    if (!vacia && !d.pisar){
      return json(409, { error: 'La nube ya tiene datos. Para reemplazarlos con los de la PC, repetir con --pisar' });
    }

    const cuenta = {};
    try {
      this.db.transaccion(() => {
        /* DROP y no DELETE: los movimientos y las ventas no se pueden borrar
           (los triggers lo impiden), pero tirar la tabla entera sí. */
        for (const t of [...TABLAS_INVENTARIO].reverse()) this.db.exec('DROP TABLE IF EXISTS ' + t);
        for (const t of TABLAS_TIENDA) this.db.exec('DELETE FROM ' + t);
        this.db.exec(ESQUEMA);
        migrar(this.db);

        const inv = d.inventario || {};
        for (const t of TABLAS_INVENTARIO){
          const filas = Array.isArray(inv[t]) ? inv[t] : [];
          const columnas = this.db.prepare('PRAGMA table_info(' + t + ')').all().map(c => c.name);
          for (const fila of filas){
            const cols = Object.keys(fila).filter(c => columnas.includes(c));
            this.db.prepare('INSERT INTO ' + t + '(' + cols.join(', ') + ') VALUES (' + cols.map(() => '?').join(', ') + ')')
              .run(...cols.map(c => fila[c]));
          }
          cuenta[t] = filas.length;
        }
        this.tiendasIniciales();

        if (d.catalogo){
          if (Array.isArray(d.catalogo.productos)){
            for (const p of d.catalogo.productos){
              if (p) p.variantes = normalizarVariantes(p.variantes, p.price);
            }
          }
          this.guardar('productos.json', JSON.stringify(d.catalogo, null, 2));
          cuenta.productosWeb = Array.isArray(d.catalogo.productos) ? d.catalogo.productos.length : 0;
        }
        cuenta.fotos = 0;
        for (const f of d.fotos || []){
          if (!RE_FOTO_CARGA.test(String(f.nombre))) throw new Error('Nombre de foto no permitido: ' + f.nombre);
          const b = Buffer.from(String(f.base64 || ''), 'base64');
          this.escribirFoto(f.nombre, new Uint8Array(b.buffer, b.byteOffset, b.byteLength), tipoDeFoto(f.nombre));
          cuenta.fotos++;
        }
        cuenta.eventos = 0;
        for (const ev of d.eventos || []){
          this.db.prepare('INSERT INTO eventos(ts, tipo, pid, name, q, total, items) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
            Number(ev.ts) || Date.now(), String(ev.tipo || '').slice(0, 24),
            ev.id != null && Number.isFinite(Number(ev.id)) ? Number(ev.id) : null,
            ev.name ? String(ev.name).slice(0, 80) : null, ev.q ? String(ev.q).slice(0, 60) : null,
            ev.total != null && Number.isFinite(Number(ev.total)) ? Number(ev.total) : null,
            ev.items != null && Number.isFinite(Number(ev.items)) ? Number(ev.items) : null);
          cuenta.eventos++;
        }
        if (Number(d.sesionesCortadas) > 0) this.guardar('sesiones-cortadas', String(Number(d.sesionesCortadas)));
      });
    } catch (e) {
      console.error('la carga falló, no se cambió nada:', e);
      return json(400, { error: 'La carga falló y no se cambió nada: ' + e.message });
    }

    seg.configurarRevocacion('sesiones-cortadas', this.fsCorte);
    this.olvidarCaches();
    let sincronizado = null;
    try { sincronizado = this.ponerAlDiaConLaWeb(true); this.publicarStockWeb(); }
    catch (e) { sincronizado = { error: e.message }; }
    console.log('datos cargados desde la PC:', JSON.stringify(cuenta));
    return json(200, { ok: true, cargado: cuenta, inventarioConLaWeb: sincronizado });
  }

  /* Cambiar el usuario o la clave de cualquiera, sobre todo del dueño cuando
     se olvidó la suya (nadie más se la puede cambiar desde la pantalla).
     La usa herramientas/cambiar-clave.cjs, opción 3. Llega el RESUMEN de la
     clave, nunca la clave. GET lista los usuarios; POST cambia uno. */
  async acceso(req){
    if (!this.autorizado(req)) return new Response('No existe', { status: 404 });
    try {
      if (req.method === 'GET') return json(200, { usuarios: op.listarUsuarios(this.db) });
      if (req.method !== 'POST') return new Response('No existe', { status: 404 });
      const r = op.cambiarAcceso(this.db, JSON.parse(await leerCuerpo(req, 8 * 1024)));
      console.log('acceso cambiado desde la PC: usuario #' + r.id + (r.antes !== r.usuario ? ' (nombre de usuario nuevo)' : '') +
                  (r.claveCambiada ? ' (clave nueva)' : ''));
      return json(200, Object.assign({ ok: true }, r));
    } catch (e) {
      if (e instanceof op.ErrorUso) return json(e.codigo || 400, { error: e.message });
      if (e.codigo) return json(e.codigo, { error: e.message });
      if (e instanceof SyntaxError) return json(400, { error: 'El pedido no es JSON' });
      console.error('acceso:', e);
      return json(500, { error: 'Algo falló en el servidor' });
    }
  }

  respaldo(req){
    if (!this.autorizado(req)) return new Response('No existe', { status: 404 });
    const inventario = {};
    for (const t of TABLAS_INVENTARIO) inventario[t] = this.db.prepare('SELECT * FROM ' + t + ' ORDER BY rowid').all();
    const catalogo = this.leer('productos.json');
    const fotos = this.db.prepare('SELECT nombre FROM fotos WHERE borrada IS NULL ORDER BY nombre').all().map(f => {
      const x = this.foto(f.nombre);
      return { nombre: f.nombre, tipo: x.tipo, base64: Buffer.from(x.datos).toString('base64') };
    });
    const eventos = this.db.prepare('SELECT ts, tipo, pid AS id, name, q, total, items FROM eventos ORDER BY id').all();
    return json(200, {
      version: 1,
      fecha: Date.now(),
      catalogo: catalogo ? JSON.parse(catalogo) : null,
      catalogoRespaldos: this.db.prepare('SELECT fecha, contenido FROM catalogo_respaldos ORDER BY id').all(),
      fotos,
      eventos,
      sesionesCortadas: Number(this.leer('sesiones-cortadas')) || 0,
      inventario
    });
  }
}
