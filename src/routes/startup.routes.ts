import express, { Router } from "express";
import {
  downloadStartupEvidence,
  listStartupEvidence,
  uploadStartupEvidence,
} from "../controllers/evidence.controller";
import {
  createInvitation,
} from "../controllers/startupInvitation.controller";
import {
  createStartup,
  listMyStartupMemberships,
} from "../controllers/startup.controller";
import {
  acceptGrantAward,
  createActivityLog,
  createExpense,
  createJournalEntry,
  createLedgerAccount,
  createMilestoneDeliverable,
  createTeamTask,
  listActivityLogs,
  listExpenses,
  listJournalEntries,
  listLedgerAccounts,
  listMilestoneDeliverables,
  listStartupGrantAwards,
  listStartupTranches,
  listTeamTasks,
  postJournalEntry,
  updateTeamTaskStatus,
} from "../controllers/startupOperations.controller";
import {
  listStartupSubmissions,
  submitTranchePackage,
} from "../controllers/submissionWorkflow.controller";
import { authenticate } from "../middlewares/authenticate.middleware";
import {
  requireStartupMembership,
  requireStartupRole,
} from "../middlewares/startupAuthorization.middleware";


const router = Router();

router.post("/", authenticate, createStartup);
router.get("/mine", authenticate, listMyStartupMemberships);
router.post(
  "/:startupId/invitations",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo"),
  createInvitation,
);

router.get(
  "/:startupId/grants",
  authenticate,
  requireStartupMembership,
  listStartupGrantAwards,
);
router.post(
  "/:startupId/grants/:grantAwardId/accept",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo"),
  acceptGrantAward,
);
router.get(
  "/:startupId/grants/:grantAwardId/tranches",
  authenticate,
  requireStartupMembership,
  listStartupTranches,
);
router.get(
  "/:startupId/grants/:grantAwardId/submissions",
  authenticate,
  requireStartupMembership,
  listStartupSubmissions,
);
router.post(
  "/:startupId/grants/:grantAwardId/tranches/:trancheId/submissions",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead"),
  submitTranchePackage,
);

router.get(
  "/:startupId/accounts",
  authenticate,
  requireStartupMembership,
  listLedgerAccounts,
);
router.post(
  "/:startupId/accounts",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead"),
  createLedgerAccount,
);

router.get(
  "/:startupId/journal-entries",
  authenticate,
  requireStartupMembership,
  listJournalEntries,
);
router.post(
  "/:startupId/journal-entries",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead"),
  createJournalEntry,
);
router.post(
  "/:startupId/journal-entries/:entryId/post",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead"),
  postJournalEntry,
);

router.get(
  "/:startupId/expenses",
  authenticate,
  requireStartupMembership,
  listExpenses,
);
router.post(
  "/:startupId/expenses",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead"),
  createExpense,
);

router.get(
  "/:startupId/evidence",
  authenticate,
  requireStartupMembership,
  listStartupEvidence,
);
router.post(
  "/:startupId/evidence",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead", "operations_lead"),
  express.raw({
    type: ["application/pdf", "image/jpeg", "image/png"],
    limit: "20mb",
  }),
  uploadStartupEvidence,
);
router.get(
  "/:startupId/evidence/:evidenceId/download",
  authenticate,
  requireStartupMembership,
  downloadStartupEvidence,
);

router.get(
  "/:startupId/activity-logs",
  authenticate,
  requireStartupMembership,
  listActivityLogs,
);
router.post(
  "/:startupId/activity-logs",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "operations_lead"),
  createActivityLog,
);

router.get(
  "/:startupId/grants/:grantAwardId/tranches/:trancheId/deliverables",
  authenticate,
  requireStartupMembership,
  listMilestoneDeliverables,
);
router.post(
  "/:startupId/grants/:grantAwardId/tranches/:trancheId/deliverables",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "operations_lead"),
  createMilestoneDeliverable,
);

router.get(
  "/:startupId/tasks",
  authenticate,
  requireStartupMembership,
  listTeamTasks,
);
router.post(
  "/:startupId/tasks",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "operations_lead"),
  createTeamTask,
);
router.patch(
  "/:startupId/tasks/:taskId/status",
  authenticate,
  requireStartupMembership,
  updateTeamTaskStatus,
);

export default router;