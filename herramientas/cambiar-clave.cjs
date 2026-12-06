/* ══════════════════════════════════════════════════════════════════════
   Los Caseritos — cambiar una clave que se olvidó

     node herramientas/cambiar-clave.cjs        (o doble clic en CAMBIAR-CLAVES.bat)

   Las claves no se guardan: se guarda un resumen del que no se puede
   volver atrás (src/seguridad.js). Por eso una clave olvidada no se
   "recupera": se pone una nueva. Esta herramienta hace eso, para las dos
   puertas que hay:

     1. El PANEL de la web (loscaseritos.com/panel)
        Un solo usuario. Vive en el archivo .env (PANEL_USUARIO y
        PANEL_CLAVE_HASH). Hay que reiniciar INICIAR.bat para que valga.

     2. El INVENTARIO DE ESTA PC (data/inventario/inventario.db)
        La copia local. Desde el 15/10/2026 la de verdad es la de la nube.

     3. El INVENTARIO EN INTERNET (loscaseritos.com/inventario)
        Usuario, clave o los dos. Sirve sobre todo para el DUEÑO: a los
        demás él les cambia la clave desde Usuarios, pero la suya, si se
        la olvida, no se la puede cambiar nadie desde la web. Va por la
        ruta /__acceso de la nube con la clave de carga
        (cloudflare/.carga-secreto, la misma de BAJAR-RESPALDO.bat), y
        manda el RESUMEN de la clave, no la clave.
        La web no deja cambiar el nombre de usuario de nadie: se cambia acá.

   2 y 3 valen en el momento, sin reiniciar, y cierran las sesiones
   abiertas de ESE usuario.

   ⚠️ Solo funciona sentado en esta computadora: no hay forma de
   llamarla desde internet (serve.js no sirve ningún .cjs, y la opción 3
   necesita .carga-secreto, que no sale de esta PC).

   Para probar: --env, --db y --nube URL (con CARGA_SECRETO en el entorno).

   La clave se escribe acá, en la ventana, y no queda en ningún lado más
   que su resumen. No pasarla por chat ni anotarla en un archivo.
   ══════════════════════════════════════════════════════════════════════ */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const seg = require(path.join(__dirname, '..', 'src', 'seguridad'));

const RAIZ = path.join(__dirname, '..');
/* --env y --db existen para poder probar esto contra copias */
const arg = nombre => { const i = process.argv.indexOf(nombre); return i > 0 ? process.argv[i + 1] : null; };
const ENV = path.resolve(arg('--env') || path.join(RAIZ, '.env'));
const BASE = path.resolve(arg('--db') || path.join(RAIZ, 'data', 'inventario', 'inventario.db'));

/* ─────────────────────────── preguntar por teclado ─────────────────────────── */

/* Cuando no hay teclado de verdad (las pruebas mandan las respuestas por
   una tubería) se leen todas las líneas de entrada de una vez. */
const colaDeRespuestas = process.stdin.isTTY ? null : fs.readFileSync(0, 'utf8').split(/\r?\n/);

function preguntar(texto){
  if (colaDeRespuestas){
    process.stdout.write(texto + '\n');
    return Promise.resolve((colaDeRespuestas.shift() || '').trim());
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(ok => rl.question(texto, r => { rl.close(); ok(r.trim()); }));
}

/* Igual que preguntar(), pero en pantalla salen asteriscos: que no la lea
   quien esté parado atrás. */
function preguntarClave(texto){
  /* si la ventana no deja tapar lo que se escribe, se pregunta a la vista:
     peor es no poder cambiar la clave */
  if (colaDeRespuestas || typeof process.stdin.setRawMode !== 'function') return preguntar(texto);
  return new Promise(ok => {
    process.stdout.write(texto);
    let clave = '';
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    const alTeclear = ch => {
      for (const c of ch){
        if (c === '\r' || c === '\n'){
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.removeListener('data', alTeclear);
          process.stdout.write('\n');
          return ok(clave);
        }
        if (c === '\u0003'){ process.stdout.write('\n'); process.exit(1); }       // Ctrl+C
        if (c === '\u0008' || c === '\u007f'){                                    // borrar
          if (clave.length){ clave = clave.slice(0, -1); process.stdout.write('\b \b'); }
        } else if (c >= ' '){
          clave += c;
          process.stdout.write('*');
        }
      }
    };
    process.stdin.on('data', alTeclear);
  });
}

async function pedirClaveNueva(minimo){
  for (;;){
    const a = await preguntarClave('  Clave nueva (' + minimo + ' caracteres o más): ');
    if (a.length < minimo){ console.log('  ✗ Es muy corta. Probá de nuevo.\n'); if (colaDeRespuestas) return null; continue; }
    const b = await preguntarClave('  Escribila otra vez: ');
    if (a !== b){ console.log('  ✗ No coinciden. Probá de nuevo.\n'); if (colaDeRespuestas) return null; continue; }
    return a;
  }
}

/* ─────────────────────────── 1. el panel de la web ─────────────────────────── */

async function clavePanel(){
  if (!fs.existsSync(ENV)){ console.log('\n  ✗ No existe el archivo .env: el panel no tiene clave configurada.'); return; }
  let lineas = fs.readFileSync(ENV, 'utf8').split('\n');
  const leer = nombre => { const l = lineas.find(x => x.trim().startsWith(nombre + '=')); return l ? l.trim().slice(nombre.length + 1) : ''; };

  console.log('\n  PANEL DE LA WEB  (loscaseritos.com/panel)');
  console.log('  El usuario es:  ' + (leer('PANEL_USUARIO') || 'admin'));
  const usuarioNuevo = await preguntar('  Usuario nuevo (Enter para dejar el mismo): ');
  if (usuarioNuevo && !/^[A-Za-z0-9._-]{3,30}$/.test(usuarioNuevo)){
    console.log('  ✗ El usuario va de 3 a 30 caracteres: letras sin tilde, números, punto o guion.');
    return;
  }
  const clave = await pedirClaveNueva(10);
  if (!clave) return;

  /* Se cambia SOLO lo que hace falta, línea por línea: el resto del archivo
     (el secreto de las sesiones, TRAS_PROXY, lo del inventario) queda igual. */
  const poner = (nombre, valor) => {
    const i = lineas.findIndex(x => x.trim().startsWith(nombre + '='));
    const fin = i >= 0 && lineas[i].endsWith('\r') ? '\r' : '';
    if (i >= 0) lineas[i] = nombre + '=' + valor + fin; else lineas.push(nombre + '=' + valor);
  };
  poner('PANEL_CLAVE_HASH', seg.hashClave(clave));
  if (usuarioNuevo) poner('PANEL_USUARIO', usuarioNuevo);
  /* si había una clave en texto plano, se saca: mandaría la vieja */
  lineas = lineas.filter(x => !x.trim().startsWith('PANEL_CLAVE='));

  /* a un temporal y recién después al nombre de verdad: si algo falla a
     mitad de camino, el .env bueno sigue entero */
  const temporal = ENV + '.tmp';
  fs.writeFileSync(temporal, lineas.join('\n'), 'utf8');
  fs.renameSync(temporal, ENV);

  const guardado = fs.readFileSync(ENV, 'utf8').split('\n').find(x => x.trim().startsWith('PANEL_CLAVE_HASH=')).trim().slice('PANEL_CLAVE_HASH='.length);
  if (!seg.verificarClave(clave, guardado)){ console.log('\n  ✗ Algo salió mal: la clave guardada no coincide. Avisá antes de reiniciar.'); return; }

  console.log('\n  ✔ Clave del panel cambiada.' + (usuarioNuevo ? ' Usuario nuevo: ' + usuarioNuevo : ''));
  console.log('  ⚠️  Para que valga hay que REINICIAR: cerrá la ventana de Los Caseritos');
  console.log('      y abrí INICIAR.bat de nuevo.');
}

/* ─────────────────────────── 2 y 3. el inventario ───────────────────────────
   El mismo recorrido para la base de la PC (2) y para la nube (3): elegir a
   la persona, y cambiarle el usuario, la clave o los dos. Lo que cambia es
   solo de dónde salen los usuarios y adónde va el cambio. La clave se
   convierte en resumen ACÁ: a la nube nunca viaja la clave. */

const NOMBRE_ROL = { dueno: 'Dueño', encargado: 'Encargado de inventario', vendedor: 'Vendedor' };
const RE_USUARIO = /^[a-z0-9._-]{3,30}$/;

async function cambiarUnUsuario(titulo, usuarios, aplicar){
  if (!usuarios.length){ console.log('\n  Todavía no hay usuarios.'); return; }
  console.log('\n  ' + titulo);
  console.log('  Estos son los usuarios. Lo que se escribe para entrar es la primera columna:\n');
  usuarios.forEach((u, i) => {
    const rol = u.rol === 'vendedor' ? 'Vendedor de ' + (u.tienda || '?') : (NOMBRE_ROL[u.rol] || u.rol);
    console.log('    ' + String(i + 1).padStart(2) + '. ' + u.usuario.padEnd(20) + rol.padEnd(26) +
                u.nombre + (u.activo ? '' : '   (dado de baja)'));
  });
  const u = usuarios[Number(await preguntar('\n  ¿A quién? (número, o Enter para nadie): ')) - 1];
  if (!u){ console.log('  No se cambió nada.'); return; }

  console.log('\n  ' + u.nombre + ' entra hoy como "' + u.usuario + '".');
  let usuario = (await preguntar('  Usuario nuevo (Enter para dejar "' + u.usuario + '"): ')).toLowerCase();
  if (usuario === u.usuario) usuario = '';
  if (usuario && !RE_USUARIO.test(usuario)){
    console.log('  ✗ El usuario va de 3 a 30 caracteres: letras sin tilde, números, punto o guion. No se cambió nada.');
    return;
  }
  if (usuario && usuarios.some(x => x.usuario === usuario)){
    console.log('  ✗ "' + usuario + '" ya lo usa otra persona. No se cambió nada.');
    return;
  }

  let clave = '';
  for (;;){
    clave = await preguntarClave('  Clave nueva (8 caracteres o más, Enter para dejar la misma): ');
    if (!clave) break;
    if (clave.length < 8){ console.log('  ✗ Es muy corta.\n'); if (colaDeRespuestas) return; continue; }
    if (clave !== await preguntarClave('  Escribila otra vez: ')){ console.log('  ✗ No coinciden.\n'); if (colaDeRespuestas) return; continue; }
    break;
  }
  if (!usuario && !clave){ console.log('  No se cambió nada.'); return; }

  const que = [usuario && 'el usuario pasa a ser "' + usuario + '"', clave && 'clave nueva'].filter(Boolean).join(' y ');
  const ok = (await preguntar('\n  ' + u.nombre + ': ' + que + '. ¿Confirma? (s/n): ')).toLowerCase();
  if (ok !== 's' && ok !== 'si' && ok !== 'sí'){ console.log('  No se cambió nada.'); return; }

  const r = await aplicar({ id: u.id, usuario: usuario || undefined, clave_hash: clave ? seg.hashClave(clave) : undefined });
  console.log('\n  ✔ Listo. ' + u.nombre + ' entra ahora con el usuario "' + r.usuario + '"' +
              (r.claveCambiada ? ' y la clave nueva.' : ' y la misma clave de antes.'));
  console.log('     Vale desde ya. Si tenía el inventario abierto en algún lado, va a tener que entrar de nuevo.');
}

async function claveInventario(){
  if (!fs.existsSync(BASE)){ console.log('\n  ✗ Todavía no existe la base del inventario (' + BASE + ').'); return; }
  const { DatabaseSync } = require('node:sqlite');
  const op = require(path.join(RAIZ, 'inventario', 'operaciones.js'));
  const db = new DatabaseSync(BASE);
  try {
    /* el inventario puede estar prendido y usando la base: se espera en vez de fallar */
    db.exec('PRAGMA busy_timeout = 5000');
    await cambiarUnUsuario('INVENTARIO DE ESTA PC  (la copia local, NO la de internet)',
                           op.listarUsuarios(db), async d => op.cambiarAcceso(db, d));
  } finally {
    db.close();
  }
}

/* ─────────────────────────── 3. el inventario en la nube ─────────────────────────── */

async function claveNube(){
  const CF = path.join(RAIZ, 'cloudflare');
  let secreto = process.env.CARGA_SECRETO || '';
  if (!secreto){
    try { secreto = fs.readFileSync(path.join(CF, '.carga-secreto'), 'utf8').trim(); }
    catch (e) { console.log('\n  ✗ Falta cloudflare/.carga-secreto: esta opción solo anda en la PC que publica la tienda.'); return; }
  }
  /* Sin preguntar la dirección: la pregunta venía justo antes del usuario y
     se contestaba con el usuario (pasó el 05/12/2026). --nube es para las pruebas. */
  const url = (arg('--nube') || 'https://loscaseritos.com').replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+$/.test(url)){ console.log('  ✗ Esa dirección no sirve.'); return; }
  console.log('\n  Conectando con ' + url + ' ...');

  const pedir = async (metodo, cuerpo) => {
    let r;
    try {
      r = await fetch(url + '/__acceso', {
        method: metodo,
        headers: Object.assign({ Authorization: 'Bearer ' + secreto }, cuerpo ? { 'Content-Type': 'application/json' } : {}),
        body: cuerpo ? JSON.stringify(cuerpo) : undefined
      });
    } catch (e) { throw new Error('No se pudo llegar a ' + url + '. ¿Hay internet?'); }
    if (r.status === 404) throw new Error('La nube no reconoce esta PC. ¿Ya se corrió PUBLICAR.bat con esta versión?');
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || ('la nube contestó ' + r.status));
    return d;
  };

  const { usuarios } = await pedir('GET');
  await cambiarUnUsuario('INVENTARIO EN INTERNET  (' + url + '/inventario)', usuarios, d => pedir('POST', d));
}

/* ─────────────────────────── menú ─────────────────────────── */

(async () => {
  console.log('');
  console.log('  ════════════════════════════════════════════════');
  console.log('    LOS CASERITOS — cambiar una clave');
  console.log('  ════════════════════════════════════════════════');
  console.log('');
  console.log('    1. El panel de la web              (productos, fotos, precios)');
  console.log('    2. El inventario de ESTA PC        (la copia local)');
  console.log('    3. El inventario en INTERNET       (loscaseritos.com/inventario)');
  console.log('');
  console.log('    El de verdad es el 3. Ahí se arregla también la clave o el usuario');
  console.log('    del DUEÑO, que desde la web nadie más puede cambiar.');
  console.log('');
  const cual = await preguntar('  ¿Cuál? (1, 2 o 3, Enter para salir): ');
  if (cual === '1') await clavePanel();
  else if (cual === '2') await claveInventario();
  else if (cual === '3') await claveNube();
  else console.log('  No se cambió nada.');
  console.log('');
})().catch(e => { console.error('\n  ✗ Falló: ' + e.message + '\n'); process.exitCode = 1; });
