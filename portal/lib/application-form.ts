// Single source of truth for the Cohort 1 application: the form renders from it,
// the server action validates against it, and the reviewer page prints it.

export type FieldKind = "text" | "long" | "email" | "url" | "number" | "select" | "scale" | "yesno";

export interface Field {
  name: string;
  label: string;
  kind: FieldKind;
  required?: boolean; // default true
  maxChars?: number; // text
  minChars?: number; // text
  maxWords?: number; // long
  options?: readonly string[]; // select
  hint?: string;
  placeholder?: string;
  /** Only shown and required when another field has this value. */
  showIf?: { field: string; equals: string };
}

export interface Section {
  id: string;
  title: string;
  intro?: string;
  fields: Field[];
}

export const GRADES = ["9", "10", "11", "12", "gap year"] as const;
export const AREAS = ["vision", "NLP", "audio", "RL", "science/bio", "other"] as const;
export const RUN_PLACES = ["Colab", "Kaggle", "local GPU", "other"] as const;
export const COMPUTE_HARDWARE = ["T4/L4", "A10G", "A100 40GB", "A100 80GB", "H100", "not sure"] as const;

export const SECTIONS: Section[] = [
  {
    id: "about",
    title: "1. About you",
    fields: [
      { name: "full_name", label: "Full name", kind: "text", maxChars: 120 },
      { name: "email", label: "Email you check daily", kind: "email" },
      { name: "github_username", label: "GitHub username", kind: "text", maxChars: 39 },
      { name: "grade", label: "Grade in fall 2026", kind: "select", options: GRADES },
      { name: "school", label: 'School, or "homeschool"', kind: "text", maxChars: 160 },
      { name: "location", label: "City, state or region, and country", kind: "text", maxChars: 160 },
      { name: "over_18", label: "Are you 18 or older?", kind: "yesno" },
      {
        name: "guardian_email",
        label: "Parent or guardian email",
        kind: "email",
        hint: "Needed before any credits go out, not to review the application.",
        showIf: { field: "over_18", equals: "No" },
      },
      { name: "heard_from", label: "How did you hear about noedu?", kind: "text", required: false, maxChars: 200 },
    ],
  },
  {
    id: "project",
    title: "2. The project",
    fields: [
      { name: "project_title", label: "Project title", kind: "text", minChars: 3, maxChars: 80 },
      { name: "one_sentence", label: "One sentence: what are you training, on what data?", kind: "text", maxChars: 200 },
      { name: "research_question", label: "What question does this answer, and why does it matter?", kind: "long", maxWords: 150 },
      { name: "related_work", label: "What's the closest existing work, and how is yours different?", kind: "long", maxWords: 100 },
      { name: "data_source", label: "Where does your data come from, and is it licensed for this use?", kind: "long", maxWords: 80 },
      { name: "area", label: "Area", kind: "select", options: AREAS },
    ],
  },
  {
    id: "proof",
    title: "3. Proof it runs",
    intro: "Without a working repo the application stops here.",
    fields: [
      { name: "train_script", label: "Path to the training script", kind: "text", maxChars: 200, placeholder: "train.py" },
      { name: "run_command", label: "Command to start a run", kind: "text", maxChars: 300, placeholder: "python train.py --config small.yaml" },
      {
        name: "evidence_url",
        label: "Evidence of a free-tier run: log, screenshot or W&B link",
        kind: "url",
        hint: "A link is fine: a W&B run, a Colab or Kaggle output, a Gist, or a screenshot hosted anywhere public.",
      },
      { name: "run_where", label: "Where did it run?", kind: "select", options: RUN_PLACES },
      { name: "longest_run", label: "Longest run so far: time, epochs, hardware", kind: "text", maxChars: 200 },
      { name: "results", label: "Current results: loss, metric, or validation curve", kind: "long", maxWords: 150 },
      { name: "limiting", label: "What's broken or limiting right now?", kind: "long", maxWords: 100 },
    ],
  },
  {
    id: "compute",
    title: "4. Compute plan",
    fields: [
      { name: "hardware", label: "Hardware you need", kind: "select", options: COMPUTE_HARDWARE },
      { name: "gpu_hours", label: "Estimated GPU-hours for the first milestone", kind: "number" },
      { name: "math", label: "Show your math: batch size, steps, time per step", kind: "long", maxWords: 100 },
      { name: "tranche1_proves", label: "What will tranche 1 ($25 to $50) prove?", kind: "long", maxWords: 80 },
      { name: "full_budget", label: "What will you train once the full budget is unlocked?", kind: "long", maxWords: 80 },
      { name: "free_tier_work", label: "What still runs on the free tier (debugging, eval, preprocessing)?", kind: "long", maxWords: 60 },
      { name: "model_dataset_size", label: "Model size and dataset size", kind: "text", maxChars: 200 },
      { name: "checkpointing", label: "Do you checkpoint, and how often?", kind: "text", maxChars: 200 },
    ],
  },
  {
    id: "builder",
    title: "5. You as a builder",
    fields: [
      { name: "other_work", label: "Link to something else you've built (repo, paper, demo)", kind: "url", required: false },
      {
        name: "pytorch",
        label: "PyTorch comfort",
        kind: "scale",
        hint: "1 = followed a tutorial, 5 = wrote a custom training loop and debugged it",
      },
      { name: "bug_fixed", label: "Describe a bug in this project you fixed yourself", kind: "long", maxWords: 100 },
      { name: "hours_per_week", label: "Hours per week you can give this through Spring 2027", kind: "number" },
      { name: "mentor", label: "Do you have a teacher or mentor on this?", kind: "text", required: false, maxChars: 160, hint: "Optional name." },
      { name: "want_mentor", label: "What would you want from a noedu mentor?", kind: "long", required: false, maxWords: 60 },
    ],
  },
];

export const AGREEMENTS = [
  "I wrote this code, or I clearly credit what I didn't write.",
  'If funded, I will add this line to my paper, repo or write-up: "Compute for this work was supported by Noedu."',
  "If funded, I will publish an open-source repo, a technical write-up or a preprint.",
  "I understand credits come in tranches, and the next one unlocks only after a reviewer signs off.",
  "I understand idle instances shut down automatically and every project has a hard spending cap.",
  "I will never share my sub-account access or credentials with anyone.",
  "My data is legal for me to use for this project.",
  "If I'm under 18, a parent or guardian will confirm by email before any credits are released.",
] as const;

export const FINAL_FIELD: Field = {
  name: "anything_else",
  label: "Anything else reviewers should know?",
  kind: "long",
  required: false,
  maxWords: 100,
};

export const ALL_FIELDS: Field[] = [...SECTIONS.flatMap((s) => s.fields), FINAL_FIELD];

export function countWords(s: string): number {
  const t = s.trim();
  return t === "" ? 0 : t.split(/\s+/).length;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** Validates raw string answers. Returns the cleaned answers or the first error. */
export function validateAnswers(raw: Record<string, string>): { answers: Record<string, string | number> } | { error: string } {
  const out: Record<string, string | number> = {};
  for (const f of ALL_FIELDS) {
    if (f.showIf && raw[f.showIf.field] !== f.showIf.equals) continue;
    const v = (raw[f.name] ?? "").trim();
    const required = f.required !== false;
    if (v === "") {
      if (required) return { error: `${f.label}: this is required.` };
      continue;
    }
    switch (f.kind) {
      case "text":
        if (f.minChars && v.length < f.minChars) return { error: `${f.label}: at least ${f.minChars} characters.` };
        if (f.maxChars && v.length > f.maxChars) return { error: `${f.label}: at most ${f.maxChars} characters.` };
        out[f.name] = v;
        break;
      case "long": {
        const n = countWords(v);
        if (f.maxWords && n > f.maxWords) return { error: `${f.label}: ${n} words, the limit is ${f.maxWords}.` };
        if (v.length > 4000) return { error: `${f.label}: too long.` };
        out[f.name] = v;
        break;
      }
      case "email":
        if (!EMAIL_RE.test(v) || v.length > 254) return { error: `${f.label}: enter a valid email.` };
        out[f.name] = v;
        break;
      case "url":
        if (!isHttpUrl(v) || v.length > 500) return { error: `${f.label}: enter a full link starting with https://.` };
        out[f.name] = v;
        break;
      case "number": {
        const n = Number(v);
        if (!Number.isFinite(n) || n <= 0 || n > 100000) return { error: `${f.label}: enter a positive number.` };
        out[f.name] = n;
        break;
      }
      case "select":
        if (!f.options?.includes(v)) return { error: `${f.label}: choose one of the options.` };
        out[f.name] = v;
        break;
      case "scale": {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 5) return { error: `${f.label}: choose 1 to 5.` };
        out[f.name] = n;
        break;
      }
      case "yesno":
        if (v !== "Yes" && v !== "No") return { error: `${f.label}: choose Yes or No.` };
        out[f.name] = v;
        break;
    }
  }
  return { answers: out };
}
