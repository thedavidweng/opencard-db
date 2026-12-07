import type { FormIssue } from "./pr-triage-form.ts";

/** Append `label` to add or remove depending on `on`. */
export function applyLabelFlag(
  add: string[],
  remove: string[],
  label: string,
  on: boolean,
): void {
  if (on) add.push(label);
  else remove.push(label);
}

export type RenderTriageCommentInput = {
  errors: FormIssue[];
  warnings: FormIssue[];
  titleOk: boolean;
  suggestedTitle: string | null;
  diffSections: string[];
  prAuthor: string;
};

export function renderTriageComment(input: RenderTriageCommentInput): string {
  const { errors, warnings, titleOk, suggestedTitle, diffSections } = input;
  const lines: string[] = [];
  lines.push("<!-- opencard-form-check -->");
  if (errors.length === 0 && titleOk) {
    lines.push("### PR Form check passed");
    lines.push("");
    lines.push("> [!TIP]");
    lines.push(
      "> Form looks complete enough for review. Thanks! Maintainers may still ask follow-ups.",
    );
    if (warnings.length > 0) {
      lines.push("");
      lines.push("**Friendly tips (not blocking):**");
      for (const w of warnings) lines.push(`- ${w.message}`);
    }
  } else {
    lines.push("### PR Form check failed");
    lines.push("");
    const author = input.prAuthor.replace(/^@/, "").trim();
    if (author) {
      lines.push(`@${author} thanks for the pull request.`);
      lines.push("");
    }
    lines.push(
      "The **Form check** job failed so maintainers don’t have to repeat the same review notes. Please fix the items below **on this PR** (edit the title/body or push a commit) — do **not** open a new PR.",
    );
    lines.push("");
    lines.push("**What to fix:**");
    for (const e of errors) lines.push(`1. ${e.message}`);
    if (warnings.length > 0) {
      lines.push("");
      lines.push("**Also good to know:**");
      for (const w of warnings) lines.push(`- ${w.message}`);
    }
    lines.push("");
    lines.push(
      "After you fix things, this comment updates automatically. The **Labels** check only classifies the PR (`new-card` / `US` / …) and stays green even when the form needs work.",
    );
  }
  if (diffSections.length > 0) {
    lines.push("");
    lines.push("### Card update — key field changes");
    lines.push("");
    lines.push(
      "Machine-gathered diff of watched fields (old → new). CI checks the **form**, not the **truth** — a reviewer must confirm each value against the cited official page before merging.",
    );
    for (const section of diffSections) {
      lines.push("");
      lines.push(section);
    }
  }

  lines.push("");
  lines.push("<details><summary>Beginner cheat-sheet</summary>");
  lines.push("");
  lines.push(
    "- **Cards:** `card(add): us-my-card` or `card(update): us-my-card`",
  );
  lines.push(
    "- **Everything else:** `feat: …` / `fix(scope): …` / `docs: …` / `ci: …` / `chore: …` / …",
  );
  lines.push("- One card per PR; id = `{country}-{slug}` matching `data/{country}/{slug}.json`");
  lines.push("- Official Sources required; `last_verified` = the day you checked");
  lines.push(
    "- Updates must bump `last_verified` to a **newer** date than the version already on main",
  );
  lines.push(
    "- If another open PR already adds the same card, collaborate there instead of duplicating",
  );
  lines.push(
    "- Images: official URL, Apple Pay `@2x` extract → lossless WebP, or “No image yet”",
  );
  lines.push(
    "- **Reviewers:** green CI = well-formed, **not** verified — see [REVIEWING.md](docs/REVIEWING.md) for what the machine checks vs what a human must confirm",
  );
  if (suggestedTitle) {
    lines.push(`- Suggested title: \`${suggestedTitle}\``);
  }
  lines.push("");
  lines.push("</details>");

  return lines.join("\n");
}
