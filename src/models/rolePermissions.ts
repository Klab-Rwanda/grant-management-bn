export const ROLE_PERMISSIONS = {
  founder_ceo: [
    "dashboard:read",
    "reports:read",
    "ledger:read",
    "evidence:read",
    "activity:read",
    "grant:accept",
    "submission:sign",
    "submission:submit",
    "team:manage",
  ],
  finance_lead: [
    "dashboard:read",
    "reports:read",
    "ledger:read",
    "ledger:write",
    "evidence:read",
    "evidence:write",
    "activity:read",
    "submission:create",
  ],
  operations_lead: [
    "dashboard:read",
    "ledger:read",
    "evidence:upload_deliverables",
    "activity:read",
    "activity:write",
    "deliverable:write",
  ],
  grant_program_manager: [
    "program:manage",
    "startup:onboard",
    "sla:manage",
    "grant:review",
  ],
  financial_reviewer: [
    "transaction:read_tagged",
    "evidence:read_tagged",
    "review:write",
  ],
  committee_approver: [
    "audit_summary:read",
    "disbursement:signoff",
  ],
  ecosystem_admin: [
    "tenant:provision",
    "platform:health_read",
    "platform:analytics_read",
  ],
} as const;

export type Role = keyof typeof ROLE_PERMISSIONS;
export type Permission =
  (typeof ROLE_PERMISSIONS)[Role][number];

export function hasPermission(
  role: Role,
  permission: Permission,
): boolean {
  return (
    ROLE_PERMISSIONS[role] as readonly Permission[]
  ).includes(permission);
}