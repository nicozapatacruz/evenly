import React, { useState, useEffect, useRef } from "react";
import { AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import { styles } from "../lib/styles.js";
import { retryQueueItem, discardQueueItem } from "../lib/writeQueue.js";

// Con escrituras siempre optimistas (ver PENDIENTES.md), un rechazo real y
// permanente del servidor (ej. un índice único, no un simple corte de red)
// ya no se nota al toque porque la pantalla nunca esperó la respuesta --
// sin este cartel, ese cambio quedaría perdido en silencio para siempre.
const OP_LABELS = { insert: "Crear", update: "Editar", hard_delete: "Borrar", upsert: "Guardar" };

export default function FailedWritesBanner({ items }) {
  const [open, setOpen] = useState(false);
  // Se abre solo la primera vez que aparece un fallo nuevo (de 0 a 1+, o
  // crece el conteo) -- un fallo permanente ya no tiene ningún otro aviso
  // instantáneo (ver punto 1 de la revisión, 2026-12-13), así que dejarlo
  // colapsado por default lo enterraría igual.
  const prevCountRef = useRef(0);
  useEffect(() => {
    if (items.length > prevCountRef.current) setOpen(true);
    prevCountRef.current = items.length;
  }, [items.length]);

  if (!items.length) return null;
  return (
    <div style={{ ...styles.toast, background: "#B0473A", padding: 0, overflow: "hidden", textAlign: "left" }}>
      <button
        onClick={() => setOpen((o) => !o)}
        style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: "transparent", border: "none", color: "#fff", width: "100%", cursor: "pointer", fontSize: 13, fontFamily: "system-ui, sans-serif", fontWeight: 600 }}
      >
        <AlertTriangle size={14} style={{ flexShrink: 0 }} />
        <span style={{ flex: 1, textAlign: "left" }}>
          {items.length} cambio{items.length === 1 ? "" : "s"} no se pudo{items.length === 1 ? "" : "n"} guardar
        </span>
        {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {open && (
        <div style={{ padding: "0 14px 10px" }}>
          {items.map((item) => (
            <div key={item.rawIds.join(",")} style={{ borderTop: "1px solid rgba(255,255,255,0.25)", padding: "8px 0" }}>
              <div style={{ fontSize: 13, fontWeight: 600 }}>
                {OP_LABELS[item.op] || item.op} — {item.table}
              </div>
              {item.error && (
                <div style={{ fontSize: 11.5, opacity: 0.85, marginTop: 2 }}>{item.error}</div>
              )}
              <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                <button
                  onClick={() => retryQueueItem(item.rawIds)}
                  style={{ flex: 1, padding: "6px 0", background: "rgba(255,255,255,0.18)", border: "none", borderRadius: 8, color: "#fff", fontSize: 12.5, fontWeight: 600, fontFamily: "system-ui, sans-serif" }}
                >
                  Reintentar
                </button>
                <button
                  onClick={() => discardQueueItem(item.rawIds, { table: item.table, op: item.op, targetId: item.targetId, payload: item.payload })}
                  style={{ flex: 1, padding: "6px 0", background: "rgba(255,255,255,0.18)", border: "none", borderRadius: 8, color: "#fff", fontSize: 12.5, fontWeight: 600, fontFamily: "system-ui, sans-serif" }}
                >
                  Descartar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
