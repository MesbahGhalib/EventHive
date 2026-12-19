import { app } from "./app";
import { env } from "./config/env";
import { pool } from "./config/db";

const server = app.listen(env.port, () => {
  console.log(`EventHive API listening on port ${env.port}`);
});

async function shutdown(): Promise<void> {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
