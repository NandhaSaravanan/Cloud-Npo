"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { DECISIONS } from "@/lib/types";
import { done, fail, optStr, str, type ActionState } from "@/lib/action-state";

const DecisionInput = z.object({
  application_id: z.uuid(),
  decision: z.enum(DECISIONS as [string, ...string[]]),
  reviewer_notes: z.string().max(10000).nullable(),
});

// Writes only reviewer_notes and decision. decision_date is stamped by a trigger,
// and the trigger rejects any other column from a non-admin reviewer.
export async function updateDecision(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getSessionProfile();
  if (!profile || (profile.role !== "reviewer" && profile.role !== "admin")) return fail("Not allowed.");
  const parsed = DecisionInput.safeParse({
    application_id: str(formData, "application_id"),
    decision: str(formData, "decision"),
    reviewer_notes: optStr(formData, "reviewer_notes"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("applications")
    .update({ decision: parsed.data.decision, reviewer_notes: parsed.data.reviewer_notes })
    .eq("id", parsed.data.application_id)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Not assigned to you.");
  revalidatePath(`/review/${parsed.data.application_id}`);
  revalidatePath("/review");
  return done("Saved.");
}

const MilestoneReview = z.object({
  milestone_id: z.uuid(),
  application_id: z.uuid(),
  approved: z.enum(["true", "false"]),
  reviewer_notes: z.string().max(5000).nullable(),
});

export async function reviewMilestone(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getSessionProfile();
  if (!profile || (profile.role !== "reviewer" && profile.role !== "admin")) return fail("Not allowed.");
  const parsed = MilestoneReview.safeParse({
    milestone_id: str(formData, "milestone_id"),
    application_id: str(formData, "application_id"),
    approved: str(formData, "approved"),
    reviewer_notes: optStr(formData, "reviewer_notes"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");

  const supabase = await createClient();
  // reviewed_by / reviewed_at are stamped by the trigger from auth.uid().
  const { data, error } = await supabase
    .from("milestones")
    .update({ approved: parsed.data.approved === "true", reviewer_notes: parsed.data.reviewer_notes })
    .eq("id", parsed.data.milestone_id)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Not allowed.");
  revalidatePath(`/review/${parsed.data.application_id}`);
  return done(parsed.data.approved === "true" ? "Milestone approved." : "Saved.");
}
