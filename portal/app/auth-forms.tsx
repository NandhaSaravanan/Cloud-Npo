"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { signIn, signUp } from "./auth-actions";

export function AuthForms() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  return (
    <div className="panel">
      <div className="flex border-b border-line text-sm" role="tablist">
        {(["login", "signup"] as const).map((m) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={`flex-1 px-4 py-2.5 ${mode === m ? "bg-panel text-ink" : "text-muted hover:text-ink"}`}
          >
            {m === "login" ? "Log in" : "Sign up"}
          </button>
        ))}
      </div>
      {mode === "login" ? (
        <ActionForm action={signIn} className="space-y-4 p-5" key="login">
          <div>
            <label className="label" htmlFor="li-email">Email</label>
            <input id="li-email" name="email" type="email" autoComplete="email" required className="field" />
          </div>
          <div>
            <label className="label" htmlFor="li-password">Password</label>
            <input id="li-password" name="password" type="password" autoComplete="current-password" required className="field" />
          </div>
          <SubmitButton pendingLabel="Logging in...">Log in</SubmitButton>
        </ActionForm>
      ) : (
        <ActionForm action={signUp} className="space-y-4 p-5" key="signup">
          <div>
            <label className="label" htmlFor="su-name">Full name</label>
            <input id="su-name" name="full_name" autoComplete="name" required maxLength={200} className="field" />
          </div>
          <div>
            <label className="label" htmlFor="su-email">Email</label>
            <input id="su-email" name="email" type="email" autoComplete="email" required className="field" />
          </div>
          <div>
            <label className="label" htmlFor="su-password">Password</label>
            <input id="su-password" name="password" type="password" autoComplete="new-password" minLength={8} required className="field" />
            <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
          </div>
          <SubmitButton pendingLabel="Creating account...">Create account</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
