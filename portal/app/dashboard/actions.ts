"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { OUTPUT_TYPES } from "@/lib/types";
import { done, fail, optStr, str, type ActionState } from "@/lib/action-state";

const httpUrl = z.url({ protocol: /^https?$/, message: "Enter a full http(s) URL" });

const Milestone = z.object({
  application_id: z.uuid(),
  tranche_id: z.uuid().nullable(),
  submission_url: httpUrl,
  logs_url: httpUrl.nullable(),
  description: z.string().min(1, "Describe what you did").max(5000),
});

export async function submitMilestone(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getSessionProfile();
  if (!profile || profile.role !== "student") return fail("Not allowed.");
  const parsed = Milestone.safeParse({
    application_id: str(formData, "application_id"),
    tranche_id: optStr(formData, "tranche_id"),
    submission_url: str(formData, "submission_url"),
    logs_url: optStr(formData, "logs_url"),
    description: str(formData, "description"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");

  // RLS: only the application owner can insert; trigger forces approved=false etc.
  const supabase = await createClient();
  const { error } = await supabase.from("milestones").insert(parsed.data);
  if (error) return fail(`Could not submit milestone: ${error.message}`);
  revalidatePath("/dashboard");
  return done("Milestone submitted for review.");
}

const OutputInput = z.object({
  application_id: z.uuid(),
  output_type: z.enum(OUTPUT_TYPES as [string, ...string[]]),
  url: httpUrl,
  venue: z.string().max(200).nullable(),
});

export async function submitOutput(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getSessionProfile();
  if (!profile || profile.role !== "student") return fail("Not allowed.");
  const parsed = OutputInput.safeParse({
    application_id: str(formData, "application_id"),
    output_type: str(formData, "output_type"),
    url: str(formData, "url"),
    venue: optStr(formData, "venue"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const supabase = await createClient();
  const { error } = await supabase.from("outputs").insert(parsed.data);
  if (error) return fail(`Could not add output: ${error.message}`);
  revalidatePath("/dashboard");
  return done("Output added.");
}

const ProfileInput = z.object({
  full_name: z.string().min(1).max(200),
  school: z.string().max(200).nullable(),
  country: z.string().max(100).nullable(),
});

export async function updateProfile(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const profile = await getSessionProfile();
  if (!profile) return fail("Not signed in.");
  const parsed = ProfileInput.safeParse({
    full_name: str(formData, "full_name"),
    school: optStr(formData, "school"),
    country: optStr(formData, "country"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const supabase = await createClient();
  // Only these three columns; a DB trigger rejects anything else from a student.
  const { error } = await supabase.from("profiles").update(parsed.data).eq("id", profile.id);
  if (error) return fail(error.message);
  revalidatePath("/dashboard");
  return done("Saved.");
}
