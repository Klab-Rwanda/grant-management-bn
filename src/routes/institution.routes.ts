import { Router } from "express";
import { authenticate } from "../middlewares/authenticate.middleware";
import {
  requireInstitutionMembership,
  requireInstitutionPermission,
} from "../middlewares/institutionAuthorization.middleware";
import {
  createGrantProgram,
  listGrantPrograms,
  openGrantProgram,
} from "../controllers/grantProgram.controller";
import { createGrantAward } from "../controllers/grantAward.controller";
import { createTrancheSchedule } from "../controllers/tranche.controller";
import {
  listInstitutionSubmissions,
  reviewInstitutionSubmission,
} from "../controllers/institutionReview.controller";
import { createCommitteeSignoff } from "../controllers/committeSignoff.controller";
import { recordDisbursement } from "../controllers/disbursement.controller";
import { uploadDisbursementProof } from "../controllers/disbursementReconciliation.controller";
import { receiveEvidenceFile } from "../middlewares/evidenceUpload.middleware";


const router = Router();

router.use(authenticate);

router.get(
  "/:institutionId/programs",
  requireInstitutionMembership,
  listGrantPrograms,
);

router.post(
  "/:institutionId/programs",
  requireInstitutionMembership,
  requireInstitutionPermission("program:manage"),
  createGrantProgram,
);

router.patch(
  "/:institutionId/programs/:programId/open",
  requireInstitutionMembership,
  requireInstitutionPermission("program:manage"),
  openGrantProgram,
);
router.post(
  "/:institutionId/programs/:programId/awards",
  requireInstitutionMembership,
  requireInstitutionPermission("program:manage"),
  createGrantAward,
);

router.post(
  "/:institutionId/grant-awards/:awardId/tranches",
  requireInstitutionMembership,
  requireInstitutionPermission("program:manage"),
  createTrancheSchedule,
);

router.get(
  "/:institutionId/submissions",
  requireInstitutionMembership,
  requireInstitutionPermission("transaction:read_tagged"),
  listInstitutionSubmissions,
);

router.post(
  "/:institutionId/submissions/:submissionId/review",
  requireInstitutionMembership,
  requireInstitutionPermission("review:write"),
  reviewInstitutionSubmission,
);
router.post(
  "/:institutionId/submissions/:submissionId/signoffs",
  requireInstitutionMembership,
  requireInstitutionPermission("disbursement:signoff"),
  createCommitteeSignoff,
);

router.post(
  "/:institutionId/submissions/:submissionId/disbursements",
  requireInstitutionMembership,
  requireInstitutionPermission("program:manage"),
  recordDisbursement,
);

router.post(
  "/:institutionId/disbursements/:disbursementId/proof",
  requireInstitutionMembership,
  requireInstitutionPermission("program:manage"),
  receiveEvidenceFile,
  uploadDisbursementProof,
);
export default router;