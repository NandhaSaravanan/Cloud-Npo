"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionProfile } from "@/lib/auth";
import { evaluateApplication } from "@/lib/eval";
import { DEFAULT_TRANCHE_AMOUNTS, TRANCHE_PROVIDERS } from "@/lib/types";
import { done, fail, optStr, str, type ActionState } from "@/lib/action-state";

// Every admin action re-checks the role for a clear error message; RLS
// (is_admin() policies) and triggers enforce it regardless.
async function requireAdmin() {
  const profile = await getSessionProfile();
  if (!profile || profile.role !== "admin") return null;
  return profile;
}

function errMsg(e: { message: string } | null): ActionState {
  return fail(e?.message ?? "Failed");
}

export async function assignReviewer(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await requireAdmin())) return fail("Admins only.");
  const id = z.uuid().safeParse(str(formData, "application_id"));
  const reviewer = optStr(formData, "reviewer_id");
  if (!id.success || (reviewer && !z.uuid().safeParse(reviewer).success)) return fail("Invalid input");
  const supabase = await createClient();
  const { error } = await supabase.from("applications").update({ reviewer_id: reviewer }).eq("id", id.data);
  if (error) return errMsg(error);
  revalidatePath("/admin");
  return done("Assigned.");
}

export async function rerunEvaluation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await requireAdmin())) return fail("Admins only.");
  const id = z.uuid().safeParse(str(formData, "application_id"));
  if (!id.success) return fail("Invalid input");
  after(() => evaluateApplication(id.data));
  return done("Evaluation queued.");
}

export async function setRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  if (!me) return fail("Admins only.");
  const id = z.uuid().safeParse(str(formData, "user_id"));
  const role = z.enum(["student", "reviewer", "admin"]).safeParse(str(formData, "role"));
  if (!id.success || !role.success) return fail("Invalid input");
  if (id.data === me.id && role.data !== "admin") return fail("You cannot remove your own admin role.");
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ role: role.data }).eq("id", id.data);
  if (error) return errMsg(error);
  revalidatePath("/admin/students");
  return done("Role updated.");
}

const TrancheInput = z.object({
  application_id: z.uuid(),
  tranche_number: z.coerce.number().int().min(1).max(3),
  provider: z.enum(TRANCHE_PROVIDERS),
  provider_account_ref: z.string().max(200).nullable(),
  amount_allocated: z.coerce.number().min(0).max(1_000_000).optional(),
});

export async function createTranche(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await requireAdmin())) return fail("Admins only.");
  const amount = str(formData, "amount_allocated");
  const parsed = TrancheInput.safeParse({
    application_id: str(formData, "application_id"),
    tranche_number: str(formData, "tranche_number"),
    provider: str(formData, "provider"),
    provider_account_ref: optStr(formData, "provider_account_ref"),
    amount_allocated: amount === "" ? undefined : amount,
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const n = parsed.data.tranche_number as 1 | 2 | 3;
  const supabase = await createClient();
  const { error } = await supabase.from("tranches").insert({
    ...parsed.data,
    amount_allocated: parsed.data.amount_allocated ?? DEFAULT_TRANCHE_AMOUNTS[n],
    status: "pending",
  });
  if (error) return fail(error.code === "23505" ? "That tranche already exists for this application." : error.message);
  revalidatePath("/admin/tranches");
  return done("Tranche created (pending).");
}

export async function setTrancheStatus(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await requireAdmin())) return fail("Admins only.");
  const id = z.uuid().safeParse(str(formData, "tranche_id"));
  const status = z.enum(["pending", "active", "exhausted", "revoked"]).safeParse(str(formData, "status"));
  if (!id.success || !status.success) return fail("Invalid input");
  const supabase = await createClient();
  // approved_by / approved_at and the audit row are written by triggers.
  const { error } = await supabase.from("tranches").update({ status: status.data }).eq("id", id.data);
  if (error) return errMsg(error);
  revalidatePath("/admin/tranches");
  return done(status.data === "active" ? "Tranche approved." : "Updated.");
}

export async function updateTrancheRef(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await requireAdmin())) return fail("Admins only.");
  const id = z.uuid().safeParse(str(formData, "tranche_id"));
  if (!id.success) return fail("Invalid input");
  const supabase = await createClient();
  const { error } = await supabase
    .from("tranches")
    .update({ provider_account_ref: optStr(formData, "provider_account_ref") })
    .eq("id", id.data);
  if (error) return errMsg(error);
  revalidatePath("/admin/tranches");
  return done("Saved.");
}

const SponsorInput = z.object({
  name: z.string().min(1).max(200),
  provider: z.string().max(100).nullable(),
  credits_donated: z.coerce.number().min(0),
  credits_used: z.coerce.number().min(0),
  partnership_start: z.iso.date().nullable(),
  renewal_date: z.iso.date().nullable(),
  contact_email: z.email().nullable(),
  status: z.enum(["active", "pending", "expired"]),
});

function sponsorFrom(formData: FormData) {
  return SponsorInput.safeParse({
    name: str(formData, "name"),
    provider: optStr(formData, "provider"),
    credits_donated: str(formData, "credits_donated") || "0",
    credits_used: str(formData, "credits_used") || "0",
    partnership_start: optStr(formData, "partnership_start"),
    renewal_date: optStr(formData, "renewal_date"),
    contact_email: optStr(formData, "contact_email"),
    status: str(formData, "status") || "pending",
  });
}

export async function saveSponsor(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await requireAdmin())) return fail("Admins only.");
  const parsed = sponsorFrom(formData);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const id = optStr(formData, "sponsor_id");
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("sponsors").update(parsed.data).eq("id", id)
    : await supabase.from("sponsors").insert(parsed.data);
  if (error) return errMsg(error);
  revalidatePath("/admin/sponsors");
  return done(id ? "Sponsor updated." : "Sponsor added.");
}

export async function deleteSponsor(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await requireAdmin())) return fail("Admins only.");
  const id = z.uuid().safeParse(str(formData, "sponsor_id"));
  if (!id.success) return fail("Invalid input");
  const supabase = await createClient();
  const { error } = await supabase.from("sponsors").delete().eq("id", id.data);
  if (error) return errMsg(error);
  revalidatePath("/admin/sponsors");
  return done("Deleted.");
}

export async function saveCohort(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await requireAdmin())) return fail("Admins only.");
  const parsed = z
    .object({
      name: z.string().min(1).max(200),
      status: z.enum(["draft", "open", "closed"]),
      opens_at: z.iso.date().nullable(),
      closes_at: z.iso.date().nullable(),
    })
    .safeParse({
      name: str(formData, "name"),
      status: str(formData, "status"),
      opens_at: optStr(formData, "opens_at"),
      closes_at: optStr(formData, "closes_at"),
    });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Invalid input");
  const id = optStr(formData, "cohort_id");
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("cohorts").update(parsed.data).eq("id", id)
    : await supabase.from("cohorts").insert(parsed.data);
  if (error) return errMsg(error);
  revalidatePath("/admin/cohorts");
  return done("Saved.");
}

export async function verifyOutput(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await requireAdmin())) return fail("Admins only.");
  const id = z.uuid().safeParse(str(formData, "output_id"));
  if (!id.success) return fail("Invalid input");
  const verified = str(formData, "verified") === "true";
  const supabase = await createClient();
  const { error } = await supabase.from("outputs").update({ acknowledgment_verified: verified }).eq("id", id.data);
  if (error) return errMsg(error);
  revalidatePath("/admin/usage");
  return done("Saved.");
}
