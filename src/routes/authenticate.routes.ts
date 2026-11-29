import { Router } from "express";
import {
  login,
  profile,
  register,
} from "../controllers/authenticate.controller";
import { authenticate } from "../middlewares/authenticate.middleware";

const router = Router();

router.post("/register", register);
router.post("/login", login);
router.get("/profile", authenticate, profile);

export default router;