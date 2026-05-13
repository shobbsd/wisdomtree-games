import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export interface BrowserAssetResolution {
  filePath: string;
  contentType: string;
  cacheControl: string;
}

const browserAssetRootPath = fileURLToPath(new URL("../../assets/", import.meta.url));
const cacheControl = "public, max-age=86400";

const contentTypesByExtension = new Map<string, string>([
  [".json", "application/json; charset=utf-8"],
  [".md", "text/markdown; charset=utf-8"],
  [".ogg", "audio/ogg"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
]);

export function resolveBrowserAssetRequest(pathname: string): BrowserAssetResolution | null {
  if (!pathname.startsWith("/assets/")) {
    return null;
  }

  let decodedPathname: string;
  try {
    decodedPathname = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  if (decodedPathname.includes("\0")) {
    return null;
  }

  const relativePath = decodedPathname.slice("/assets/".length);
  const pathParts = relativePath.split("/");
  if (!relativePath || relativePath.startsWith("/") || pathParts.some((part) => part === ".." || part === "")) {
    return null;
  }

  const filePath = resolve(browserAssetRootPath, relativePath);
  const assetRootWithSeparator = browserAssetRootPath.endsWith(sep)
    ? browserAssetRootPath
    : `${browserAssetRootPath}${sep}`;
  if (!filePath.startsWith(assetRootWithSeparator)) {
    return null;
  }

  return {
    filePath,
    contentType: contentTypesByExtension.get(extname(filePath).toLowerCase()) ?? "application/octet-stream",
    cacheControl,
  };
}
