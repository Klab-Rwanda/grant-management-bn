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


const router = Router();

router.post("/", authenticate, createStartup);
router.post(
  "/:startupId/invitations",
  authenticate,
  requireStartupMembership,
  requireStartupRole("founder_ceo"),
  createInvitation,
);

export default router;