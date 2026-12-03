export type Role = "student" | "reviewer" | "admin";
export type Decision = "pending" | "in_review" | "approved" | "rejected";
export type TrancheStatus = "pending" | "active" | "exhausted" | "revoked";
export type OutputType = "paper" | "repo" | "blog" | "preprint" | "competition";

export const HARDWARE = ["H100", "A100 80GB", "A100 40GB", "L40S", "A10G", "T4", "other"] as const;
export const PREFERRED_PROVIDERS = ["Modal", "Runpod", "Together AI", "Lambda", "AWS", "no preference"] as const;
export const TRANCHE_PROVIDERS = ["Modal", "Runpod", "Together AI", "Lambda", "AWS", "other"] as const;
export const OUTPUT_TYPES: OutputType[] = ["paper", "repo", "blog", "preprint", "competition"];
export const DECISIONS: Decision[] = ["pending", "in_review", "approved", "rejected"];
export const DEFAULT_TRANCHE_AMOUNTS: Record<1 | 2 | 3, number> = { 1: 25, 2: 150, 3: 500 };

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  school: string | null;
  country: string | null;
  role: Role;
  github_username: string | null;
  github_linked_at: string | null;
  created_at: string;
}

// Column list readable by `authenticated` (llm_evaluation / eval_error are not granted).
export const APPLICATION_COLUMNS =
  "id, student_id, cohort_id, project_title, repo_full_name, repo_url, proposal_path, estimated_gpu_hours, target_hardware, preferred_provider, decision, reviewer_id, reviewer_notes, decision_date, answers, created_at, updated_at";

export interface Application {
  id: string;
  student_id: string;
  cohort_id: string;
  project_title: string;
  repo_full_name: string;
  repo_url: string;
  proposal_path: string;
  estimated_gpu_hours: number;
  target_hardware: string;
  preferred_provider: string;
  decision: Decision;
  reviewer_id: string | null;
  reviewer_notes: string | null;
  decision_date: string | null;
  answers: Record<string, string | number>;
  created_at: string;
  updated_at: string;
}

export interface Cohort {
  id: string;
  name: string;
  status: "draft" | "open" | "closed";
  opens_at: string | null;
  closes_at: string | null;
}

export interface Tranche {
  id: string;
  application_id: string;
  tranche_number: number;
  provider: string;
  provider_account_ref: string | null;
  amount_allocated: number;
  amount_used: number;
  status: TrancheStatus;
  approved_by: string | null;
  approved_at: string | null;
  warned_80_at: string | null;
  created_at: string;
}

export interface UsageLog {
  id: number;
  application_id: string;
  tranche_id: string | null;
  provider: string;
  gpu_hours: number;
  dollars_spent: number;
  utilization_pct: number | null;
  polled_at: string;
}

export interface Milestone {
  id: string;
  application_id: string;
  tranche_id: string | null;
  submission_url: string;
  logs_url: string | null;
  description: string;
  reviewer_notes: string | null;
  approved: boolean;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface Output {
  id: string;
  application_id: string;
  output_type: OutputType;
  url: string;
  venue: string | null;
  acknowledgment_verified: boolean;
  created_at: string;
}

export interface Sponsor {
  id: string;
  name: string;
  provider: string | null;
  credits_donated: number;
  credits_used: number;
  partnership_start: string | null;
  renewal_date: string | null;
  contact_email: string | null;
  status: "active" | "pending" | "expired";
}

export interface AuditEntry {
  id: number;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface RepoEvaluation {
  readiness: number;
  has_training_loop: boolean | null;
  has_data_loader: boolean | null;
  hyperparameters_reasonable: boolean | null;
  uses_mixed_precision: boolean | null;
  research_question_clear: boolean | null;
  inefficiencies: string[];
  issues: string[];
  summary: string;
  files_reviewed: string[];
  // Added by the server, not the model.
  model?: string;
  truncated?: string[];
}
