import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { spawn } from "child_process";
import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";

const TTS_SERVICE_URL = process.env.TTS_SERVICE_URL || "http://localhost:8001";

async function isServiceAlive(): Promise<boolean> {
  try {
    const res = await fetch(`${TTS_SERVICE_URL}/health`, {
      signal: AbortSignal.timeout(1500),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

function findPythonExe(): string {
  const servicesDir = path.join(process.cwd(), "services");
  const winVenv = path.join(servicesDir, "venv", "Scripts", "python.exe");
  const unixVenv = path.join(servicesDir, "venv", "bin", "python");

  if (fs.existsSync(winVenv)) return winVenv;
  if (fs.existsSync(unixVenv)) return unixVenv;

  return process.platform === "win32" ? "python" : "python3";
}

/**
 * Reload or auto-start the Python TTS service
 */
export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    if (
      process.env.VERCEL ||
      process.env.RAILWAY_ENVIRONMENT ||
      process.env.RAILWAY_PROJECT_ID
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Local Python EGTTS cannot be spawned on the cloud server. Run EGTTS on your own PC or use Browser / Azure TTS.",
        },
        { status: 400 }
      );
    }

    const alive = await isServiceAlive();

    if (alive) {
      const response = await fetch(`${TTS_SERVICE_URL}/reload`, { method: "POST" });
      if (!response.ok) {
        return NextResponse.json({ error: "Failed to reload model" }, { status: response.status });
      }
      const data = await response.json();
      return NextResponse.json(data);
    }

    const pythonExe = findPythonExe();
    const servicesDir = path.join(process.cwd(), "services");

    const child = spawn(pythonExe, ["tts_service.py"], {
      cwd: servicesDir,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
      windowsHide: true,
    });

    let stderrText = "";
    let earlyExitCode: number | null = null;
    let spawnErrorMessage: string | null = null;

    child.stderr?.on("data", (chunk: Buffer) => {
      if (stderrText.length < 2000) {
        stderrText += chunk.toString("utf8");
      }
    });
    child.on("error", (err) => {
      spawnErrorMessage = err.message;
    });
    child.on("exit", (code) => {
      earlyExitCode = code;
    });

    // Wait briefly to see if Python immediately fails (e.g., missing fastapi/uvicorn/TTS)
    await new Promise((r) => setTimeout(r, 1500));

    if (spawnErrorMessage || (earlyExitCode !== null && earlyExitCode !== 0)) {
      const snippet = (spawnErrorMessage || stderrText || `Exited with code ${earlyExitCode}`).trim();
      const missingDeps =
        /ModuleNotFoundError|No module named|ImportError|ENOENT/i.test(snippet);

      return NextResponse.json({
        ok: false,
        missingDeps,
        error: missingDeps
          ? "Local EGTTS Python environment is not set up (missing fastapi/uvicorn/TTS). Browser TTS is active automatically."
          : "Local EGTTS service exited unexpectedly. Browser TTS is active automatically.",
        details: snippet.slice(0, 500),
      });
    }

    // Detach stdio and unref so the service stays alive independently
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();

    let nowAlive = false;
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 800));
      nowAlive = await isServiceAlive();
      if (nowAlive) break;
    }

    return NextResponse.json({
      ok: true,
      started: true,
      message: nowAlive
        ? "TTS Service started successfully!"
        : "TTS Service process launched in background. Initializing models...",
    });
  } catch (error: any) {
    console.error("Auto-start TTS error:", error);
    return NextResponse.json(
      { ok: false, error: "Could not start TTS service", details: error.message },
      { status: 500 }
    );
  }
}
