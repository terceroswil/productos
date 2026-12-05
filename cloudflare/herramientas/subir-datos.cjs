/* ══════════════════════════════════════════════════════════════════════
   Sube los datos de la PC a la tienda de Cloudflare.

       node herramientas/subir-datos.cjs https://loscaseritos.TU-CUENTA.workers.dev
       node herramientas/subir-datos.cjs https://... --pisar

   Lleva TODO lo de la PC:
     productos.json, las fotos de img/, las estadísticas (data/eventos.jsonl),
     el "Salir" del panel, y el inventario completo (tiendas, usuarios con sus
     claves, productos, ventas, movimientos, cierres y gastos).

   ⚠️ Es una FOTO del momento. Lo que se venda o se cargue en la PC después
   no llega solo: el día que el dominio pase a la nube, se corre de nuevo
   con --pisar justo antes (paso 6 de LEEME.md).

   Sin --pisar se niega si la nube ya tiene datos, para no borrar ventas
   hechas allá por error. Con --pisar, lo de la nube se reemplaza entero.
   Se lee la base del inventario en modo solo lectura: se puede correr con
   la tienda de la PC prendida.
   ══════════════════════════════════════════════════════════════════════ */

const fs = require('fs');
const path = require('path');

const AQUI = path.join(__dirname, '..');
const TIENDA = path.join(AQUI, '..');

const destino = (process.argv[2] || '').replace(/\/+$/, '');
const pisar = process.argv.includes('--pisar');
if (!/^https?:\/\/[^/]+$/.test(destino)){
  console.error('  Uso: node herramientas/subir-datos.cjs https://loscaseritos.TU-CUENTA.workers.dev [--pisar]');
  process.exit(1);
}

let secreto = process.env.CARGA_SECRETO || '';
if (!secreto){
  try { secreto = fs.readFileSync(path.join(AQUI, '.carga-secreto'), 'utf8').trim(); }
  catch (e) { console.error('  ✗ Falta cloudflare/.carga-secreto: correr antes  node herramientas/secretos.cjs nube'); process.exit(1); }
}

/* ── el catálogo ── */
const catalogo = JSON.parse(fs.readFileSync(path.join(TIENDA, 'productos.json'), 'utf8'));

/* ── las fotos: solo las de img/ con nombre simple ── */
const fotos = [];
const dirFotos = path.join(TIENDA, 'img');
for (const f of fs.existsSync(dirFotos) ? fs.readdirSync(dirFotos) : []){
  if (!/^[a-z0-9][a-z0-9_.-]{0,80}\.(jpg|jpeg|png|webp|avif|svg)$/i.test(f)) continue;
  const p = path.join(dirFotos, f);
  if (!fs.statSync(p).isFile()) continue;
  fotos.push({ nombre: f, base64: fs.readFileSync(p).toString('base64') });
}

/* ── estadísticas ── */
let eventos = [];
try {
  eventos = fs.readFileSync(path.join(TIENDA, 'data', 'eventos.jsonl'), 'utf8').trim().split('\n')
    .map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean);
} catch (e) { /* no hay */ }

let sesionesCortadas = 0;
try { sesionesCortadas = Number(fs.readFileSync(path.join(TIENDA, 'data', 'sesiones-cortadas'), 'utf8')) || 0; } catch (e) {}

/* ── el inventario ── */
const inventario = {};
const archivoInv = path.join(TIENDA, 'data', 'inventario', 'inventario.db');
if (fs.existsSync(archivoInv)){
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(archivoInv, { readOnly: true });
  for (const t of ['tiendas', 'usuarios', 'productos', 'ventas', 'venta_items', 'movimientos', 'cierres', 'gastos']){
    try { inventario[t] = db.prepare('SELECT * FROM ' + t + ' ORDER BY rowid').all().map(f => Object.assign({}, f)); }
    catch (e) { inventario[t] = []; }
  }
  db.close();
}

const cuerpo = JSON.stringify({ pisar, catalogo, fotos, eventos, sesionesCortadas, inventario });
console.log('');
console.log('  Subiendo a ' + destino);
console.log('    productos web: ' + (catalogo.productos || []).length + ' · fotos: ' + fotos.length +
            ' · estadísticas: ' + eventos.length);
console.log('    inventario: ' + Object.entries(inventario).map(([t, f]) => t + ' ' + f.length).join(', '));
console.log('    (' + Math.round(cuerpo.length / 1024) + ' KB)');

fetch(destino + '/__carga', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secreto },
  body: cuerpo
}).then(async r => {
  const texto = await r.text();
  let d; try { d = JSON.parse(texto); } catch (e) { d = null; }
  if (r.ok && d && d.ok){
    console.log('  ✔ listo. En la nube quedó: ' + JSON.stringify(d.cargado));
    return;
  }
  if (r.status === 404) console.error('  ✗ La nube no reconoce la clave de carga. Correr  node herramientas/secretos.cjs nube  y publicar de nuevo.');
  else console.error('  ✗ ' + r.status + ': ' + (d && d.error ? d.error : texto.slice(0, 300)));
  process.exitCode = 1;
}).catch(e => {
  console.error('  ✗ No se pudo conectar con ' + destino + ': ' + e.message);
  process.exitCode = 1;
});
