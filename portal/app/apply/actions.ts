"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { getGithubToken, getRepo } from "@/lib/github";
import { evaluateApplication } from "@/lib/eval";
import { sendApplicationConfirmation } from "@/lib/email";
import { AGREEMENTS, ALL_FIELDS, validateAnswers } from "@/lib/application-form";
import { fail, str, type ActionState } from "@/lib/action-state";

export async function submitApplication(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getSessionProfile();
  if (!profile) return fail("Your session expired. Log in again.");
  if (profile.role !== "student") return fail("Only student accounts can apply.");
  if (!profile.github_username) return fail("Link your GitHub account first.");

  const repoFullName = str(formData, "repo_full_name");
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repoFullName)) return fail("Pick a repository on the GitHub page first");
  const proposalPath = str(formData, "proposal_path");

  for (let i = 0; i < AGREEMENTS.length; i++) {
    if (formData.get(`agree_${i}`) !== "on") return fail("Tick every box in the agreements section to submit.");
  }

  const raw: Record<string, string> = {};
  for (const f of ALL_FIELDS) raw[f.name] = str(formData, f.name);
  raw.github_username = profile.github_username;
  const checked = validateAnswers(raw);
  if ("error" in checked) return fail(checked.error);
  const answers: Record<string, string | number> = { ...checked.answers, agreements_accepted_at: new Date().toISOString() };
  const input = {
    project_title: String(answers.project_title),
    repo_full_name: repoFullName,
    proposal_path: proposalPath,
    estimated_gpu_hours: Number(answers.gpu_hours),
    target_hardware: String(answers.hardware),
  };

  // The proposal must be a file this user uploaded to their own folder.
  const pathRe = new RegExp(`^${profile.id}/[0-9a-f-]{36}\\.pdf$`);
  if (!pathRe.test(input.proposal_path)) return fail("Upload your proposal PDF.");

  const supabase = await createClient();
  const fileName = input.proposal_path.split("/")[1];
  const { data: objects, error: listErr } = await supabase.storage
    .from("proposals")
    .list(profile.id, { search: fileName, limit: 1 });
  if (listErr || !objects?.some((o) => o.name === fileName)) return fail("The proposal upload was not found. Upload it again.");

  // The repo must be public and owned by the linked GitHub account.
  try {
    const token = await getGithubToken(profile.id);
    const repo = await getRepo(input.repo_full_name, token);
    if (repo.private) return fail("The repository must be public.");
    if (repo.owner.login.toLowerCase() !== profile.github_username.toLowerCase()) {
      return fail(`The repository must belong to @${profile.github_username}.`);
    }
    input.repo_full_name = repo.full_name;
  } catch {
    return fail("Could not find that repository on GitHub.");
  }

  const { data: cohort } = await supabase
    .from("cohorts")
    .select("id")
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!cohort) return fail("Applications are closed: there is no open cohort.");

  // decision / reviewer / evaluation columns are forced by a DB trigger regardless of what is sent.
  const { data: inserted, error } = await supabase
    .from("applications")
    .insert({
      student_id: profile.id,
      cohort_id: cohort.id,
      project_title: input.project_title,
      repo_full_name: input.repo_full_name,
      repo_url: `https://github.com/${input.repo_full_name}`,
      proposal_path: input.proposal_path,
      estimated_gpu_hours: input.estimated_gpu_hours,
      target_hardware: input.target_hardware,
      preferred_provider: "no preference",
      answers,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return fail("You have already applied to this cohort.");
    return fail(`Could not submit: ${error.message}`);
  }

  // Evaluate after the response is sent (service role, inside lib/eval).
  const id = inserted.id as string;
  after(async () => {
    await Promise.allSettled([
      evaluateApplication(id),
      sendApplicationConfirmation({ to: String(answers.email), name: String(answers.full_name), projectTitle: input.project_title }),
    ]);
  });

  redirect("/dashboard?submitted=1");
}
