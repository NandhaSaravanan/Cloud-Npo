import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";
import { DateText, PageHeader } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { setRole } from "../actions";

export const metadata: Metadata = { title: "Users" };

export default async function AdminStudents() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("id, email, full_name, school, country, role, github_username, github_linked_at, created_at")
    .order("created_at", { ascending: false });
  const people = (data ?? []) as Profile[];

  return (
    <div>
      <PageHeader title="Users">
        <span className="num text-sm text-muted">{people.length}</span>
      </PageHeader>
      <div className="overflow-x-auto">
        <table className="table panel min-w-[800px]">
          <thead>
            <tr><th>Name</th><th>Email</th><th>School / country</th><th>GitHub</th><th>Joined</th><th>Role</th></tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <td>{p.full_name}</td>
                <td className="text-muted">{p.email}</td>
                <td className="text-muted">{[p.school, p.country].filter(Boolean).join(", ") || "-"}</td>
                <td className="num text-xs">{p.github_username ? `@${p.github_username}` : "-"}</td>
                <td><DateText value={p.created_at} /></td>
                <td>
                  <ActionForm action={setRole} className="flex items-center gap-2">
                    <input type="hidden" name="user_id" value={p.id} />
                    <select name="role" defaultValue={p.role} aria-label={`Role for ${p.full_name}`} className="field py-1 text-xs">
                      <option value="student">student</option>
                      <option value="reviewer">reviewer</option>
                      <option value="admin">admin</option>
                    </select>
                    <SubmitButton variant="default">Set</SubmitButton>
                  </ActionForm>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
