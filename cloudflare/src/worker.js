/* ══════════════════════════════════════════════════════════════════════
   Los Caseritos en Cloudflare — la puerta de entrada

   Toda visita pasa primero por acá (run_worker_first en wrangler.jsonc).
   Este archivo decide qué se ve y quién lo ve, igual que el manejador de
   estáticos de serve.js:

   - Las páginas (HTML, JS, íconos) salen de la carpeta publico/, que arma
     herramientas/preparar.cjs copiando SOLO lo que hace falta.
   - Lo que cambia (catálogo, fotos, panel, inventario) lo atiende el
     Durable Object de tienda.js, que es donde están los datos.

   ⚠️ LISTA BLANCA, como en la PC: lo que no figura acá abajo da 404,
   aunque el archivo esté en publico/.
   ══════════════════════════════════════════════════════════════════════ */

export { Tienda } from './tienda.js';

/* Lo que ve cualquiera */
const PUBLICO = new Set([
  '/tienda-publicada.html', '/index.html', '/entrar.html',
  '/sw.js', '/manifest.webmanifest',
  '/logo.svg', '/icono.svg', '/icono-mascara.svg', '/favicon.ico'
]);

/* Lo que pide haber entrado al panel. Segmentos `[a-z0-9_-][a-z0-9._-]*`:
   no pueden ser ".." ni un archivo oculto (ver esPublico en serve.js). */
const SEG = '[a-z0-9_-][a-z0-9._-]*';
const PRIVADO = [
  /^\/admin\.html$/,
  /^\/herramientas\/og\.html$/,
  new RegExp('^/guias/' + SEG + '(/' + SEG + ')?$', 'i'),
  new RegExp('^/logos/' + SEG + '$', 'i')
];

/* "tutienda.com/panel" se dicta por teléfono sin explicar el .html */
const ATAJOS = {
  '/panel': '/admin.html', '/panel/': '/admin.html',
  '/admin': '/admin.html', '/admin/': '/admin.html',
  '/entrar': '/entrar.html', '/entrar/': '/entrar.html'
};

/* La pantalla del inventario: estos tres archivos y nada más */
const INVENTARIO = {
  '/inventario/': '/inventario/index.html',
  '/inventario/index.html': '/inventario/index.html',
  '/inventario/app.js': '/inventario/app.js',
  '/inventario/estilos.css': '/inventario/estilos.css'
};
const CABECERAS_INVENTARIO = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; " +
                             "script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Robots-Tag': 'noindex, nofollow'
};

const RE_FOTO = /^\/img\/[^/]+\.(jpg|jpeg|png|webp|avif|svg)$/i;

/* Las imágenes casi nunca cambian: caché larga. El HTML y el catálogo sí. */
function cacheDe(ruta){
  if (/\.(jpg|jpeg|png|webp|avif|svg|ico)$/i.test(ruta)) return 'public, max-age=604800';
  if (/\.(json|html)$/i.test(ruta)) return 'no-cache';
  return 'public, max-age=3600';
}

/* Un solo Durable Object para toda la tienda. "sam" = Sudamérica: se crea
   cerca de Bolivia (solo cuenta la primera vez, cuando nace). */
function tienda(env){
  return env.TIENDA.get(env.TIENDA.idFromName('loscaseritos'), { locationHint: 'sam' });
}

function pagina(codigo, html){
  return new Response(html, { status: codigo, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
const noExiste = rel => pagina(404, '<h1>404</h1><p>No existe <code>' + rel.replace(/[<>&]/g, '') +
                                    '</code></p><p><a href="/">Volver a la tienda</a></p>');
const invalida = () => pagina(400, '<h1>400</h1><p>Dirección inválida.</p><p><a href="/">Ir a la tienda</a></p>');

async function archivo(env, url, rel, cache){
  const r = await env.ASSETS.fetch(new Request(url.origin + rel));
  if (r.status !== 200) return noExiste(rel);
  const h = new Headers(r.headers);
  h.set('Cache-Control', cache);
  h.set('X-Content-Type-Options', 'nosniff');
  /* Cloudflare manda "text/javascript" a secas; la PC decía charset=utf-8.
     Sin eso, abrir un .js suelto puede mostrar mal las tildes. */
  const tipo = h.get('Content-Type') || '';
  if (/^(text\/|application\/(javascript|json|xml|manifest\+json))/i.test(tipo) && !/charset=/i.test(tipo)){
    h.set('Content-Type', tipo + '; charset=utf-8');
  }
  return new Response(r.body, { status: 200, headers: h });
}

/* Al Durable Object, con la IP de verdad del visitante para el freno de
   intentos. CF-Connecting-IP la escribe Cloudflare y no se puede falsificar;
   x-caseritos-ip se PISA acá, así que mandarla de afuera no sirve de nada.
   ⚠️ El cuerpo se lee entero ANTES de pasarlo. Pasándolo como chorro, un
   pedido que el Durable Object contesta sin leer (un 401 por falta de
   sesión) cortaba la conexión y se llevaba puesto el pedido siguiente:
   "Can't read from request stream after response has been sent". */
async function alDurable(req, env){
  const conCuerpo = req.method !== 'GET' && req.method !== 'HEAD';
  const r = new Request(req, conCuerpo ? { body: await req.arrayBuffer() } : undefined);
  r.headers.set('x-caseritos-ip', req.headers.get('CF-Connecting-IP') || 'desconocida');
  return tienda(env).fetch(r);
}

async function foto(env, ctx, url, rel){
  const cache = caches.default;
  const clave = new Request(url.origin + rel + url.search);
  const guardada = await cache.match(clave);
  if (guardada) return guardada;
  const f = await tienda(env).foto(rel.slice('/img/'.length));
  if (!f) return noExiste(rel);
  const res = new Response(f.datos, {
    headers: { 'Content-Type': f.tipo, 'Cache-Control': 'public, max-age=604800', 'X-Content-Type-Options': 'nosniff' }
  });
  ctx.waitUntil(cache.put(clave, res.clone()));
  return res;
}

async function atender(req, env, ctx, url, ruta){
  /* ---- inventario ---- */
  if (ruta === '/inventario'){
    return new Response(null, { status: 301, headers: { Location: '/inventario/' + url.search } });
  }
  if (ruta.startsWith('/inventario/')){
    let res;
    if (ruta.startsWith('/inventario/api/')) res = await alDurable(req, env);
    else if (INVENTARIO[ruta] && req.method === 'GET') res = await archivo(env, url, INVENTARIO[ruta], 'no-cache');
    else res = new Response('No existe', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const h = new Headers(res.headers);
    for (const [k, v] of Object.entries(CABECERAS_INVENTARIO)) h.set(k, v);
    return new Response(res.body, { status: res.status, headers: h });
  }

  /* ---- API de la tienda, y la carga de datos desde la PC ---- */
  if (ruta.startsWith('/api/') || ruta === '/__carga' || ruta === '/__respaldo' || ruta === '/__acceso') return alDurable(req, env);

  let rel = ruta === '/' ? '/tienda-publicada.html' : ruta;
  if (ATAJOS[rel]) rel = ATAJOS[rel];

  /* ---- lo que sale de los datos ---- */
  if (rel === '/productos.json'){
    const cuerpo = await tienda(env).textoCatalogo();
    if (cuerpo === null) return noExiste(rel);
    return new Response(cuerpo, { headers: {
      'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff'
    } });
  }
  if (rel === '/sitemap.xml' || rel === '/robots.txt'){
    const texto = await tienda(env).textoDinamico(rel.slice(1));
    if (texto === null) return noExiste(rel);
    return new Response(texto, { headers: {
      'Content-Type': rel.endsWith('.xml') ? 'application/xml; charset=utf-8' : 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    } });
  }
  if (RE_FOTO.test(rel)) return foto(env, ctx, url, rel);

  /* ---- páginas ---- */
  if (PUBLICO.has(rel)){
    const res = await archivo(env, url, rel, cacheDe(rel));
    /* La imagen de compartir cambia de URL cada vez que se la regenera desde
       el panel (sellarOG en serve.js). Acá se estampa al servir la página. */
    if (rel === '/tienda-publicada.html' && res.status === 200){
      const version = await tienda(env).versionOG();
      if (version){
        const html = (await res.text()).replace(/(content="[^"]*\/img\/og\.(?:jpg|png))(\?v=[^"]*)?"/g, '$1?v=' + version + '"');
        const h = new Headers(res.headers);
        h.delete('Content-Length');
        h.delete('ETag');
        return new Response(html, { status: 200, headers: h });
      }
    }
    return res;
  }

  if (PRIVADO.some(re => re.test(rel))){
    if (!(await tienda(env).permiso(req.headers.get('cookie') || ''))){
      return new Response(null, { status: 302, headers: {
        Location: '/entrar.html?volver=' + encodeURIComponent(rel.replace(/^\//, ''))
      } });
    }
    /* El panel no se guarda en el navegador: con "no-cache" el celular lo
       rearmaba con una copia vieja al reabrir la pestaña. */
    return archivo(env, url, rel, rel === '/admin.html' ? 'no-store' : cacheDe(rel));
  }

  return noExiste(rel);
}

export default {
  async fetch(req, env, ctx){
    const url = new URL(req.url);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

    /* siempre con candado (el 13/10/2026 http:// abría igual que https) */
    if (url.protocol === 'http:' && !local){
      return new Response(null, { status: 301, headers: { Location: 'https://' + url.host + url.pathname + url.search } });
    }

    /* Un % mal armado hace reventar a decodeURIComponent. Y ninguna dirección
       legítima lleva "..", barra invertida ni un cero (ver serve.js). */
    let ruta;
    try { ruta = decodeURIComponent(url.pathname); } catch (e) { return invalida(); }
    if (ruta.includes('\\') || ruta.includes('\0') || ruta.split('/').includes('..')) return invalida();

    let res;
    try {
      res = await atender(req, env, ctx, url, ruta);
    } catch (e) {
      console.error('error sin atajar en ' + req.method + ' ' + url.pathname + ':', e);
      res = pagina(500, '<h1>Algo falló</h1><p>Probá de nuevo en un momento.</p>');
    }

    const h = new Headers(res.headers);
    if (!h.has('X-Frame-Options')) h.set('X-Frame-Options', 'SAMEORIGIN');
    if (!h.has('Referrer-Policy')) h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (url.protocol === 'https:' && !local) h.set('Strict-Transport-Security', 'max-age=2592000');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
  }
};
