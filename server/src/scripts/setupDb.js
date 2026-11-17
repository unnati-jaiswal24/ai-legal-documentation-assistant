import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function run() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("❌ DATABASE_URL is not set in server/.env");
    process.exit(1);
  }

  // Mask password for safe logging
  const safeLogUrl = connectionString.replace(/:([^:@]+)@/, ":****@");
  console.log(`🔌 Connecting to PostgreSQL at: ${safeLogUrl}`);

  const client = new pg.Client({ connectionString });

  try {
    await client.connect();
    console.log("✓ Connected to PostgreSQL successfully!");

    const sqlPath = path.resolve(__dirname, "../../prisma/saraldocs_4nf_schema.sql");
    console.log(`📄 Reading SQL schema from: ${sqlPath}`);
    const sql = fs.readFileSync(sqlPath, "utf-8");

    console.log("⏳ Executing 4NF schema, triggers, and seed data...");
    await client.query(sql);
    console.log("✅ 4NF database setup completed successfully!");

    // Verify templates table
    const res = await client.query("SELECT COUNT(*) FROM templates WHERE status = 'APPROVED'");
    console.log(`🎉 Verified: ${res.rows[0].count} approved template(s) ready in 'saraldocs' database!`);
  } catch (err) {
    console.error("❌ Database setup error:", err.message);
  } finally {
    await client.end();
  }
}

run();

