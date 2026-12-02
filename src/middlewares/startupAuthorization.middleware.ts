import type { RequestHandler } from "express";
import { Types } from "mongoose";
import { Startup } from "../models/startup";
import { StartupMembership } from "../models/startupMembers";

export const requireStartupMembership: RequestHandler = async (
  req,
  res,
  next,
) => {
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
    const [membership, activeStartup] = await Promise.all([
      StartupMembership.findOne({
        startup: startupId,
        user: userId,
        status: "active",
      })
        .select("role")
        .lean(),
      Startup.exists({ _id: startupId, status: "active" }),
    ]);

    if (!membership) {
      res.status(403).json({ error: "You are not a member of this startup" });
      return;
    }
    if (!activeStartup) {
      res.status(403).json({ error: "This startup is unavailable" });
      return;
    }

    req.startupAccess = {
      startupId,
      role: membership.role,
    };

    next();
  } catch (error) {
    next(error);
  }
};

export function requireStartupRole(...roles: string[]): RequestHandler {
  return (req, res, next) => {
    if (!req.startupAccess || !roles.includes(req.startupAccess.role)) {
      res.status(403).json({ error: "You do not have permission" });
      return;
    }

    next();
  };
}