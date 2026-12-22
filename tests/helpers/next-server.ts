import type { ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";

import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";

let serverProcess: ChildProcessByStdio<null, Readable, Readable> | null = null;


// Shared buffer for debugging
const logs = { stdout: "", stderr: "" };


const ROOT_DIR = path.resolve(import.meta.dirname, "../..");

// Run the Next.js CLI with the current Node binary. Spawning `pnpm.cmd`
// without a shell fails with EINVAL on Windows in current Node versions,
// and a direct child process is also easier to stop cleanly.
const NEXT_BIN = path.join(ROOT_DIR, "node_modules", "next", "dist", "bin", "next");

/**
 * Get a random available port by binding to port 0.
 */
async function getAvailablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (addr && typeof addr === "object") {
        const port = addr.port;
        server.close(() => resolve(port));
      }
      else {
        reject(new Error("Failed to get port"));
      }
    });
    server.on("error", reject);
  });
}

/**
 * Starts Next.js dev server on a random available port.
 * Waits until the server is ready to accept requests.
 */
export async function startNextServer(): Promise<{ baseUrl: string; port: number }> {
  const port = await getAvailablePort();

  logs.stdout = "";
  logs.stderr = "";

  console.log(`[test] Starting Next.js server on port ${port}...`);

  const child = spawn(
    process.execPath,
    [NEXT_BIN, "dev", "--port", String(port)],
    {
      cwd: ROOT_DIR,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        NODE_ENV: "development",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  );
  serverProcess = child;

  child.stdout.on("data", (data: Buffer) => {
    const text = data.toString();
    logs.stdout += text;
    console.log(`[next] ${text.trim()}`);
  });

  child.stderr.on("data", (data: Buffer) => {
    const text = data.toString();
    logs.stderr += text;
    console.error(`[next:err] ${text.trim()}`);
  });

  child.on("exit", (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[test] Next.js process exited with code ${code}`);
    }
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  await waitForServer(baseUrl);

  console.log(`[test] Next.js server ready at ${baseUrl}`);
  return { baseUrl, port };
}

/**
 * Stops the Next.js server if running.
 */
export async function stopNextServer(): Promise<void> {
  if (!serverProcess) return;

  console.log("[test] Stopping Next.js server...");

  const p = serverProcess;
  serverProcess = null;

  if (p.exitCode !== null) return;

  p.kill("SIGTERM");

  const exited = await Promise.race([
    new Promise<boolean>((resolve) => p.once("exit", () => resolve(true))),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3000)),
  ]);

  if (!exited && p.exitCode === null) {
    p.kill("SIGKILL");
    await new Promise<void>((resolve) => p.once("exit", () => resolve()));
  }
}

/**
 * Polls the server until the anonymous identity endpoint answers 401 with
 * JSON, which proves routing and the auth handler work. Any other status
 * (for example a 500 from a broken build) keeps waiting and finally fails.
 */
async function waitForServer(baseUrl: string, timeoutMs = 60_000): Promise<void> {
  const start = Date.now();
  let lastStatus: number | null = null;

  while (Date.now() - start < timeoutMs) {
    // Check if process died
    if (serverProcess && serverProcess.exitCode !== null) {
      throw new Error(
        `[test] Next.js process exited with code ${serverProcess.exitCode}\n`
        + `stdout: ${logs.stdout}\nstderr: ${logs.stderr}`,
      );
    }

    try {
      const res = await fetch(`${baseUrl}/api/auth/me`, { method: "GET" });
      lastStatus = res.status;
      const isJson = res.headers.get("content-type")?.includes("application/json");
      if (res.status === 401 && isJson) {
        return;
      }
    }
    catch {
      // Server not ready yet, wait and retry
    }

    await sleep(500);
  }

  throw new Error(
    `[test] Next.js server was not ready within ${timeoutMs}ms (last status: ${lastStatus ?? "no response"})\n`
    + `stdout: ${logs.stdout}\nstderr: ${logs.stderr}`,
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}
