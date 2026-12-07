/**
 * PR contribution helpers for Labels + Form check CI.
 * Orchestrator: parsing/validation lives in pr-triage-form.ts, key-field
 * diffing in pr-triage-diff.ts, comment/label rendering in pr-triage-render.ts.
 * Everything is re-exported here so callers need no import changes.
 */
import {
  cardIdFromDataPath,
  checkboxChecked,
  CONVENTIONAL_TITLE,
  dataCardPaths,
  detectRegions,
  field,
  findDuplicatePrs,
  isPlaceholder,
  parseTitle,
  suggestTitle,
  TITLE_HELP,
  validateCardPr,
  type FormIssue,
  type OpenPrHint,
  type TitleKind,
} from "./pr-triage-form.ts";
import type { BaseCardSnapshot } from "./pr-triage-diff.ts";
import { applyLabelFlag, renderTriageComment } from "./pr-triage-render.ts";

export * from "./pr-triage-form.ts";
export * from "./pr-triage-diff.ts";
export { applyLabelFlag, renderTriageComment } from "./pr-triage-render.ts";
export type { RenderTriageCommentInput } from "./pr-triage-render.ts";

export type TriageInput = {
  title: string;
  body: string;
  changedFiles: string[];
  /** This PR’s number — excluded from duplicate search. */
  currentPrNumber?: number;
  /** Other open PRs (title/url) for duplicate detection. */
  openCardPrs?: OpenPrHint[];
  /** Base-branch snapshots keyed by repo-relative path. */
  baseCards?: Record<string, BaseCardSnapshot>;
  /** PR author login. Defaults to env PR_AUTHOR. Drives needs-verification. */
  prAuthor?: string;
};

export type TriageResult = {
  titleOk: boolean;
  titleKind: TitleKind;
  titleMessage: string;
  suggestedTitle: string | null;
  regions: Array<"US" | "CA" | "CN">;
  isCardPr: boolean;
  isNewCard: boolean;
  /** Card ids inferred from title / form / data paths. */
  cardIds: string[];
  /** Error messages (legacy + beginner copy). Fail Form check when non-empty. */
  missing: string[];
  issues: FormIssue[];
  duplicatePrs: OpenPrHint[];
  classificationLabelsAdd: string[];
  classificationLabelsRemove: string[];
  completenessLabelsAdd: string[];
  completenessLabelsRemove: string[];
  labelsAdd: string[];
  labelsRemove: string[];
  commentMarkdown: string;
};

export const CLASSIFICATION_LABELS = [
  "US",
  "CA",
  "CN",
  "new-card",
  "enhancement",
  "documentation",
] as const;

export const COMPLETENESS_LABELS = [
  "needs-info",
  "pr-form-incomplete",
  "missing-sources",
  "title-needs-fix",
  "duplicate",
  "high-impact-change",
  "needs-verification",
] as const;

const CARD_ID_RE = /^[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

function collectCardIds(
  titleInfo: ReturnType<typeof parseTitle>,
  body: string,
  paths: string[],
): string[] {
  const ids = new Set<string>();
  if (titleInfo.cardId) ids.add(titleInfo.cardId);
  const formId = field(body, "Card ID");
  if (formId && CARD_ID_RE.test(formId) && !isPlaceholder(formId)) {
    ids.add(formId);
  }
  for (const p of paths) {
    const id = cardIdFromDataPath(p);
    if (id) ids.add(id);
  }
  return [...ids];
}

export function triagePullRequest(input: TriageInput): TriageResult {
  const {
    title,
    body,
    changedFiles,
    currentPrNumber,
    openCardPrs = [],
    baseCards = {},
  } = input;
  const prAuthor = input.prAuthor ?? process.env.PR_AUTHOR ?? "";
  const titleInfo = parseTitle(title);
  const suggestedTitle = suggestTitle(changedFiles, body);
  const regions = detectRegions(changedFiles);
  const paths = dataCardPaths(changedFiles);
  // Maintenance escape: a bulk data change (backfills, registry migrations)
  // legitimately touches many card files but is not a card contribution.
  const isMaintenance =
    checkboxChecked(body, "Not a card") &&
    titleInfo.kind === "meta" &&
    !checkboxChecked(body, "New card") &&
    !checkboxChecked(body, "Update existing card");
  const isCardPr =
    !isMaintenance &&
    (paths.length > 0 ||
      checkboxChecked(body, "New card") ||
      checkboxChecked(body, "Update existing card") ||
      titleInfo.kind === "add-card" ||
      titleInfo.kind === "update-card");
  const isNewCard =
    titleInfo.kind === "add-card" || checkboxChecked(body, "New card");
  const isUpdateCard =
    titleInfo.kind === "update-card" ||
    checkboxChecked(body, "Update existing card");

  const cardIds = collectCardIds(titleInfo, body, paths);
  const issues: FormIssue[] = [];
  const missing: string[] = [];
  const diffSections: string[] = [];
  let hasHighImpactChange = false;

  const note = (issue: FormIssue) => {
    issues.push(issue);
    if (issue.severity === "error") missing.push(issue.message);
  };

  if (!titleInfo.ok) {
    note({
      code: "title-format",
      severity: "error",
      message: suggestedTitle
        ? `PR title format looks wrong. Try renaming the title to \`${suggestedTitle}\` (copy-paste is fine).`
        : `PR title format looks wrong. ${TITLE_HELP}`,
    });
  }

  if (isMaintenance && paths.length > 0) {
    note({
      code: "maintenance-bulk-data",
      severity: "warn",
      message: `Maintenance PR touching **${paths.length}** card JSON file(s) — card form checks skipped ("Not a card" + non-card title). \`validate\` still gates the data.`,
    });
  }

  if (isCardPr && paths.length > 1) {
    note({
      code: "one-card-per-pr",
      severity: "error",
      message: `This PR changes **${paths.length}** card JSON files (${paths.map((p) => `\`${p}\``).join(", ")}). Please open **one PR per card** so reviewers can check Sources easily.`,
    });
  }

  if (isCardPr) {
    const result = validateCardPr({
      body,
      changedFiles,
      paths,
      titleInfo,
      isNewCard,
      isUpdateCard,
      baseCards,
      prAuthor,
    });
    for (const issue of result.issues) note(issue);
    diffSections.push(...result.diffSections);
    hasHighImpactChange = result.hasHighImpactChange;
  }

  const duplicatePrs = findDuplicatePrs(cardIds, openCardPrs, currentPrNumber);
  if (duplicatePrs.length > 0 && (isNewCard || isCardPr)) {
    for (const dup of duplicatePrs) {
      const who = dup.author ? ` (@${dup.author})` : "";
      // warn, not error: the open-PR list is best-effort (may be stale or
      // empty on API failure), so a possible duplicate should not hard-fail.
      note({
        code: "duplicate-pr",
        severity: "warn",
        message: `Possible **duplicate**: open PR [#${dup.number}](${dup.url}) — “${dup.title.replace(/"/g, "'")}”${who}. Please coordinate there or close this PR instead of adding the same card twice.`,
      });
    }
  }

  const errors: FormIssue[] = [];
  const warnings: FormIssue[] = [];
  for (const i of issues) {
    if (i.severity === "error") errors.push(i);
    else warnings.push(i);
  }

  const classificationLabelsAdd: string[] = [];
  const classificationLabelsRemove: string[] = [];
  for (const r of ["US", "CA", "CN"] as const) {
    applyLabelFlag(
      classificationLabelsAdd,
      classificationLabelsRemove,
      r,
      regions.includes(r),
    );
  }
  applyLabelFlag(
    classificationLabelsAdd,
    classificationLabelsRemove,
    "new-card",
    isNewCard,
  );

  const conventionalType =
    title.trim().match(CONVENTIONAL_TITLE)?.[1]?.toLowerCase() ?? "";
  const isDocsMeta =
    !isCardPr && titleInfo.kind === "meta" && conventionalType === "docs";
  const isFeatureMeta =
    !isCardPr &&
    titleInfo.kind === "meta" &&
    conventionalType !== "" &&
    conventionalType !== "docs";
  applyLabelFlag(
    classificationLabelsAdd,
    classificationLabelsRemove,
    "documentation",
    isDocsMeta,
  );
  applyLabelFlag(
    classificationLabelsAdd,
    classificationLabelsRemove,
    "enhancement",
    isFeatureMeta,
  );

  const completenessLabelsAdd: string[] = [];
  const completenessLabelsRemove: string[] = [];
  const completenessFlags: Array<[string, boolean]> = [
    ["title-needs-fix", !titleInfo.ok],
    ["needs-info", errors.length > 0],
    ["pr-form-incomplete", errors.length > 0],
    ["missing-sources", issues.some((i) => i.code === "sources")],
    ["duplicate", duplicatePrs.length > 0],
    ["high-impact-change", hasHighImpactChange],
    [
      "needs-verification",
      issues.some((i) => i.code === "needs-verification"),
    ],
  ];
  for (const [label, on] of completenessFlags) {
    applyLabelFlag(completenessLabelsAdd, completenessLabelsRemove, label, on);
  }

  const labelsAdd = [
    ...new Set([...classificationLabelsAdd, ...completenessLabelsAdd]),
  ];
  const labelsRemove = [
    ...new Set([
      ...classificationLabelsRemove,
      ...completenessLabelsRemove,
    ]),
  ].filter((l) => !labelsAdd.includes(l));

  const commentMarkdown = renderTriageComment({
    errors,
    warnings,
    titleOk: titleInfo.ok,
    suggestedTitle,
    diffSections,
    prAuthor: process.env.PR_AUTHOR ?? "",
  });

  return {
    titleOk: titleInfo.ok,
    titleKind: titleInfo.kind,
    titleMessage: titleInfo.message,
    suggestedTitle,
    regions,
    isCardPr,
    isNewCard,
    cardIds,
    missing,
    issues,
    duplicatePrs,
    classificationLabelsAdd: [...new Set(classificationLabelsAdd)],
    classificationLabelsRemove: [...new Set(classificationLabelsRemove)].filter(
      (l) => !classificationLabelsAdd.includes(l),
    ),
    completenessLabelsAdd: [...new Set(completenessLabelsAdd)],
    completenessLabelsRemove: [...new Set(completenessLabelsRemove)].filter(
      (l) => !completenessLabelsAdd.includes(l),
    ),
    labelsAdd,
    labelsRemove,
    commentMarkdown,
  };
}
