import { Router } from "express";
import {
  listActiveStartups,
  createFund,
  createGrantAward,
  createGrantProgram,
  createTranche,
  listFunds,
  listGrantAwardTranches,
  listGrantAwards,
  listGrantPrograms,
  updateGrantProgramStatus,
} from "../controllers/institutionGrants.controller";
import {
  createDisbursementSignoff,
  listInstitutionReviewQueue,
  reconcileDisbursement,
  reviewSubmission,
} from "../controllers/submissionWorkflow.controller";
import { authenticate } from "../middlewares/authenticate.middleware";
import {
  requireInstitutionMembership,
  requireInstitutionRole,
} from "../middlewares/institutionAuthorization.middleware";
import {
  createInstitutionInvitation,
  listInstitutionInvitations,
  listInstitutionMembers,
  listMyInstitutionMemberships,
  revokeInstitutionInvitation,
  updateInstitutionMembership,
} from "../controllers/institutionWorkspace.controller";

const router = Router();

router.get("/mine", authenticate, listMyInstitutionMemberships);
router.use(
  "/:institutionId",
  authenticate,
  requireInstitutionMembership,
);

router.get("/:institutionId/members", listInstitutionMembers);
router.get(
  "/:institutionId/startups",
  requireInstitutionRole("grant_program_manager"),
  listActiveStartups,
);
router.patch(
  "/:institutionId/members/:membershipId",
  requireInstitutionRole("grant_program_manager"),
  updateInstitutionMembership,
);
router.get(
  "/:institutionId/invitations",
  requireInstitutionRole("grant_program_manager"),
  listInstitutionInvitations,
);
router.post(
  "/:institutionId/invitations",
  requireInstitutionRole("grant_program_manager"),
  createInstitutionInvitation,
);
router.delete(
  "/:institutionId/invitations/:invitationId",
  requireInstitutionRole("grant_program_manager"),
  revokeInstitutionInvitation,
);

router.get("/:institutionId/funds", listFunds);
router.post(
  "/:institutionId/funds",
  requireInstitutionRole("grant_program_manager"),
  createFund,
);

router.get("/:institutionId/programs", listGrantPrograms);
router.post(
  "/:institutionId/programs",
  requireInstitutionRole("grant_program_manager"),
  createGrantProgram,
);
router.patch(
  "/:institutionId/programs/:programId/status",
  requireInstitutionRole("grant_program_manager"),
  updateGrantProgramStatus,
);

router.get("/:institutionId/programs/:programId/awards", listGrantAwards);
router.post(
  "/:institutionId/programs/:programId/awards",
  requireInstitutionRole("grant_program_manager"),
  createGrantAward,
);

router.get(
  "/:institutionId/awards/:grantAwardId/tranches",
  listGrantAwardTranches,
);
router.post(
  "/:institutionId/awards/:grantAwardId/tranches",
  requireInstitutionRole("grant_program_manager"),
  createTranche,
);

router.get(
  "/:institutionId/reviews",
  requireInstitutionRole("grant_program_manager", "financial_reviewer"),
  listInstitutionReviewQueue,
);
router.post(
  "/:institutionId/submissions/:submissionId/reviews",
  requireInstitutionRole("financial_reviewer"),
  reviewSubmission,
);
router.post(
  "/:institutionId/submissions/:submissionId/signoffs",
  requireInstitutionRole("committee_approver"),
  createDisbursementSignoff,
);
router.post(
  "/:institutionId/submissions/:submissionId/disbursements",
  requireInstitutionRole("grant_program_manager"),
  reconcileDisbursement,
);

export default router;
