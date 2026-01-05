import express from "express";
import mysql from "mysql2/promise";

const app = express();
app.use(express.json()); // allows reading JSON body

// Read config from environment variables (NOT hardcoded)
const {
  API_PORT = "3000",
  DB_HOST,
  DB_PORT = "3306",
  DB_USER,
  DB_PASSWORD,
  DB_NAME
} = process.env;

// Simple retry: MySQL takes a few seconds to start
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

let pool;

async function initDb() {
  for (let attempt = 1; attempt <= 30; attempt++) {
    try {
      pool = mysql.createPool({
        host: DB_HOST,
        port: Number(DB_PORT),
        user: DB_USER,
        password: DB_PASSWORD,
        database: DB_NAME
      });

      await pool.query("SELECT 1");

      // Create table if it doesn't exist
      await pool.query(`
        CREATE TABLE IF NOT EXISTS todos (
          id INT AUTO_INCREMENT PRIMARY KEY,
          text VARCHAR(255) NOT NULL,
          done BOOLEAN NOT NULL DEFAULT FALSE
        )
      `);

      console.log("✅ Connected to DB and ensured table exists.");
      return;
    } catch (e) {
      console.log(`DB not ready yet (attempt ${attempt}/30) ...`);
      await sleep(1000);
    }
  }
  throw new Error("❌ DB never became ready.");
}

// Health endpoint
app.get("/health", (_req, res) => res.json({ ok: true }));

// Get all todos
app.get("/todos", async (_req, res) => {
  const [rows] = await pool.query("SELECT id, text, done FROM todos ORDER BY id DESC");
  res.json(rows);
});

// Create a todo
app.post("/todos", async (req, res) => {
  const { text } = req.body || {};
  if (!text || typeof text !== "string") {
    return res.status(400).json({ error: "text is required" });
  }
  const [result] = await pool.query("INSERT INTO todos (text, done) VALUES (?, false)", [text]);
  const [rows] = await pool.query("SELECT id, text, done FROM todos WHERE id=?", [result.insertId]);
  res.status(201).json(rows[0]);
});

// Toggle done
app.patch("/todos/:id/toggle", async (req, res) => {
  const id = Number(req.params.id);
  await pool.query("UPDATE todos SET done = NOT done WHERE id=?", [id]);
  const [rows] = await pool.query("SELECT id, text, done FROM todos WHERE id=?", [id]);
  res.json(rows[0]);
});

// Delete
app.delete("/todos/:id", async (req, res) => {
  const id = Number(req.params.id);
  await pool.query("DELETE FROM todos WHERE id=?", [id]);
  res.status(204).send();
});

await initDb();

app.listen(Number(API_PORT), "0.0.0.0", () => {
  console.log(`✅ API running on port ${API_PORT}`);
});
