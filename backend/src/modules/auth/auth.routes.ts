import { Router } from "express";
import { adminLogin, adminMe, getAdminLoginLogs } from "./auth.controller";
import { requireAdminAuth } from "../../middlewares/admin-auth.middleware";

const router = Router();

router.post("/login", adminLogin);
router.get("/me", requireAdminAuth, adminMe);
router.get("/login-logs", requireAdminAuth, getAdminLoginLogs);

export default router;
