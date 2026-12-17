// Permite aos scripts Node importar ficheiros .ts do projeto que usam o alias "@/".
// Uso: import "./_ts-alias.mjs";  (antes de importar ../lib/**/*.ts)
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
registerHooks({
  resolve(specifier, context, next) {
    // "next/og" só existe dentro do bundler do Next; fora dele aponta para o build node.
    if (specifier === "next/og") {
      const og = join(root, "node_modules/next/dist/compiled/@vercel/og/index.node.js");
      return next(pathToFileURL(og).href, context);
    }
    // "next/navigation", "next/headers"…: subcaminhos sem "exports" no pacote → o arquivo .js dele.
    if (/^next\/[a-z-]+$/.test(specifier) && existsSync(join(root, "node_modules", `${specifier}.js`))) {
      return next(pathToFileURL(join(root, "node_modules", `${specifier}.js`)).href, context);
    }
    if (specifier === "server-only") return next(pathToFileURL(join(root, "scripts/_server-only-stub.mjs")).href, context);
    if (specifier.startsWith("@/")) {
      const base = join(root, specifier.slice(2));
      for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), base]) {
        if (existsSync(candidate)) return next(pathToFileURL(candidate).href, context);
      }
    }
    // "../lib/x" sem extensão (estilo dos testes .mts, que também rodam com tsx).
    if (/^\.\.?\//.test(specifier) && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.startsWith("file:")) {
      const base = fileURLToPath(new URL(specifier, context.parentURL));
      for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts")]) {
        if (existsSync(candidate)) return next(pathToFileURL(candidate).href, context);
      }
    }
    return next(specifier, context);
  },
});
