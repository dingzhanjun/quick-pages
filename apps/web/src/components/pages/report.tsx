import type { SanitizerReport, SanitizerRule } from "@quick-page/zip";

const RULE_LABELS: Record<SanitizerRule, string> = {
  "script-removed": "Scripts removed",
  "event-handler-removed": "Script attributes (onclick etc.) removed",
  "element-removed": "Elements removed",
  "element-unwrapped": "Forms, buttons or unknown elements turned into plain content",
  "attribute-removed": "Attributes removed",
  "external-resource-removed": "Images, styles or fonts from other websites removed",
  "unsafe-url-removed": "Unsafe links removed",
  "iframe-removed": "Embeds removed (only YouTube and Google Maps are allowed)",
  "css-removed": "Style rules removed",
  "path-rewritten": "Links adjusted to the page address",
};

/** What the sanitizer changed in an upload. All values are uploader-provided text: render as text only. */
export function ReportView({ report }: { report: SanitizerReport }) {
  const counts = Object.entries(report.issueCounts) as [SanitizerRule, number][];
  const changes = counts.filter(([rule]) => rule !== "path-rewritten");
  const nothingRemoved = report.removedFiles.length === 0 && changes.length === 0;
  return (
    <div className="flex flex-col gap-3 text-sm">
      {report.strippedRootFolder && (
        <p className="text-neutral-600 dark:text-neutral-400">
          Used the folder “{report.strippedRootFolder}” as the website.
        </p>
      )}
      {report.renamedEntryPage && (
        <p className="text-neutral-600 dark:text-neutral-400">
          Published “{report.renamedEntryPage}” as index.html, the page&apos;s start page.
        </p>
      )}
      {nothingRemoved && (
        <p className="text-neutral-600 dark:text-neutral-400">Nothing needed to be removed.</p>
      )}
      {changes.length > 0 && (
        <ul className="list-disc pl-5">
          {changes.map(([rule, count]) => (
            <li key={rule}>
              {RULE_LABELS[rule]}: {count}
            </li>
          ))}
        </ul>
      )}
      {report.removedFiles.length > 0 && (
        <details>
          <summary className="cursor-pointer">Files removed ({report.removedFiles.length})</summary>
          <ul className="mt-2 flex flex-col gap-1 pl-5">
            {report.removedFiles.slice(0, 100).map((f) => (
              <li key={f.path} className="break-all">
                <code>{f.path}</code> — {f.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
      {report.issues.length > 0 && (
        <details>
          <summary className="cursor-pointer">
            Details ({report.issues.length}
            {report.truncated ? "+" : ""})
          </summary>
          <ul className="mt-2 flex flex-col gap-1 pl-5">
            {report.issues.slice(0, 200).map((issue, i) => (
              <li key={i} className="break-all">
                <code>{issue.file}</code>: {issue.detail}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
