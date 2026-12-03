import "server-only";
import { Resend } from "resend";
import { requireEnv, siteUrl } from "@/lib/env";

export async function sendUsageWarning(opts: {
  to: string;
  name: string;
  trancheNumber: number;
  used: number;
  allocated: number;
}) {
  const resend = new Resend(requireEnv("RESEND_API_KEY"));
  const pct = Math.round((opts.used / opts.allocated) * 100);
  const text = [
    `Hi ${opts.name},`,
    "",
    `Your noedu compute tranche ${opts.trancheNumber} is at ${pct}% ($${opts.used.toFixed(2)} of $${opts.allocated.toFixed(2)}).`,
    "When it reaches 100% the tranche is marked exhausted and further usage is not covered.",
    "To unlock the next tranche, submit a milestone from your dashboard:",
    `${siteUrl()}/dashboard`,
    "",
    "noedu",
  ].join("\n");
  const { error } = await resend.emails.send({
    from: requireEnv("EMAIL_FROM"),
    to: opts.to,
    subject: `Tranche ${opts.trancheNumber} is at ${pct}% of its credit`,
    text,
  });
  if (error) throw new Error(`Resend: ${error.message}`);
}

/** Weeks quoted in the confirmation email. Change here if the review window changes. */
const REVIEW_WEEKS = 3;

export async function sendApplicationConfirmation(opts: { to: string; name: string; projectTitle: string }) {
  const resend = new Resend(requireEnv("RESEND_API_KEY"));
  const first = opts.name.trim().split(/\s+/)[0] || "there";
  const text = [
    `Hi ${first},`,
    "",
    `We got your application for ${opts.projectTitle}. Two reviewers will run through your repo and compute plan. Expect to hear back within ${REVIEW_WEEKS} weeks.`,
    "",
    "Keep building in the meantime. Commits after today are fair game.",
    "",
    "noedu",
  ].join("\n");
  const { error } = await resend.emails.send({
    from: requireEnv("EMAIL_FROM"),
    to: opts.to,
    subject: "Got your noedu application",
    text,
  });
  if (error) throw new Error(`Resend: ${error.message}`);
}
