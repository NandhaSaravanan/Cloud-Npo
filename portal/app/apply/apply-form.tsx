"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import { HARDWARE, PREFERRED_PROVIDERS } from "@/lib/types";
import { FormMessage } from "@/components/action-form";
import type { ActionState } from "@/lib/action-state";
import { submitApplication } from "./actions";

const MAX_BYTES = 5 * 1024 * 1024;

async function looksLikePdf(file: File): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  return String.fromCharCode(...head) === "%PDF-";
}

export function ApplyForm({ userId, repo }: { userId: string; repo: string }) {
  const [state, formAction] = useActionState<ActionState, FormData>(submitApplication, null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setUploadError(null);
    const form = e.currentTarget;
    const file = fileRef.current?.files?.[0];
    if (!file) return setUploadError("Attach your proposal PDF.");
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
      formAction(fd);
    });
  }

  return (
    <form onSubmit={onSubmit} className="max-w-xl space-y-5">
      <input type="hidden" name="repo_full_name" value={repo} />
      <div>
        <span className="label">Repository</span>
        <p className="num border border-line px-2.5 py-1.5 text-sm">{repo}</p>
      </div>
      <div>
        <label className="label" htmlFor="project_title">Project title</label>
        <input id="project_title" name="project_title" required minLength={3} maxLength={200} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="proposal">One-page proposal (PDF, max 5 MB)</label>
        <input id="proposal" name="proposal" ref={fileRef} type="file" accept="application/pdf" required className="field file:mr-3 file:border-0 file:bg-line file:px-2 file:py-1 file:text-ink" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="estimated_gpu_hours">Estimated GPU hours</label>
          <input id="estimated_gpu_hours" name="estimated_gpu_hours" type="number" min="1" max="100000" step="0.5" required className="field num" />
        </div>
        <div>
          <label className="label" htmlFor="target_hardware">Target hardware</label>
          <select id="target_hardware" name="target_hardware" required className="field">
            {HARDWARE.map((h) => (
              <option key={h} value={h}>{h}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="preferred_provider">Preferred provider</label>
          <select id="preferred_provider" name="preferred_provider" required className="field" defaultValue="no preference">
            {PREFERRED_PROVIDERS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>
      {uploadError ? <p role="alert" className="text-sm text-danger">{uploadError}</p> : null}
      <FormMessage state={state} />
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? "Submitting..." : "Submit application"}
      </button>
      <p className="text-xs text-muted">
        After you submit, an automated check reads your repository through the GitHub API. A human reviewer makes the decision.
      </p>
    </form>
  );
}
