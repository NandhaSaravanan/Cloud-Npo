export type ActionState = { error?: string; ok?: string } | null;

export function fail(error: string): ActionState {
  return { error };
}

export function done(ok: string): ActionState {
  return { ok };
}

export function str(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export function optStr(formData: FormData, key: string): string | null {
  const v = str(formData, key);
  return v === "" ? null : v;
}
