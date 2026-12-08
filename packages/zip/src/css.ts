import * as csstree from "css-tree";
import type { IssueSink } from "./report";
import { classifyUrl, type UrlContext } from "./urls";

// Legacy ways CSS could run code; dead in modern browsers but never worth keeping.
const SCRIPTY_PROPERTIES = new Set(["behavior", "-moz-binding"]);
const SCRIPTY_RAW = /url\s*\(|expression\s*\(|javascript:|@import/i;

/** Sanitizes a stylesheet (`.css` file or `<style>` element). */
export function sanitizeStylesheet(css: string, ctx: UrlContext, sink: IssueSink): string {
  return sanitize(css, "stylesheet", ctx, sink);
}

/** Sanitizes the contents of a `style="..."` attribute. */
export function sanitizeInlineStyle(css: string, ctx: UrlContext, sink: IssueSink): string {
  return sanitize(css, "declarationList", ctx, sink);
}

function sanitize(css: string, context: string, ctx: UrlContext, sink: IssueSink): string {
  if (!/url|@import|expression|javascript|behavior|binding/i.test(css)) return css;

  const ast = csstree.parse(css, { context, parseCustomProperty: false, onParseError: () => {} });
  let changed = false;

  csstree.walk(ast, {
    visit: "Atrule",
    enter(node, item, list) {
      if (node.name.toLowerCase() !== "import" || !list) return;
      const target = importTarget(node);
      const result = target === null ? null : classifyUrl(target.value, ctx);
      if (result?.type === "local" && target) {
        if (result.rewritten) {
          target.set(result.url);
          sink("path-rewritten", result.url);
        }
      } else {
        sink(
          "css-removed",
          `@import ${target?.value ?? (node.prelude ? csstree.generate(node.prelude) : "")}`,
        );
      }
      if (result?.type !== "local") list.remove(item);
      changed = true;
    },
  });

  csstree.walk(ast, {
    visit: "Declaration",
    enter(node, item, list) {
      if (!list) return;
      const drop = (
        detail: string,
        rule: "css-removed" | "external-resource-removed" = "css-removed",
      ) => {
        sink(rule, detail);
        list.remove(item);
        changed = true;
      };
      if (SCRIPTY_PROPERTIES.has(node.property.toLowerCase())) {
        return drop(`${node.property} declaration`);
      }
      if (node.value.type === "Raw") {
        // Unparsed values (custom properties, syntax errors) can't be inspected safely.
        if (SCRIPTY_RAW.test(node.value.value))
          drop(`${node.property}: ${node.value.value.trim()}`);
        return;
      }
      const children = csstree.findAll(
        node.value,
        (c) => c.type === "Url" || (c.type === "Function" && c.name.toLowerCase() === "expression"),
      );
      for (const child of children) {
        if (child.type !== "Url") return drop(`${node.property}: expression()`);
        const result = classifyUrl(child.value, ctx);
        if (result.type === "local") {
          if (result.rewritten) {
            child.value = result.url;
            changed = true;
            sink("path-rewritten", result.url);
          }
        } else if (result.type !== "data" && result.type !== "fragment") {
          const rule = result.type === "external" ? "external-resource-removed" : "css-removed";
          return drop(`${node.property}: url(${child.value})`, rule);
        }
      }
    },
  });

  return changed ? csstree.generate(ast) : css;
}

/** The URL an `@import` points at, with a setter that rewrites it in place. */
function importTarget(node: csstree.Atrule): { value: string; set(url: string): void } | null {
  if (!node.prelude) return null;
  const target = csstree.find(node.prelude, (c) => c.type === "Url" || c.type === "String");
  if (target?.type !== "Url" && target?.type !== "String") return null;
  return { value: target.value, set: (url) => (target.value = url) };
}
