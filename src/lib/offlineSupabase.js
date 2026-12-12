import { db } from "./localDb.js";
import { enqueue, generateLocalId } from "./writeQueue.js";

// Shim de escritura: misma forma encadenable que ya usa todo el repo hoy
// (`.from(t).insert(x)`, `.update(x).eq(col,val)`, `.delete().eq(col,val)`,
// `.upsert(x,{onConflict})`, con `.in()` para el caso de borrado en cascada
// de cuentas) — cubre exactamente el subconjunto de llamadas que existen en
// el proyecto (confirmado por grep, nada más exótico).
//
// SIEMPRE optimista (2026-12-13, ver "Escrituras siempre optimistas" en
// PENDIENTES.md): escribe en Dexie + encola en write_queue y devuelve el
// control de inmediato, haya o no señal — la subida real a Supabase corre
// 100% en segundo plano, vía la cola que drena syncEngine.js (con su
// propio timeout, ver writeQueue.js). Antes, con señal, esto esperaba la
// ida y vuelta real (hasta 1.8s) antes de devolver el control a la
// pantalla — "local-first" solo se SENTÍA así estando offline. Solo
// tablas mm_* y sl_mm_links pasan por acá — Split Ledger en sí sigue
// yendo directo a `supabase` (es online-only, varios miembros escriben el
// mismo grupo).
class OfflineQueryBuilder {
  constructor(table) {
    this.table = table;
    this._op = null;
    this._payload = null;
    this._opts = null;
    this._filters = [];
    this._select = false;
    this._single = false;
  }

  insert(payload) { this._op = "insert"; this._payload = payload; return this; }
  update(payload) { this._op = "update"; this._payload = payload; return this; }
  delete() { this._op = "delete"; return this; }
  upsert(payload, opts = {}) { this._op = "upsert"; this._payload = payload; this._opts = opts; return this; }
  eq(col, val) { this._filters.push({ col, mode: "eq", val }); return this; }
  in(col, vals) { this._filters.push({ col, mode: "in", vals }); return this; }
  select() { this._select = true; return this; }
  single() { this._single = true; return this; }

  // Thenable: awaitable igual que el query builder real de supabase-js, sin
  // tener que agregar un .exec()/.run() a cada call site existente.
  then(resolve, reject) { return this._execute().then(resolve, reject); }

  _resolveTargetIds() {
    const idFilter = this._filters.find((f) => f.col === "id");
    if (!idFilter) return [];
    return idFilter.mode === "in" ? idFilter.vals : [idFilter.val];
  }

  async _execute() {
    if (this._op === "insert") {
      const row = { id: generateLocalId(), ...this._payload };
      await db.table(this.table).put(row);
      await enqueue(this.table, "insert", row.id, row);
      return { data: this._single ? row : [row], error: null };
    }
    if (this._op === "update") {
      const ids = this._resolveTargetIds();
      for (const id of ids) {
        await db.table(this.table).update(id, this._payload).catch(() => {});
        await enqueue(this.table, "update", id, this._payload);
      }
      return { data: null, error: null };
    }
    if (this._op === "delete") {
      const ids = this._resolveTargetIds();
      for (const id of ids) {
        await db.table(this.table).delete(id);
        await enqueue(this.table, "hard_delete", id, null);
      }
      return { data: null, error: null };
    }
    if (this._op === "upsert") {
      const onConflict = this._opts?.onConflict || "id";
      const keyValues = this._opts?.localKeyValues
        || Object.fromEntries(onConflict.split(",").map((c) => [c, this._payload[c]]));
      const targetId = `upsert::${onConflict}::${Object.values(keyValues).join("||")}`;
      const row = { ...this._payload, ...keyValues };
      await db.table(this.table).put(row);
      await enqueue(this.table, "upsert", targetId, this._payload, { onConflict });
      return { data: this._single ? row : [row], error: null };
    }
    return { data: null, error: null };
  }
}

export const offlineSupabase = {
  from(table) { return new OfflineQueryBuilder(table); },
};
