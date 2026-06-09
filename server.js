import express from "express";
import { DatabaseSync } from "node:sqlite";
import cors from "cors";

const app = express();
const PORT = process.env.PORT || 3000;

const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim())
  : true;

app.use(cors({ origin: allowedOrigins }));
app.use(express.json());

// ── Database ──────────────────────────────────────────────────────────────────
const DB_PATH = process.env.DB_PATH || "./innova-art.db";
const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS registros (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    padre       TEXT    NOT NULL,
    correo      TEXT    NOT NULL UNIQUE,
    alumno      TEXT    NOT NULL,
    asistentes  INTEGER NOT NULL DEFAULT 2,
    created_at  TEXT    DEFAULT (datetime('now')),
    updated_at  TEXT    DEFAULT (datetime('now'))
  )
`);

const upsertStmt = db.prepare(`
  INSERT INTO registros (padre, correo, alumno, asistentes)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(correo) DO UPDATE SET
    padre      = excluded.padre,
    alumno     = excluded.alumno,
    asistentes = excluded.asistentes,
    updated_at = datetime('now')
`);

const allStmt = db.prepare(
  "SELECT * FROM registros ORDER BY created_at DESC"
);

// ── Routes ────────────────────────────────────────────────────────────────────

app.post("/api/registro", (req, res) => {
  const { padre, correo, alumno, asistentes } = req.body ?? {};

  if (!padre?.trim() || !correo?.trim() || !alumno?.trim()) {
    return res.status(400).json({ error: "Campos requeridos incompletos." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) {
    return res.status(400).json({ error: "Correo inválido." });
  }

  const data = {
    padre: padre.trim(),
    correo: correo.trim().toLowerCase(),
    alumno: alumno.trim(),
    asistentes: Math.min(10, Math.max(1, parseInt(asistentes) || 2)),
  };

  try {
    upsertStmt.run(data.padre, data.correo, data.alumno, data.asistentes);
  } catch (err) {
    console.error("DB error:", err.message);
    return res.status(500).json({ error: "Error al guardar el registro." });
  }

  res.json({ ok: true });
});

// Admin: ver todos los registros — protegido por header secreto
app.get("/api/registros", (req, res) => {
  if (!process.env.ADMIN_KEY || req.headers["x-admin-key"] !== process.env.ADMIN_KEY) {
    return res.status(401).json({ error: "No autorizado." });
  }
  const rows = allStmt.all();
  const total = rows.reduce((sum, r) => sum + r.asistentes, 0);
  res.json({ total_familias: rows.length, total_asistentes: total, registros: rows });
});

app.listen(PORT, () => console.log(`Innova Art API en puerto ${PORT}`));
