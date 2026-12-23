// Lets Node run the TypeScript sources directly: "@/…" and imports without extension.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
    // Next.js names its own modules without an extension ("next/server").
    const own = specifier.startsWith("next/") && specifier.split("/").length === 2;
    if (own && !path.extname(specifier)) return next(`${specifier}.js`, context);
    let target = null;
    if (specifier.startsWith("@/")) target = path.join(root, "src", specifier.slice(2));
    else if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) target = fileURLToPath(new URL(specifier, context.parentURL));
    if (target && !path.extname(target)) {
      const file = [`${target}.ts`, path.join(target, "index.ts")].find(existsSync);
      if (file) return next(pathToFileURL(file).href, context);
    }
    return next(specifier, context);
  },
});
