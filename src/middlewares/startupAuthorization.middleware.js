import { Types } from "mongoose";
import { StartupMembership } from "../models/startupMembers";
export const requireStartupMembership = async (req, res, next) => {
    const userId = req.auth?.userId;
    const startupId = req.params.startupId;
    if (!userId) {
        res.status(401).json({ error: "Authentication required" });
        return;
    }
    if (typeof startupId !== "string" || !Types.ObjectId.isValid(startupId)) {
        res.status(400).json({ error: "Invalid startup ID" });
        return;
    }
    try {
        const membership = await StartupMembership.findOne({
            startup: startupId,
            user: userId,
            status: "active",
        })
            .select("role")
            .lean();
        if (!membership) {
            res.status(403).json({ error: "You are not a member of this startup" });
            return;
        }
        req.startupAccess = {
            startupId,
            role: membership.role,
        };
        next();
    }
    catch (error) {
        next(error);
    }
};
export function requireStartupRole(...roles) {
    return (req, res, next) => {
        if (!req.startupAccess || !roles.includes(req.startupAccess.role)) {
            res.status(403).json({ error: "You do not have permission" });
            return;
        }
        next();
    };
}
