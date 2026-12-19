import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pool } from "./db";

async function migrate(): Promise<void> {
  const directory = path.join(process.cwd(), "src", "migrations");
  const files = (await readdir(directory))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const sql = await readFile(path.join(directory, file), "utf8");
    await pool.query(sql);
    console.log(`Applied ${file}`);
  }

  await pool.end();
}

migrate().catch((error) => {
  console.error(error);
  process.exit(1);
});
