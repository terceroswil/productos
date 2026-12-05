/* ══════════════════════════════════════════════════════════════════════
   Una base con la misma forma que node:sqlite, encima de la de Cloudflare.

   inventario/operaciones.js está escrito contra node:sqlite:
       db.prepare(sql).get(...) / .all(...) / .run(...)  y  db.exec(sql)
   Con esta capa corre en Cloudflare SIN tocarlo: las reglas del negocio
   (precios, stock, anulaciones, cierres) son el mismo archivo en la PC y
   en la nube.

   Diferencias que tapa esta capa:
   - .run() devuelve { changes, lastInsertRowid } como node:sqlite.
   - Allá no se puede escribir BEGIN/COMMIT. La transacción la da
     ctx.storage.transactionSync(), que deshace TODO si la función revienta.
     enTransaccion() de inventario/db.js la usa cuando existe db.transaccion.
   - Las fotos (BLOB) llegan como ArrayBuffer; acá se aceptan Uint8Array/Buffer.
   ══════════════════════════════════════════════════════════════════════ */

function limpiar(valores){
  return valores.map(v => {
    if (v instanceof Uint8Array) return v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength);
    if (typeof v === 'bigint') return Number(v);
    return v;
  });
}

export function abrirBase(ctx){
  const sql = ctx.storage.sql;
  let profundidad = 0;

  return {
    prepare(consulta){
      return {
        get: (...a) => sql.exec(consulta, ...limpiar(a)).toArray()[0],
        all: (...a) => sql.exec(consulta, ...limpiar(a)).toArray(),
        run: (...a) => {
          sql.exec(consulta, ...limpiar(a));
          const r = sql.exec('SELECT changes() AS c, last_insert_rowid() AS r').one();
          return { changes: r.c, lastInsertRowid: r.r };
        }
      };
    },

    exec(consulta){ sql.exec(consulta); },

    /* Una transacción adentro de otra no abre otra: queda dentro de la de
       afuera, que es la que decide si se guarda todo o nada. */
    transaccion(fn){
      if (profundidad) return fn();
      profundidad++;
      try { return ctx.storage.transactionSync(fn); }
      finally { profundidad--; }
    }
  };
}
