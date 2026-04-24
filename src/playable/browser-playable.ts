import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { createBaselineRuntime, HttpRoomTransport } from "../index.js";
import { renderBrowserPlayableHtml } from "./browser-shell.js";

const host = process.env.PLAYABLE_HOST ?? "127.0.0.1";
const browserPort = parsePositiveInt(process.env.PLAYABLE_BROWSER_PORT, 0);
const transportPort = parsePositiveInt(process.env.PLAYABLE_TRANSPORT_PORT, 0);
const tickMs = parsePositiveInt(process.env.PLAYABLE_TICK_MS, 120);
const maxTicks = parsePositiveInt(process.env.PLAYABLE_MAX_TICKS, 220);
const roomId = process.env.PLAYABLE_ROOM_ID ?? `browser-room-${Date.now().toString(36)}`;
const phaserVendorPath = new URL("../../node_modules/phaser/dist/phaser.min.js", import.meta.url);

const runtime = createBaselineRuntime();
const transport = new HttpRoomTransport({
  sessions: runtime.sessions,
  host,
  port: transportPort,
});

await transport.start();

const shellServer = createServer((request, response) => {
  void handleShellRequest(request, response);
});

await new Promise<void>((resolve, reject) => {
  shellServer.once("error", reject);
  shellServer.listen(browserPort, host, () => {
    shellServer.off("error", reject);
    resolve();
  });
});

const shellAddress = shellServer.address() as AddressInfo | null;
if (!shellAddress) {
  await transport.stop();
  shellServer.close();
  throw new Error("Browser shell failed to bind");
}

const shellUrl = `http://${host}:${shellAddress.port}`;
process.stdout.write(`Browser playable shell live at ${shellUrl}\n`);
process.stdout.write(`Transport API at ${transport.baseUrl}\n`);
process.stdout.write("Desktop controls: Space/W/ArrowUp jump, S/ArrowDown drop, A/D or arrows steer.\n");

let shutdownInFlight = false;
const shutdown = async (signal: "SIGINT" | "SIGTERM") => {
  if (shutdownInFlight) {
    return;
  }

  shutdownInFlight = true;
  await new Promise<void>((resolve, reject) => {
    shellServer.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
  await transport.stop();
  process.stdout.write(`Browser playable shell stopped (${signal})\n`);
  process.exit(0);
};

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

await new Promise<void>(() => {
  // Keep process alive until signal handlers close shell and transport.
});

async function handleShellRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? "/", "http://localhost");
  const method = request.method ?? "GET";

  if (method === "GET" && url.pathname === "/health") {
    respondJson(response, 200, { ok: true });
    return;
  }

  if (method === "GET" && url.pathname === "/vendor/phaser.min.js") {
    await servePhaserVendor(response);
    return;
  }

  if (method === "GET" && url.pathname === "/") {
    const html = renderBrowserPlayableHtml({
      title: "Cartoon Sky Browser Playable",
      roomId,
      transportBaseUrl: transport.baseUrl,
      tickMs,
      maxTicks,
    });

    response.statusCode = 200;
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(html);
    return;
  }

  respondJson(response, 404, { error: "not_found" });
}

async function servePhaserVendor(response: ServerResponse): Promise<void> {
  try {
    const script = await readFile(phaserVendorPath);
    response.statusCode = 200;
    response.setHeader("content-type", "application/javascript; charset=utf-8");
    response.setHeader("cache-control", "public, max-age=3600");
    response.end(script);
  } catch {
    respondJson(response, 503, { error: "phaser_vendor_unavailable" });
  }
}

function respondJson(response: ServerResponse, statusCode: number, payload: unknown): void {
  response.statusCode = statusCode;
  response.setHeader("content-type", "application/json; charset=utf-8");
  response.end(`${JSON.stringify(payload)}\n`);
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }
  return parsed;
}
