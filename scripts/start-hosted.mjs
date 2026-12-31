import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
const root = process.cwd();
const env = {
  ...process.env,
  NODE_ENV: "production",
  API_PORT: "4311",
  DEMO_MODE: "true",
  PUBLIC_DEMO: "true",
  PHOTO_STORAGE: "database",
  NODE_OPTIONS: "--max-old-space-size=256",
};
if (!env.DATABASE_URL || (!env.RENDER_EXTERNAL_URL && !env.APP_ORIGIN)) {
  console.error("Hosted demo needs DATABASE_URL and a verified public origin.");
  process.exit(1);
}
env.APP_ORIGIN = env.APP_ORIGIN || env.RENDER_EXTERNAL_URL;
const port = Number(env.PORT || 10000);
if (!Number.isInteger(port) || port < 1 || port > 65535 || port === 4311) {
  console.error("Invalid web port.");
  process.exit(1);
}
const run = (args) => {
  const r = spawnSync(process.execPath, args, {
    cwd: root,
    env,
    stdio: "inherit",
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run([
  "node_modules/prisma/build/index.js",
  "migrate",
  "deploy",
  "--schema",
  "packages/database/schema.prisma",
]);
run(["--import", "tsx", "scripts/seed.ts"]);
let stopping = false;
const children = [];
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(code), 1000).unref();
}
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => stop(0));
function start(args, cwd) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: "inherit" });
  children.push(child);
  child.on("error", () => {
    console.error("Hosted service could not start.");
    stop(1);
  });
  child.on("exit", (code) => {
    if (!stopping) stop(code || 1);
  });
  return child;
}
start(["apps/api/dist/main.js"], root);
let ready = false;
for (let i = 0; i < 60 && !stopping; i++) {
  try {
    if (
      (
        await fetch("http://127.0.0.1:4311/api/health", {
          signal: AbortSignal.timeout(2000),
        })
      ).ok
    ) {
      const auth = await fetch("http://127.0.0.1:4311/api/auth/google/status", { signal: AbortSignal.timeout(2000) });
      if (!auth.ok) throw new Error("OAuth API not ready");
      const flags = await auth.json();
      if (typeof flags.enabled !== "boolean" || typeof flags.mobileEnabled !== "boolean") throw new Error("Unexpected auth readiness response");
      ready = true;
      break;
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 1000));
}
if (!ready) {
  console.error("API did not become healthy.");
  stop(1);
} else
  start(
    [
      path.join(root, "node_modules/next/dist/bin/next"),
      "start",
      "--hostname",
      "0.0.0.0",
      "--port",
      String(port),
    ],
    path.join(root, "apps/web"),
  );
