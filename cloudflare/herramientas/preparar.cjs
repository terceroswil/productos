/* ══════════════════════════════════════════════════════════════════════
   Arma cloudflare/publico/ con las páginas que se suben.

       node herramientas/preparar.cjs      (lo corren solos los .bat)

   Copia de la carpeta de la tienda SOLO lo que hace falta, igual que la
   lista blanca de serve.js. Nunca .env, data/, src/, el inventario.db ni
   nada que no esté nombrado acá. Las fotos tampoco: viven en la base de
   Cloudflare y se suben con subir-datos.cjs.

   Se vuelve a correr antes de cada publicación: así un cambio en
   admin.html o en la tienda se sube con solo publicar.
   ══════════════════════════════════════════════════════════════════════ */

const fs = require('fs');
const path = require('path');

const TIENDA = path.join(__dirname, '..', '..');
const DESTINO = path.join(__dirname, '..', 'publico');

const SUELTOS = [
  'tienda-publicada.html', 'index.html', 'entrar.html', 'admin.html',
  'sw.js', 'manifest.webmanifest', 'logo.svg', 'icono.svg', 'icono-mascara.svg', 'favicon.ico',
  'herramientas/og.html'
];
/* carpetas enteras, pero solo con estas extensiones */
const CARPETAS = {
  'guias': /\.(html|css|png|jpg|jpeg|webp|svg|pdf)$/i,
  'logos': /\.(svg|html|png)$/i
};
const INVENTARIO = ['index.html', 'app.js', 'estilos.css'];

function copiar(origen, destino){
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.copyFileSync(origen, destino);
}

function copiarCarpeta(origen, destino, filtro){
  let n = 0;
  for (const e of fs.readdirSync(origen, { withFileTypes: true })){
    if (e.name.startsWith('.')) continue;
    const o = path.join(origen, e.name), d = path.join(destino, e.name);
    if (e.isDirectory()) n += copiarCarpeta(o, d, filtro);
    else if (filtro.test(e.name)){ copiar(o, d); n++; }
  }
  return n;
}

fs.rmSync(DESTINO, { recursive: true, force: true });
fs.mkdirSync(DESTINO, { recursive: true });

let n = 0;
for (const f of SUELTOS){
  const o = path.join(TIENDA, f);
  if (fs.existsSync(o)){ copiar(o, path.join(DESTINO, f)); n++; }
}
for (const [carpeta, filtro] of Object.entries(CARPETAS)){
  const o = path.join(TIENDA, carpeta);
  if (fs.existsSync(o)) n += copiarCarpeta(o, path.join(DESTINO, carpeta), filtro);
}
for (const f of INVENTARIO){
  copiar(path.join(TIENDA, 'inventario', 'publico', f), path.join(DESTINO, 'inventario', f));
  n++;
}

/* La "versión" del panel: si cambia, los paneles abiertos en los celulares
   se recargan solos (ver versionPanel en serve.js). */
const version = String(Math.floor(fs.statSync(path.join(TIENDA, 'admin.html')).mtimeMs));
fs.writeFileSync(path.join(__dirname, '..', 'src', 'version-panel.js'),
  '/* Lo escribe herramientas/preparar.cjs: la fecha de admin.html */\nexport default ' + JSON.stringify(version) + ';\n', 'utf8');

console.log('  ✔ ' + n + ' archivos listos en cloudflare/publico/');
