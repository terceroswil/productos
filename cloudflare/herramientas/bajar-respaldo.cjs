/* ══════════════════════════════════════════════════════════════════════
   Baja una copia COMPLETA de la tienda de Cloudflare a esta PC.

       node herramientas/bajar-respaldo.cjs https://loscaseritos.com

   Deja una carpeta  data/respaldos-nube/AAAA-MM-DD_HH-MM/  con:
     productos.json        el catálogo, tal cual lo usa la tienda de la PC
     img/                  las fotos
     eventos.jsonl         las estadísticas
     inventario.db         el inventario entero, como lo abre la PC
     respaldo.json         todo junto, crudo

   Sirve para dos cosas:
   1. Tener una copia fuera de Cloudflare (conviene una vez por semana).
   2. VOLVER A LA PC si la nube no convence: se cierra la tienda de la PC,
      se copian productos.json, img/ e inventario.db a su lugar (ver
      LEEME.md) y se la vuelve a prender.
   No pisa nada de la tienda de la PC: solo escribe en esa carpeta nueva.
   ══════════════════════════════════════════════════════════════════════ */

const fs = require('fs');
const path = require('path');

const AQUI = path.join(__dirname, '..');
const TIENDA = path.join(AQUI, '..');

const origen = (process.argv[2] || '').replace(/\/+$/, '');
if (!/^https?:\/\/[^/]+$/.test(origen)){
  console.error('  Uso: node herramientas/bajar-respaldo.cjs https://loscaseritos.com');
  process.exit(1);
}
let secreto = process.env.CARGA_SECRETO || '';
if (!secreto){
  try { secreto = fs.readFileSync(path.join(AQUI, '.carga-secreto'), 'utf8').trim(); }
  catch (e) { console.error('  ✗ Falta cloudflare/.carga-secreto'); process.exit(1); }
}

(async () => {
  const r = await fetch(origen + '/__respaldo', { headers: { Authorization: 'Bearer ' + secreto } });
  if (!r.ok){
    console.error('  ✗ ' + r.status + (r.status === 404 ? ': la nube no reconoce la clave de carga' : ''));
    process.exit(1);
  }
  const d = await r.json();

  const sello = new Date(d.fecha - 4 * 3600 * 1000).toISOString().slice(0, 16).replace('T', '_').replace(':', '-');
  /* RESPALDO_DIR lo usa la prueba, para no dejar datos de mentira en data/ */
  const dir = path.join(process.env.RESPALDO_DIR || path.join(TIENDA, 'data', 'respaldos-nube'), sello);
  fs.mkdirSync(path.join(dir, 'img'), { recursive: true });

  fs.writeFileSync(path.join(dir, 'respaldo.json'), JSON.stringify(d), 'utf8');
  if (d.catalogo) fs.writeFileSync(path.join(dir, 'productos.json'), JSON.stringify(d.catalogo, null, 2), 'utf8');
  for (const f of d.fotos || []){
    if (!/^[a-z0-9][a-z0-9_.-]{0,80}\.(jpg|jpeg|png|webp|avif|svg)$/i.test(f.nombre)) continue;
    fs.writeFileSync(path.join(dir, 'img', f.nombre), Buffer.from(f.base64, 'base64'));
  }
  fs.writeFileSync(path.join(dir, 'eventos.jsonl'), (d.eventos || []).map(e => JSON.stringify(e)).join('\n') + '\n', 'utf8');
  if (d.sesionesCortadas) fs.writeFileSync(path.join(dir, 'sesiones-cortadas'), String(d.sesionesCortadas), 'utf8');

  /* El inventario se arma con el mismo esquema que usa la PC */
  const { DatabaseSync } = require('node:sqlite');
  const { ESQUEMA, migrar } = require(path.join(TIENDA, 'inventario', 'db.js'));
  const db = new DatabaseSync(path.join(dir, 'inventario.db'));
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(ESQUEMA);
  migrar(db);
  db.exec('BEGIN');
  for (const t of ['tiendas', 'usuarios', 'productos', 'ventas', 'venta_items', 'movimientos', 'cierres', 'gastos']){
    for (const fila of (d.inventario && d.inventario[t]) || []){
      const cols = Object.keys(fila);
      db.prepare('INSERT INTO ' + t + '(' + cols.join(', ') + ') VALUES (' + cols.map(() => '?').join(', ') + ')')
        .run(...cols.map(c => fila[c]));
    }
  }
  db.exec('COMMIT');
  db.close();

  const inv = d.inventario || {};
  console.log('  ✔ copia guardada en ' + dir);
  console.log('    productos web: ' + ((d.catalogo && d.catalogo.productos) || []).length + ' · fotos: ' + (d.fotos || []).length +
              ' · ventas: ' + (inv.ventas || []).length + ' · movimientos: ' + (inv.movimientos || []).length);
})().catch(e => { console.error('  ✗ ' + e.message); process.exit(1); });
