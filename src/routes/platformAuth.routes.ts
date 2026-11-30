import { Router } from "express";
import { platformAdminLogin } from "../controllers/authenticate.controller";

const router = Router();

router.post("/login", platformAdminLogin);

export default router;