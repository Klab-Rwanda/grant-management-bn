export const STARTUP_ROLES = [
  "founder_ceo",
  "finance_lead",
  "operations_lead",
] as const;

export const INSTITUTION_ROLES = [
  "grant_program_manager",
  "financial_reviewer",
  "committee_approver",
] as const;

export const WORKSPACE_ROLES = [
  ...STARTUP_ROLES,
  ...INSTITUTION_ROLES,
] as const;

export type StartupRole = (typeof STARTUP_ROLES)[number];
export type InstitutionRole = (typeof INSTITUTION_ROLES)[number];
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];