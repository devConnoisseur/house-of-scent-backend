"use strict";

const path = require("node:path");
const { spawn } = require("node:child_process");
const dotenv = require("dotenv");

const appRoot = path.resolve(__dirname, "..");
const programData = process.env.ProgramData || "C:\\ProgramData";
const configPath =
  process.env.HOS_CONFIG_PATH ||
  path.join(programData, "HouseOfScent", "app.env");

const loaded = dotenv.config({ path: configPath });
if (loaded.error) {
  process.stderr.write("House of Scent configuration could not be loaded: " + loaded.error.message + "\n");
  process.exit(1);
}

const node = process.execPath;
const prismaCli = path.join(appRoot, "node_modules", "prisma", "build", "index.js");
const appEntry = path.join(appRoot, "dist", "main.js");

let activeChild = null;
let stopping = false;

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: appRoot,
      env: process.env,
      stdio: "inherit",
      windowsHide: true,
    });
    activeChild = child;
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (activeChild === child) activeChild = null;
      resolve({ code: code === null ? 1 : code, signal });
    });
  });
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function start() {
  if (!process.env.DATABASE_URL || !process.env.JWT_SECRET || !process.env.PORT) {
    throw new Error("The local application configuration is incomplete.");
  }

  let migrated = false;
  for (let attempt = 1; attempt <= 30 && !stopping; attempt += 1) {
    process.stdout.write("Applying local database migrations (attempt " + attempt + "/30)...\n");
    const result = await run(node, [prismaCli, "migrate", "deploy"]);
    if (result.code === 0) {
      migrated = true;
      break;
    }
    if (attempt < 30 && !stopping) await delay(2000);
  }

  if (stopping) return;
  if (!migrated) throw new Error("Database migrations could not be applied. Check the PostgreSQL service and local logs.");

  process.stdout.write("Starting the House of Scent local application...\n");
  const result = await run(node, [appEntry]);
  if (!stopping) {
    process.stderr.write("The application process stopped unexpectedly (exit " + result.code + ").\n");
    process.exitCode = result.code || 1;
  }
}

function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  process.stdout.write("Stopping House of Scent after " + signal + "...\n");
  if (activeChild && !activeChild.killed) activeChild.kill("SIGTERM");
  else process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGBREAK", () => shutdown("SIGBREAK"));

start().catch((error) => {
  process.stderr.write((error && error.stack) || String(error));
  process.stderr.write("\n");
  process.exit(1);
});
