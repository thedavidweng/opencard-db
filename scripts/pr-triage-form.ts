import {
  compareIsoDates,
  diffCardFields,
  highImpactChanges,
  renderDiffTable,
  type BaseCardSnapshot,
} from "./pr-triage-diff.ts";

export type OpenPrHint = {
  number: number;
  title: string;
  url: string;
  author?: string;
};


export type FormIssue = {
  code: string;
  severity: "error" | "warn";
  /** Markdown-friendly beginner guidance (one bullet). */
  message: string;
};

export const MAINTAINERS = ["thedavidweng"] as const;

export function isMaintainer(author: string | null | undefined): boolean {
  if (!author) return false;
  const a = author.replace(/^@/, "").trim().toLowerCase();
  return (MAINTAINERS as readonly string[]).includes(a);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type TitleKind = "add-card" | "update-card" | "meta" | "invalid";

const CARD_TITLE =
  /^card\((add|update)\):\s*([a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*)$/i;
const CARD_TITLE_LEGACY =
  /^(Add|Update) card:\s*([a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*)$/;

const CONVENTIONAL_TYPES =
  "feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert";
export const CONVENTIONAL_TITLE = new RegExp(
  String.raw`^(${CONVENTIONAL_TYPES})(\([a-z0-9][a-z0-9._/-]*\))?(!)?:\s\S.+`,
  "i",
);

export const TITLE_HELP =
  "One Conventional Commits system for every PR: " +
  "cards use `card(add): us-my-card` / `card(update): us-my-card`; " +
  "everything else uses `feat:` / `fix:` / `docs:` / `ci:` / … " +
  "(optional scope, e.g. `feat(pr-checks): …`).";

export function formatCardTitle(
  kind: "add" | "update",
  cardId: string,
): string {
  return `card(${kind}): ${cardId}`;
}

export function parseCardTitle(title: string): {
  kind: "add-card" | "update-card";
  cardId: string;
  legacy: boolean;
} | null {
  const t = title.trim();
  const modern = t.match(CARD_TITLE);
  if (modern) {
    return {
      kind: modern[1].toLowerCase() === "add" ? "add-card" : "update-card",
      cardId: modern[2].toLowerCase(),
      legacy: false,
    };
  }
  const legacy = t.match(CARD_TITLE_LEGACY);
  if (legacy) {
    return {
      kind: legacy[1] === "Add" ? "add-card" : "update-card",
      cardId: legacy[2].toLowerCase(),
      legacy: true,
    };
  }
  return null;
}
const CARD_ID_RE = /^[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

const PLACEHOLDER_RE =
  /example|your-card|your_|placeholder|todo|tbd|xxxx|https:\/\/www\.example/i;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const fieldRegexCache = new Map<string, RegExp>();
const checkboxRegexCache = new Map<string, RegExp>();

export function field(body: string, label: string): string | null {
  let re = fieldRegexCache.get(label);
  if (!re) {
    re = new RegExp(
      String.raw`\*\*${escapeRegExp(label)}:\*\*[ \t]*(?:` +
        String.raw`\`([^\`\n]*)\`|([^\n]*))`,
      "i",
    );
    fieldRegexCache.set(label, re);
  }
  const m = body.match(re);
  if (!m) return null;
  const raw = (m[1] ?? m[2] ?? "").trim();
  const cleaned = raw.replace(/<!--[\s\S]*$/, "").trim();
  if (
    !cleaned ||
    cleaned === "_" ||
    cleaned === "-" ||
    cleaned === "_(leave empty)_"
  ) {
    return "";
  }
  return cleaned;
}

export function checkboxChecked(body: string, text: string): boolean {
  let re = checkboxRegexCache.get(text);
  if (!re) {
    re = new RegExp(
      String.raw`- \[x\]\s*.*${escapeRegExp(text)}`,
      "i",
    );
    checkboxRegexCache.set(text, re);
  }
  return re.test(body);
}

export function detectRegions(changedFiles: string[]): Array<"US" | "CA" | "CN"> {
  const set = new Set<"US" | "CA" | "CN">();
  for (const f of changedFiles) {
    if (f.startsWith("data/us/") || f.startsWith("images/us-")) set.add("US");
    if (f.startsWith("data/ca/") || f.startsWith("images/ca-")) set.add("CA");
    if (f.startsWith("data/cn/") || f.startsWith("images/cn-")) set.add("CN");
  }
  return [...set];
}

export function parseTitle(title: string): {
  ok: boolean;
  kind: TitleKind;
  message: string;
  cardId: string | null;
} {
  const t = title.trim();
  const card = parseCardTitle(t);
  if (card) {
    return {
      ok: true,
      kind: card.kind,
      message: card.legacy
        ? "Title matches legacy card format (prefer `card(add|update): …`)."
        : "Title matches Conventional Commits card format.",
      cardId: card.cardId,
    };
  }
  if (/^card(\b|\()/i.test(t)) {
    return {
      ok: false,
      kind: "invalid",
      message:
        "Card titles must be `card(add): us-my-card` or `card(update): us-my-card` (Conventional Commits type `card` + scope).",
      cardId: null,
    };
  }
  if (CONVENTIONAL_TITLE.test(t)) {
    return {
      ok: true,
      kind: "meta",
      message: "Title matches Conventional Commits (non-card).",
      cardId: null,
    };
  }
  return {
    ok: false,
    kind: "invalid",
    message: TITLE_HELP,
    cardId: null,
  };
}

export function suggestTitle(
  changedFiles: string[],
  body: string,
): string | null {
  const kind: "add" | "update" = checkboxChecked(body, "Update existing card")
    ? "update"
    : "add";
  const fromField = field(body, "Card ID");
  if (fromField && !PLACEHOLDER_RE.test(fromField) && CARD_ID_RE.test(fromField)) {
    return formatCardTitle(kind, fromField);
  }
  for (const f of changedFiles) {
    const m = f.match(/^data\/([a-z]{2})\/([a-z0-9-]+)\.json$/);
    if (m) return formatCardTitle(kind, `${m[1]}-${m[2]}`);
  }
  return null;
}

export function isPlaceholder(value: string | null): boolean {
  if (value == null) return true;
  if (value === "") return true;
  if (value.toLowerCase() === "unknown") return false;
  return PLACEHOLDER_RE.test(value);
}

export function dataCardPaths(changedFiles: string[]): string[] {
  return changedFiles.filter((f) =>
    /^data\/[a-z]{2}\/[a-z0-9-]+\.json$/.test(f),
  );
}

export function cardIdFromDataPath(path: string): string | null {
  const m = path.match(/^data\/([a-z]{2})\/([a-z0-9-]+)\.json$/);
  return m ? `${m[1]}-${m[2]}` : null;
}

export function findDuplicatePrs(
  cardIds: string[],
  openPrs: OpenPrHint[],
  currentPrNumber?: number,
): OpenPrHint[] {
  if (cardIds.length === 0) return [];
  const ids = new Set(cardIds.map((id) => id.toLowerCase()));
  const out: OpenPrHint[] = [];
  const seen = new Set<number>();
  for (const pr of openPrs) {
    if (currentPrNumber != null && pr.number === currentPrNumber) continue;
    if (seen.has(pr.number)) continue;
    const parsed = parseCardTitle(pr.title);
    const titleId = parsed?.cardId;
    const hit = titleId != null && ids.has(titleId);
    if (hit) {
      seen.add(pr.number);
      out.push(pr);
    }
  }
  return out;
}

export type ValidateCardPrInput = {
  body: string;
  changedFiles: string[];
  paths: string[];
  titleInfo: ReturnType<typeof parseTitle>;
  isNewCard: boolean;
  isUpdateCard: boolean;
  baseCards: Record<string, BaseCardSnapshot>;
  prAuthor: string;
};

export type ValidateCardPrResult = {
  issues: FormIssue[];
  diffSections: string[];
  hasHighImpactChange: boolean;
};

export function validateCardPr(input: ValidateCardPrInput): ValidateCardPrResult {
  const {
    body,
    changedFiles,
    paths,
    titleInfo,
    isNewCard,
    isUpdateCard,
    baseCards,
    prAuthor,
  } = input;
  const issues: FormIssue[] = [];
  const diffSections: string[] = [];
  let hasHighImpactChange = false;

    const cardId = field(body, "Card ID");
    const product = field(body, "Product page");
    const terms = field(body, "Terms / benefits page");
    const verified = field(body, "Last verified (YYYY-MM-DD)");
    const imageUrl = field(body, "Image URL");
    const localPath = field(body, "Local path after upload");
    const noImage = checkboxChecked(body, "No image yet");
    const optOfficial =
      checkboxChecked(body, "A. Official issuer image URL") ||
      checkboxChecked(body, "A. Official image URL");
    const optApplePay = checkboxChecked(body, "B. Apple Pay extract");
    const optOtherUpload =
      checkboxChecked(body, "C. Other local upload") ||
      checkboxChecked(body, "B. Upload a local file");

    if (isPlaceholder(cardId)) {
      issues.push({
        code: "card-id",
        severity: "error",
        message:
          "Fill in **Card ID** (for example `us-chase-sapphire-preferred`). Keep the backticks. Don’t leave the template example value.",
      });
    } else if (cardId && !CARD_ID_RE.test(cardId)) {
      issues.push({
        code: "card-id-format",
        severity: "error",
        message: `**Card ID** \`${cardId}\` should look like \`us-my-card\` (lowercase country + slug).`,
      });
    }

    if (
      titleInfo.cardId &&
      cardId &&
      !isPlaceholder(cardId) &&
      titleInfo.cardId !== cardId
    ) {
      issues.push({
        code: "card-id-mismatch-title",
        severity: "error",
        message: `Title says \`${titleInfo.cardId}\` but the form **Card ID** is \`${cardId}\`. Make them the same.`,
      });
    }
    for (const p of paths) {
      const pathId = cardIdFromDataPath(p);
      if (pathId && cardId && !isPlaceholder(cardId) && pathId !== cardId) {
        issues.push({
          code: "card-id-mismatch-path",
          severity: "error",
          message: `File \`${p}\` implies id \`${pathId}\`, but the form **Card ID** is \`${cardId}\`. Rename the file or fix the form so they match (\`data/{country}/{slug}.json\` ↔ \`{country}-{slug}\`).`,
        });
      }
      if (pathId && titleInfo.cardId && pathId !== titleInfo.cardId) {
        issues.push({
          code: "card-id-mismatch-title-path",
          severity: "error",
          message: `Title says \`${titleInfo.cardId}\` but the JSON path is \`${p}\` (id \`${pathId}\`). Align title, file path, and Card ID.`,
        });
      }
    }

    if (isPlaceholder(product) && isPlaceholder(terms)) {
      issues.push({
        code: "sources",
        severity: "error",
        message:
          "Add at least one **official** URL under **Product page** or **Terms / benefits page** (the bank’s own site — not a blog or the example-bank.com placeholder).",
      });
    }

    if (
      !verified ||
      isPlaceholder(verified) ||
      verified === "YYYY-MM-DD" ||
      !DATE_RE.test(verified)
    ) {
      issues.push({
        code: "last-verified",
        severity: "error",
        message:
          "Set **Last verified (YYYY-MM-DD)** to the date you checked the official pages (today is fine), like `2026-07-24`. Don’t leave `YYYY-MM-DD`.",
      });
    }

    const hasImageFile = changedFiles.some((f) =>
      /^images\/.+\.(png|jpe?g|gif|webp)$/i.test(f),
    );
    const localUploadOk =
      hasImageFile || (localPath != null && !isPlaceholder(localPath));
    const hasImage =
      noImage ||
      (optOfficial && imageUrl != null && !isPlaceholder(imageUrl)) ||
      (optApplePay && localUploadOk) ||
      (optOtherUpload && localUploadOk) ||
      (imageUrl != null && !isPlaceholder(imageUrl)) ||
      hasImageFile;
    if (!hasImage) {
      issues.push({
        code: "image",
        severity: "error",
        message:
          "Pick a card image option: **A** official URL, **B** Apple Pay extract, **C** other upload, or check **D. No image yet** if you’ll add art later.",
      });
    }

    if (paths.length === 0 && isNewCard) {
      issues.push({
        code: "missing-json",
        severity: "error",
        message:
          "Add a JSON file under `data/us/`, `data/ca/`, or `data/cn/` (copy `templates/card.template.json` and rename it). New-card PRs need that file.",
      });
    }

    // Add vs Update vs what exists on the base branch
    for (const p of paths) {
      const base = baseCards[p];
      if (!base) continue;
      const pathId = cardIdFromDataPath(p) ?? p;
      if (isNewCard && base.exists) {
        issues.push({
          code: "already-exists",
          severity: "error",
          message: `Card \`${pathId}\` **already exists** on the base branch (\`${p}\`). This should be an **update** PR — change the title to \`${formatCardTitle("update", pathId)}\` and check **Update existing card** instead of opening a second add.`,
        });
      }
      if (isUpdateCard && !isNewCard && !base.exists) {
        issues.push({
          code: "does-not-exist",
          severity: "error",
          message: `Card \`${pathId}\` is **not** on the base branch yet (\`${p}\` is new). Use title \`${formatCardTitle("add", pathId)}\` and check **New card**.`,
        });
      }

      if (
        (isUpdateCard || (base.exists && !isNewCard)) &&
        base.exists &&
        verified &&
        DATE_RE.test(verified) &&
        base.last_verified &&
        DATE_RE.test(base.last_verified)
      ) {
        const cmp = compareIsoDates(verified, base.last_verified);
        if (cmp < 0) {
          issues.push({
            code: "last-verified-older",
            severity: "error",
            message: `**Last verified** in the form is \`${verified}\`, but the card on the base branch already has \`${base.last_verified}\`. Use a date **on or after** \`${base.last_verified}\` (usually today’s date when you re-checked the bank site).`,
          });
        } else if (cmp === 0) {
          issues.push({
            code: "last-verified-unchanged",
            severity: "warn",
            message: `**Last verified** \`${verified}\` matches the base branch — fine for a same-day correction; bump it if you re-checked the official Sources on a later day.`,
          });
        }
      }
    }

    // Field-level diff + high-impact flags for card(update)s (anti-vandalism).
    for (const p of paths) {
      const snap = baseCards[p];
      if (!snap || !snap.exists || !snap.base || !snap.head) continue;
      const pathId = cardIdFromDataPath(p) ?? p;
      const rows = diffCardFields(snap.base, snap.head);
      const table = renderDiffTable(rows);
      const highImpact = highImpactChanges(pathId, snap.base, snap.head);
      for (const hi of highImpact) {
        issues.push(hi);
        hasHighImpactChange = true;
      }
      if (table) {
        const parts = [`**Key field changes — \`${pathId}\`**`, "", table];
        if (highImpact.length > 0) {
          parts.push("");
          parts.push(
            "> [!WARNING]",
            "> High-impact fields changed. A reviewer must confirm each new value against the cited **official** page before merging (see [REVIEWING.md](docs/REVIEWING.md)).",
          );
        }
        diffSections.push(parts.join("\n"));
      }
    }

    // External contributors' identity claims are not machine-verifiable.
    if (!isMaintainer(prAuthor)) {
      issues.push({
        code: "needs-verification",
        severity: "warn",
        message: isNewCard
          ? "New card from an external contributor: a reviewer must verify the identity fields (**name**, **issuer/issuer_id**, **network**, **annual_fee**) against the cited official page before merging — green CI means well-formed, not verified."
          : "Card update from an external contributor: a reviewer must confirm the changed values against the cited official page before merging — green CI means well-formed, not verified.",
      });
    }

    if (
      isUpdateCard &&
      verified &&
      DATE_RE.test(verified) &&
      paths.length === 0
    ) {
      issues.push({
        code: "update-missing-json",
        severity: "warn",
        message:
          "This looks like an **Update** PR but no `data/{country}/{slug}.json` file changed. Make sure you edited the existing card JSON (not only the PR form).",
      });
    }

    if (isNewCard && isUpdateCard && titleInfo.kind === "invalid") {
      issues.push({
        code: "add-and-update-checked",
        severity: "warn",
        message:
          "Both **New card** and **Update existing card** are checked. Pick one so Labels and reviewers know which workflow to use.",
      });
    }


  return { issues, diffSections, hasHighImpactChange };
}
