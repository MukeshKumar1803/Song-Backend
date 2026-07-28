import { Router } from "express";
import { signup, login, logout, refresh, me } from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";
import { validate, schemas } from "../middleware/validate.js";
import { authLimiter, refreshLimiter } from "../middleware/rateLimiter.js";

const router = Router();

router.post("/signup", authLimiter, validate(schemas.signup), signup);
router.post("/login", authLimiter, validate(schemas.login), login);
router.post("/refresh", refreshLimiter, refresh);
router.post("/logout", requireAuth, logout);
router.get("/me", requireAuth, me);

export default router;