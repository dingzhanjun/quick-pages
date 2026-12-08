/**
 * Standalone .svg files are XML documents a visitor can open directly, so anything that could
 * script or load external content disqualifies the whole file. SVGs are not rewritten: an XML
 * round-trip through an HTML parser would risk corrupting otherwise valid images.
 */
const DANGEROUS_SVG: ReadonlyArray<[RegExp, string]> = [
  [/<\s*script\b/i, "contains a <script>"],
  [/\son[a-z]+\s*=/i, "contains an event handler attribute"],
  [/javascript\s*:/i, "contains a javascript: URL"],
  [/<\s*(foreignObject|iframe|embed|object)\b/i, "contains embedded HTML or objects"],
  [/<\s*(animate|animateMotion|animateTransform|set)\b/i, "contains animation elements"],
  [/(href|src)\s*=\s*["']?\s*(https?:|\/\/|data:)/i, "references external content"],
  [/<!ENTITY/i, "contains XML entity declarations"],
  [/url\s*\(\s*["']?\s*(https?:|\/\/)/i, "references external content"],
  [/@import/i, "imports external styles"],
];

/** Returns why the SVG must be removed, or null if it is safe to publish unchanged. */
export function checkSvg(source: string): string | null {
  for (const [pattern, reason] of DANGEROUS_SVG) {
    if (pattern.test(source)) return `SVG ${reason}`;
  }
  return null;
}
