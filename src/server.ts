import { app } from "./app";
import { env } from "./config/env";
import { pool } from "./config/db";

export default app;

if (!process.env.VERCEL) {
  const server = app.listen(env.port, () => {
    console.log(`EventHive API listening on port ${env.port}`);
  });

  function shutdown() {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  }

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
