import { Router } from "express";
import { acceptInvitation } from "../controllers/startupInvitation.controller";
import { authenticate } from "../middlewares/authenticate.middleware";

const router = Router();

router.post("/accept", authenticate, acceptInvitation);

export default router;