import type { RequestHandler } from "express";
import { Types } from "mongoose";
import { Institution } from "../models/institution";
import { InstitutionMembership } from "../models/institutionMembers";

export const requireInstitutionMembership: RequestHandler = async (
  req,
  res,
  next,
) => {
  const userId = req.auth?.userId;
  const institutionId = req.params.institutionId;

  if (!userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (
    typeof institutionId !== "string" ||
    !Types.ObjectId.isValid(institutionId)
  ) {
    res.status(400).json({ error: "Invalid institution ID" });
    return;
  }

  try {
    const [membership, activeInstitution] = await Promise.all([
      InstitutionMembership.findOne({
        institution: institutionId,
        user: userId,
        status: "active",
      })
        .select("role")
        .lean(),
      Institution.exists({ _id: institutionId, status: "active" }),
    ]);

    if (!membership) {
      res.status(403).json({ error: "You are not a member of this institution" });
      return;
    }
    if (!activeInstitution) {
      res.status(403).json({ error: "This institution is unavailable" });
      return;
    }

    req.institutionAccess = {
      institutionId,
      role: membership.role,
    };

    next();
  } catch (error) {
    next(error);
  }
};

export function requireInstitutionRole(...roles: string[]): RequestHandler {
  return (req, res, next) => {
    if (!req.institutionAccess || !roles.includes(req.institutionAccess.role)) {
      res.status(403).json({ error: "You do not have permission" });
      return;
    }

    next();
  };
}
