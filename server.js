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

// Admin: página visual protegida por ?key=
app.get("/admin", (req, res) => {
  if (!process.env.ADMIN_KEY || req.query.key !== process.env.ADMIN_KEY) {
    return res.status(401).send("<h2 style='font-family:sans-serif;padding:40px'>Acceso no autorizado.</h2>");
  }

  const rows = allStmt.all();
  const totalFamilias = rows.length;
  const totalAsistentes = rows.reduce((sum, r) => sum + r.asistentes, 0);

  const filas = rows.map((r) => `
    <tr>
      <td>${r.id}</td>
      <td>${r.padre}</td>
      <td>${r.correo}</td>
      <td>${r.alumno}</td>
      <td style="text-align:center">${r.asistentes}</td>
      <td style="color:#888;font-size:13px">${r.created_at}</td>
    </tr>`).join("");

  res.send(`<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Admin — Innova Art</title>
  <style>
    body { margin: 0; padding: 32px 24px; background: #0a1228; color: #eef2fb;
           font-family: 'Helvetica Neue', Arial, sans-serif; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    h1 span.blue { color: #3a86d6; } h1 span.green { color: #a3c930; }
    .sub { color: rgba(238,242,251,0.6); font-size: 14px; margin-bottom: 28px; }
    .stats { display: flex; gap: 16px; margin-bottom: 28px; flex-wrap: wrap; }
    .stat { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.10);
            border-radius: 14px; padding: 16px 24px; }
    .stat-num { font-size: 32px; font-weight: 900; }
    .stat-label { font-size: 12px; color: rgba(238,242,251,0.55); text-transform: uppercase;
                  letter-spacing: .1em; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th { text-align: left; padding: 10px 12px; font-size: 11px; text-transform: uppercase;
         letter-spacing: .1em; color: rgba(238,242,251,0.5);
         border-bottom: 1px solid rgba(255,255,255,0.10); }
    td { padding: 12px 12px; border-bottom: 1px solid rgba(255,255,255,0.06); }
    tr:hover td { background: rgba(255,255,255,0.04); }
    .empty { text-align: center; padding: 48px; color: rgba(238,242,251,0.4); }
  </style>
</head>
<body>
  <h1><span class="blue">Innova</span> <span class="green">Art</span> — Registros</h1>
  <p class="sub">Un Escenario para Brillar · Lunes 6 de julio 2026 · Campus Ojo de Agua</p>

  <div class="stats">
    <div class="stat">
      <div class="stat-num">${totalFamilias}</div>
      <div class="stat-label">Familias registradas</div>
    </div>
    <div class="stat">
      <div class="stat-num">${totalAsistentes}</div>
      <div class="stat-label">Total asistentes</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>#</th><th>Padre / Madre</th><th>Correo</th><th>Alumno(a)</th>
        <th style="text-align:center">Asistentes</th><th>Fecha de registro</th>
      </tr>
    </thead>
    <tbody>
      ${filas || `<tr><td colspan="6" class="empty">Aún no hay registros.</td></tr>`}
    </tbody>
  </table>
</body>
</html>`);
});

app.listen(PORT, () => console.log(`Innova Art API en puerto ${PORT}`));
