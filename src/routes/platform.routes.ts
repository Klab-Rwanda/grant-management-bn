import { Router } from "express";
import {
  addInstitutionMembership,
  getPlatformAnalytics,
  getPlatformHealth,
  listInstitutions,
  listPlatformAuditEvents,
  provisionInstitution,
  updateInstitutionStatus,
} from "../controllers/platform.controller";
import { authenticatePlatformAdmin } from "../middlewares/platformAuthorization.middleware";


const router = Router();

router.use(authenticatePlatformAdmin);
router.post(
  "/institutions/:institutionId/memberships",
  addInstitutionMembership,
);
router.get("/health", getPlatformHealth);
router.post("/institutions", provisionInstitution);
router.get("/institutions", listInstitutions);
router.patch(
  "/institutions/:institutionId/status",
  updateInstitutionStatus,
);
router.get("/analytics", getPlatformAnalytics);
router.get("/audit-events", listPlatformAuditEvents);

export default router;