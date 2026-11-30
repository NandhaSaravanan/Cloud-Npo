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
