/** Kinds of changes the sanitizer makes. Shown to the uploader and the reviewer. */
export type SanitizerRule =
  | "script-removed"
  | "event-handler-removed"
  | "element-removed"
  | "element-unwrapped"
  | "attribute-removed"
  | "external-resource-removed"
  | "unsafe-url-removed"
  | "iframe-removed"
  | "css-removed"
  | "path-rewritten";

export interface RemovedFile {
  path: string;
  reason: string;
}

export interface SanitizerIssue {
  file: string;
  rule: SanitizerRule;
  detail: string;
}

export interface SanitizerReport {
  /** Top-level folder that was treated as the site root, if the ZIP had one. */
  strippedRootFolder: string | null;
  /** The upload's only HTML file, named like an index page, that was published as index.html. */
  renamedEntryPage?: string | null;
  removedFiles: RemovedFile[];
  /** Individual changes, capped at MAX_ISSUES; `issueCounts` always has full totals. */
  issues: SanitizerIssue[];
  issueCounts: Partial<Record<SanitizerRule, number>>;
  truncated: boolean;
}

const MAX_ISSUES = 500;
// Too frequent and too boring to list one by one; only counted.
const COUNT_ONLY: ReadonlySet<SanitizerRule> = new Set(["path-rewritten"]);

export class ReportBuilder {
  private readonly report: SanitizerReport = {
    strippedRootFolder: null,
    removedFiles: [],
    issues: [],
    issueCounts: {},
    truncated: false,
  };

  setStrippedRootFolder(folder: string | null): void {
    this.report.strippedRootFolder = folder;
  }

  setRenamedEntryPage(path: string): void {
    this.report.renamedEntryPage = path;
  }

  removeFile(path: string, reason: string): void {
    this.report.removedFiles.push({ path, reason });
  }

  issue(file: string, rule: SanitizerRule, detail: string): void {
    this.report.issueCounts[rule] = (this.report.issueCounts[rule] ?? 0) + 1;
    if (COUNT_ONLY.has(rule)) return;
    if (this.report.issues.length >= MAX_ISSUES) {
      this.report.truncated = true;
      return;
    }
    this.report.issues.push({ file, rule, detail: truncate(detail) });
  }

  build(): SanitizerReport {
    return this.report;
  }
}

function truncate(text: string, max = 200): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Receives issues for one file. */
export type IssueSink = (rule: SanitizerRule, detail: string) => void;
