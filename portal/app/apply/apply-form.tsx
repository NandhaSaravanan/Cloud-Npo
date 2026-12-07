"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { AGREEMENTS, FINAL_FIELD, SECTIONS, countWords, type Field } from "@/lib/application-form";
import { FormMessage } from "@/components/action-form";
import type { ActionState } from "@/lib/action-state";
import { submitApplication } from "./actions";

const MAX_BYTES = 5 * 1024 * 1024;

async function looksLikePdf(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  return String.fromCharCode(...head) === "%PDF-";
}

function Question({
  f,
  defaultValue,
  readOnly,
  values,
  setValue,
}: {
  f: Field;
  defaultValue?: string;
  readOnly?: boolean;
  values: Record<string, string>;
  setValue: (name: string, v: string) => void;
}) {
  if (f.showIf && values[f.showIf.field] !== f.showIf.equals) return null;
  const required = f.required !== false;
  const id = `q_${f.name}`;
  const value = values[f.name] ?? defaultValue ?? "";
  const label = (
    <label className="label" htmlFor={id}>
      {f.label}
      {required ? null : <span className="text-muted"> (optional)</span>}
    </label>
  );
  const hint = f.hint ? <p className="mt-1 text-xs text-muted">{f.hint}</p> : null;
  const common = {
    id,
    name: f.name,
    required,
    value,
    readOnly,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setValue(f.name, e.target.value),
  };

  if (f.kind === "yesno" || f.kind === "scale") {
    const opts = f.kind === "yesno" ? ["Yes", "No"] : ["1", "2", "3", "4", "5"];
    return (
      <fieldset>
        <legend className="label">{f.label}</legend>
        <div className="flex gap-4">
          {opts.map((o) => (
            <label key={o} className="flex items-center gap-1.5 text-sm">
              <input className="accent-[#4ade80]" type="radio" name={f.name} value={o} required={required} checked={value === o} onChange={() => setValue(f.name, o)} />
              {o}
            </label>
          ))}
        </div>
        {hint}
      </fieldset>
    );
  }
  if (f.kind === "select") {
    return (
      <div>
        {label}
        <select {...common} className="field">
          <option value="" disabled>Choose one</option>
          {f.options!.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
        {hint}
      </div>
    );
  }
  if (f.kind === "long") {
    const n = countWords(value);
    return (
      <div>
        {label}
        <textarea {...common} rows={4} className="field" />
        <p className={`num mt-1 text-xs ${n > f.maxWords! ? "text-danger" : "text-muted"}`}>
          {n} / {f.maxWords} words
        </p>
        {hint}
      </div>
    );
  }
  const type = f.kind === "text" ? "text" : f.kind;
  return (
    <div>
      {label}
      <input
        {...common}
        type={type}
        minLength={f.minChars}
        maxLength={f.maxChars}
        min={f.kind === "number" ? 0.5 : undefined}
        step={f.kind === "number" ? "0.5" : undefined}
        placeholder={f.placeholder}
        className={`field ${f.kind === "number" ? "num" : ""}`}
      />
      {hint}
    </div>
  );
}

export function ApplyForm({
  userId,
  repo,
  defaults,
}: {
  userId: string;
  repo: string;
  defaults: { full_name: string; email: string; github_username: string; school: string; location: string };
}) {
  const [state, formAction] = useActionState<ActionState, FormData>(submitApplication, null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState<Record<string, string>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const setValue = (name: string, v: string) => setValues((p) => ({ ...p, [name]: v }));
  const d = defaults as Record<string, string>;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setUploadError(null);
    const form = e.currentTarget;
    const file = fileRef.current?.files?.[0];
    if (!file) return setUploadError("Attach your one-page proposal PDF (section 2).");
    if (file.size > MAX_BYTES) return setUploadError("The PDF must be 5 MB or smaller.");
    if (file.type !== "application/pdf" || !(await looksLikePdf(file))) return setUploadError("The proposal must be a PDF.");

    startTransition(async () => {
      const supabase = createClient();
      const path = `${userId}/${crypto.randomUUID()}.pdf`;
      const { error } = await supabase.storage
        .from("proposals")
        .upload(path, file, { contentType: "application/pdf", upsert: false });
      if (error) {
        setUploadError(`Upload failed: ${error.message}`);
        return;
      }
      const fd = new FormData(form);
      fd.delete("proposal");
      fd.set("proposal_path", path);
      // After an await the outer transition is gone, so start a new one for the action.
      startTransition(() => formAction(fd));
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-14">
      <div className="panel p-5 text-sm">
        <p className="mb-2 font-semibold">Have these ready (about 20 minutes)</p>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>A public GitHub repo with the training loop</li>
          <li>A one-page proposal as a PDF</li>
          <li>A link to a screenshot or log of a free-tier run (Colab or Kaggle)</li>
          <li>A parent or guardian's email if you are under 18</li>
        </ul>
      </div>

      <input type="hidden" name="repo_full_name" value={repo} />

      {SECTIONS.map((s) => (
        <section key={s.id} className="space-y-6">
          <div className="border-b border-line pb-3">
            <h2 className="text-lg font-medium lowercase tracking-[-0.02em]">{s.title}</h2>
            {s.intro ? <p className="text-sm text-muted">{s.intro}</p> : null}
          </div>

          {s.id === "proof" ? (
            <div>
              <span className="label">Public GitHub repo</span>
              <p className="num border border-line-strong bg-ground px-3.5 py-3.5 text-sm">https://github.com/{repo}</p>
            </div>
          ) : null}

          {s.fields.map((f) => (
            <div key={f.name} className="space-y-5">
              <Question
                f={f}
                defaultValue={d[f.name]}
                readOnly={f.name === "github_username"}
                values={values}
                setValue={setValue}
              />
              {f.name === "area" ? (
                <div>
                  <label className="label" htmlFor="proposal">One-page research proposal (PDF, max 5 MB)</label>
                  <input id="proposal" name="proposal" ref={fileRef} type="file" accept="application/pdf" required className="field file:mr-3 file:mr-3 file:rounded-[6px] file:border-0 file:bg-line-strong file:px-2.5 file:py-1 file:text-ink" />
                </div>
              ) : null}
            </div>
          ))}
        </section>
      ))}

      <section className="space-y-4">
        <div className="border-b border-line pb-3">
          <h2 className="text-lg font-medium lowercase tracking-[-0.02em]">6. Agreements</h2>
          <p className="text-sm text-muted">All of these are required to submit.</p>
        </div>
        {AGREEMENTS.map((a, i) => (
          <label key={i} className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" name={`agree_${i}`} required className="mt-1 accent-[#4ade80]" />
            <span>{a}</span>
          </label>
        ))}
        <Question f={FINAL_FIELD} values={values} setValue={setValue} />
      </section>

      {uploadError ? <p role="alert" className="text-sm text-danger">{uploadError}</p> : null}
      <FormMessage state={state} />
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? "Submitting..." : "Submit application"}
      </button>
      <p className="text-xs text-muted">
        After you submit, an automated check reads your repository through the GitHub API. Two human reviewers make the decision.
      </p>
    </form>
  );
}
