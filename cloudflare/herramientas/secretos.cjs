/* ══════════════════════════════════════════════════════════════════════
   Pasa las claves de la PC a Cloudflare, sin mostrarlas en pantalla.

       node herramientas/secretos.cjs nube    → las sube a Cloudflare
       node herramientas/secretos.cjs local   → .dev.vars, para probar en esta PC

   Usa las MISMAS que la tienda de la PC:
     PANEL_USUARIO, PANEL_CLAVE_HASH, SESION_SECRETO   ← del .env de la tienda
     INV_TIENDA_WEB                                    ← del .env de la tienda
     INV_SECRETO        ← data/inventario/secreto-sesiones (o INV_SECRETO del .env)
   Así el panel y el inventario se abren con las claves de siempre, y quien
   ya había entrado sigue adentro cuando el dominio pase a la nube.

   Y una nueva, CARGA_SECRETO, que solo sirve para subir-datos.cjs y
   bajar-respaldo.cjs. Se guarda en cloudflare/.carga-secreto (fuera del
   repositorio). Perderla no rompe nada: se corre esto de nuevo y se crea otra.
   ══════════════════════════════════════════════════════════════════════ */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const AQUI = path.join(__dirname, '..');
const TIENDA = path.join(AQUI, '..');
const modo = process.argv[2];
if (modo !== 'nube' && modo !== 'local'){
  console.error('  Uso: node herramientas/secretos.cjs nube   |   node herramientas/secretos.cjs local');
  process.exit(1);
}

/* el mismo lector de .env que src/config.js */
function leerEnv(archivo){
  const salida = {};
  if (!fs.existsSync(archivo)) return salida;
  for (const linea of fs.readFileSync(archivo, 'utf8').split('\n')){
    const l = linea.trim();
    if (!l || l.startsWith('#')) continue;
    const i = l.indexOf('=');
    if (i < 1) continue;
    let valor = l.slice(i + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) valor = valor.slice(1, -1);
    salida[l.slice(0, i).trim()] = valor;
  }
  return salida;
}

const env = leerEnv(path.join(TIENDA, '.env'));
if (!env.PANEL_CLAVE_HASH){
  console.error('  ✗ El .env de la tienda no tiene PANEL_CLAVE_HASH. Sin eso el panel no se podría abrir en la nube.');
  process.exit(1);
}

let invSecreto = env.INV_SECRETO;
if (!invSecreto || invSecreto.length < 32){
  try { invSecreto = fs.readFileSync(path.join(TIENDA, 'data', 'inventario', 'secreto-sesiones'), 'utf8').trim(); }
  catch (e) { invSecreto = ''; }
}

const archivoCarga = path.join(AQUI, '.carga-secreto');
let carga = fs.existsSync(archivoCarga) ? fs.readFileSync(archivoCarga, 'utf8').trim() : '';
if (carga.length < 32){
  carga = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(archivoCarga, carga, { encoding: 'utf8', mode: 0o600 });
  console.log('  · clave de carga nueva guardada en cloudflare/.carga-secreto');
}

const secretos = {
  PANEL_USUARIO: env.PANEL_USUARIO || 'admin',
  PANEL_CLAVE_HASH: env.PANEL_CLAVE_HASH,
  CARGA_SECRETO: carga
};
if (env.SESION_SECRETO) secretos.SESION_SECRETO = env.SESION_SECRETO;
if (invSecreto && invSecreto.length >= 32) secretos.INV_SECRETO = invSecreto;
if (env.INV_TIENDA_WEB) secretos.INV_TIENDA_WEB = env.INV_TIENDA_WEB;
if (env.INV_FRENO_INTENTOS) secretos.INV_FRENO_INTENTOS = env.INV_FRENO_INTENTOS;

if (modo === 'local'){
  fs.writeFileSync(path.join(AQUI, '.dev.vars'),
    Object.entries(secretos).map(([k, v]) => k + '=' + JSON.stringify(v)).join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
  console.log('  ✔ .dev.vars listo (' + Object.keys(secretos).join(', ') + ')');
  process.exit(0);
}

/* nube: a un archivo temporal, a Cloudflare, y el temporal se borra pase lo que pase */
const temporal = path.join(AQUI, '.secretos-nube.json');
fs.writeFileSync(temporal, JSON.stringify(secretos), { encoding: 'utf8', mode: 0o600 });
try {
  const wrangler = path.join(AQUI, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  execFileSync(process.execPath, [wrangler, 'secret', 'bulk', temporal], { cwd: AQUI, stdio: 'inherit' });
  console.log('  ✔ claves subidas a Cloudflare: ' + Object.keys(secretos).join(', '));
} finally {
  fs.rmSync(temporal, { force: true });
}
