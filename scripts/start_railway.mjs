import { spawnSync, spawn } from "node:child_process";
import fs from "node:fs";

const dataDir = process.env.DATA_DIR;
if (dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const push = spawnSync("npx", ["prisma", "db", "push", "--skip-generate"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (push.status !== 0) {
  process.exit(push.status ?? 1);
}

const isHosted = Boolean(
  process.env.RAILWAY_ENVIRONMENT ||
    process.env.RAILWAY_PROJECT_ID ||
    process.env.PORT
);
const port = process.env.PORT || (isHosted ? "8080" : "3000");
const nextArgs = isHosted
  ? ["next", "start", "-H", "::", "-p", port]
  : ["next", "start", "-p", port];

const server = spawn("npx", nextArgs, {
  stdio: "inherit",
  shell: process.platform === "win32",
});

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    server.kill(sig);
  });
}

server.on("exit", (code) => {
  process.exit(code ?? 0);
});
