import jwt from "jsonwebtoken";
import { authConfig } from "../config/authenticate";
import { User } from "../models/user";
export const authenticatePlatformAdmin = async (req, res, next) => {
    const match = req.get("authorization")?.match(/^Bearer\s+(\S+)$/i);
    if (!match) {
        res.status(401).json({ error: "Authentication required" });
        return;
    }
    let payload;
    try {
        payload = jwt.verify(match[1], authConfig.accessTokenSecret, {
            algorithms: ["HS256"],
            issuer: authConfig.issuer,
            audience: authConfig.platformAdminAudience,
        });
    }
    catch (error) {
        if (error instanceof jwt.JsonWebTokenError) {
            res.status(401).json({ error: "Invalid or expired admin token" });
            return;
        }
        next(error);
        return;
    }
    if (typeof payload === "string" || typeof payload.sub !== "string") {
        res.status(401).json({ error: "Invalid admin token" });
        return;
    }
    try {
        const user = await User.findById(payload.sub)
            .select("_id status platformRole")
            .lean();
        if (!user || user.status !== "active") {
            res.status(401).json({ error: "Invalid or inactive account" });
            return;
        }
        if (user.platformRole !== "ecosystem_admin") {
            res.status(403).json({ error: "Ecosystem administrator access required" });
            return;
        }
        req.auth = { userId: user._id.toString() };
        next();
    }
    catch (error) {
        next(error);
    }
};
