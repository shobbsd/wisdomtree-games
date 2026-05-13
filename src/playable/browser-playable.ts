import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";

import { createBaselineRuntime, HttpRoomTransport } from "../index.js";
import { resolveBrowserAssetRequest, type BrowserAssetResolution } from "./browser-assets.js";
import { renderBrowserPlayableHtml } from "./browser-shell.js";

const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_TICK_MS = 120;
const DEFAULT_MAX_TICKS = 220;
const phaserVendorPath = new URL("../../node_modules/phaser/dist/phaser.min.js", import.meta.url);

export interface BrowserPlayableRuntimeOptions {
  host: string;
  browserPort: number;
  transportPort: number;
  transportBaseUrl: string | null;
  transportProxyTarget: string | null;
  tickMs: number;
  maxTicks: number;
  roomId: string;
  startLocalTransport: boolean;
}

interface BrowserPlayableRuntime {
  shellUrl: string;
  transportBaseUrl: string;
  stop: () => Promise<void>;
}

export function resolveBrowserPlayableRuntimeOptions(
  env: NodeJS.ProcessEnv = process.env,
): BrowserPlayableRuntimeOptions {
  const host = env.PLAYABLE_HOST ?? DEFAULT_HOST;
  const browserPort = parsePositiveInt(env.PLAYABLE_BROWSER_PORT, 0);
  const transportPort = parsePositiveInt(env.PLAYABLE_TRANSPORT_PORT, 0);
  const tickMs = parsePositiveInt(env.PLAYABLE_TICK_MS, DEFAULT_TICK_MS);
  const maxTicks = parsePositiveInt(env.PLAYABLE_MAX_TICKS, DEFAULT_MAX_TICKS);
  const roomId = env.PLAYABLE_ROOM_ID ?? `browser-room-${Date.now().toString(36)}`;
  const transportBaseUrl = normalizeTransportBaseUrl(env.PLAYABLE_TRANSPORT_BASE_URL);
  const transportProxyTarget = normalizeTransportProxyTarget(env.PLAYABLE_TRANSPORT_PROXY_TARGET);

  return {
    host,
    browserPort,
    transportPort,
    transportBaseUrl,
    transportProxyTarget,
    tickMs,
    maxTicks,
    roomId,
    startLocalTransport: transportBaseUrl === null,
  };
}

export async function startBrowserPlayable(
  options: BrowserPlayableRuntimeOptions = resolveBrowserPlayableRuntimeOptions(),
): Promise<BrowserPlayableRuntime> {
  const runtime = options.startLocalTransport ? createBaselineRuntime() : null;
  const transport = runtime
    ? new HttpRoomTransport({
        sessions: runtime.sessions,
        host: options.host,
        port: options.transportPort,
      })
    : null;

  if (transport) {
    await transport.start();
  }

  const transportBaseUrl = options.transportBaseUrl ?? transport?.baseUrl();
  if (!transportBaseUrl) {
    throw new Error("Browser playable transport base URL is unavailable");
  }

  const shellServer = createServer((request, response) => {
    void handleShellRequest(request, response, options, transportBaseUrl);
  });

  try {
    await listen(shellServer, options.browserPort, options.host);
  } catch (error) {
    await stopTransport(transport);
    throw error;
  }

  const shellAddress = shellServer.address() as AddressInfo | null;
  if (!shellAddress) {
    await closeServer(shellServer);
    await stopTransport(transport);
    throw new Error("Browser shell failed to bind");
  }

  const shellUrl = `http://${options.host}:${shellAddress.port}`;
  let stopped = false;

  return {
    shellUrl,
    transportBaseUrl,
    stop: async () => {
      if (stopped) {
        return;
      }

      stopped = true;
      await closeServer(shellServer);
      await stopTransport(transport);
    },
  };
}

async function runBrowserPlayable(): Promise<void> {
  const options = resolveBrowserPlayableRuntimeOptions();
  const runtime = await startBrowserPlayable(options);

  process.stdout.write(`Browser playable shell live at ${runtime.shellUrl}\n`);
  process.stdout.write(`Transport API at ${runtime.transportBaseUrl}\n`);
  process.stdout.write("Desktop controls: Space/W/ArrowUp jump, S/ArrowDown drop, A/D or arrows steer.\n");

  let shutdownInFlight = false;
  const shutdown = async (signal: "SIGINT" | "SIGTERM") => {
    if (shutdownInFlight) {
      return;
    }

    shutdownInFlight = true;
    await runtime.stop();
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
    // Keep process alive until signal handlers close the runtime.
  });
}

async function handleShellRequest(
  request: IncomingMessage,
  response: ServerResponse,
  options: BrowserPlayableRuntimeOptions,
  transportBaseUrl: string,
): Promise<void> {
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

  if (url.pathname === "/transport" || url.pathname.startsWith("/transport/")) {
    await proxyTransportRequest(request, response, url, options);
    return;
  }

  const assetRequest = method === "GET" ? resolveBrowserAssetRequest(url.pathname) : null;
  if (assetRequest) {
    await serveBrowserAsset(response, assetRequest);
    return;
  }

  if (method === "GET" && url.pathname === "/") {
    const html = renderBrowserPlayableHtml({
      title: "City Rooftop Browser Playable",
      roomId: options.roomId,
      transportBaseUrl,
      tickMs: options.tickMs,
      maxTicks: options.maxTicks,
    });

    response.statusCode = 200;
    response.setHeader("content-type", "text/html; charset=utf-8");
    response.end(html);
    return;
  }

  respondJson(response, 404, { error: "not_found" });
}

async function serveBrowserAsset(response: ServerResponse, asset: BrowserAssetResolution): Promise<void> {
  try {
    const contents = await readFile(asset.filePath);
    response.statusCode = 200;
    response.setHeader("content-type", asset.contentType);
    response.setHeader("cache-control", asset.cacheControl);
    response.end(contents);
  } catch {
    respondJson(response, 404, { error: "asset_not_found" });
  }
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

async function proxyTransportRequest(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  options: BrowserPlayableRuntimeOptions,
): Promise<void> {
  if (!options.transportProxyTarget) {
    respondJson(response, 404, { error: "transport_proxy_unavailable" });
    return;
  }

  const targetPath = url.pathname.replace(/^\/transport/, "") || "/";
  const targetUrl = new URL(`http://${options.transportProxyTarget}${targetPath}${url.search}`);
  const outboundHeaders = new Headers();

  for (const [headerName, headerValue] of Object.entries(request.headers)) {
    if (headerValue === undefined || headerName.toLowerCase() === "host") {
      continue;
    }

    if (Array.isArray(headerValue)) {
      for (const value of headerValue) {
        outboundHeaders.append(headerName, value);
      }
      continue;
    }

    outboundHeaders.set(headerName, headerValue);
  }

  const proxyResponse = await fetch(targetUrl, {
    method: request.method,
    headers: outboundHeaders,
    body:
      request.method === "GET" || request.method === "HEAD"
        ? undefined
        : (Readable.toWeb(request) as BodyInit),
    duplex: "half",
  } as RequestInit & { duplex: "half" });

  response.statusCode = proxyResponse.status;
  proxyResponse.headers.forEach((value, key) => {
    response.setHeader(key, value);
  });

  const arrayBuffer = await proxyResponse.arrayBuffer();
  response.end(Buffer.from(arrayBuffer));
}

async function listen(server: Server, port: number, host: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

async function closeServer(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

async function stopTransport(transport: HttpRoomTransport | null): Promise<void> {
  if (!transport) {
    return;
  }

  await transport.stop();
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

function normalizeTransportBaseUrl(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed.replace(/\/+$/, "");
}

function normalizeTransportProxyTarget(value: string | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed.replace(/^https?:\/\//, "").replace(/\/+$/, "");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await runBrowserPlayable();
}
