import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/server.ts"],
  format: ["esm", "cjs"],
  target: "esnext",
  outDir: "dist",
  clean: true,
  bundle: true,
  splitting: false,
  sourcemap: true,
  banner: ({ format }) => format === "esm"
    ? { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" }
    : undefined,
});
