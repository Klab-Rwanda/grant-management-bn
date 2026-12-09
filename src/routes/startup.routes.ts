import { Router } from "express";
import {
  createInvitation,
} from "../controllers/startupInvitation.controller";
import { createStartup } from "../controllers/startup.controller";
import { authenticate } from "../middlewares/authenticate.middleware";
import {
  requireStartupMembership,
  requireStartupRole,
} from "../middlewares/startupAuthorization.middleware";

import { acceptGrantAward } from "../controllers/startupGrantAward.controller";
import {
  archiveLedgerAccount,
  createJournalEntry,
  createLedgerAccount,
  getAccountBalances,
  initializeChartOfAccounts,
  listJournalEntries,
  listLedgerAccounts,
  postJournalEntry,
} from "../controllers/ledger.controller";
import {
  createExpense,
  listExpenses,
} from "../controllers/expense.controller";
import {
  downloadExpenseEvidence,
  uploadExpenseEvidence,
} from "../controllers/evidence.controller";
import { receiveEvidenceFile } from "../middlewares/evidenceUpload.middleware";
import { submitTrancheExpenses } from "../controllers/trancheSubmission.controller";

const router = Router();

router.post("/", authenticate, createStartup);
router.post(
  "/:startupId/invitations",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo"),
  createInvitation,
);

router.post(
  "/:startupId/grant-awards/:awardId/accept",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo"),
  acceptGrantAward,
);

router.post(
  "/:startupId/ledger/chart-of-accounts",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead"),
  initializeChartOfAccounts,
);

router.get(
  "/:startupId/ledger/accounts",
  authenticate,
  requireStartupMembership,
  listLedgerAccounts,
);

router.post(
  "/:startupId/ledger/journal-entries",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead"),
  createJournalEntry,
);

router.post(
  "/:startupId/ledger/journal-entries/:entryId/post",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead"),
  postJournalEntry,
);

router.get(
  "/:startupId/ledger/journal-entries",
  authenticate,
  requireStartupMembership,
  listJournalEntries,
);

router.get(
  "/:startupId/ledger/balances",
  authenticate,
  requireStartupMembership,
  getAccountBalances,
);

router.post(
  "/:startupId/expenses",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead"),
  createExpense,
);

router.get(
  "/:startupId/expenses",
  authenticate,
  requireStartupMembership,
  listExpenses,
);
router.post(
  "/:startupId/expenses/:expenseId/evidence",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo", "finance_lead"),
  receiveEvidenceFile,
  uploadExpenseEvidence,
);

router.get(
  "/:startupId/expenses/:expenseId/evidence/:evidenceId/file",
  authenticate,
  requireStartupMembership,
  downloadExpenseEvidence,
);

router.post(
  "/:startupId/grant-awards/:awardId/tranches/:trancheId/submissions",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo"),
  submitTrancheExpenses,
);

export default router;