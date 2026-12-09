import type { RequestHandler } from "express";
import { Types } from "mongoose";
import { InstitutionMembership } from "../models/institutionMembers";
import {
  hasPermission,
  type Permission,
} from "../models/rolePermissions";
import {
  INSTITUTION_ROLES,
  type InstitutionRole,
} from "../models/roles";

function isInstitutionRole(value: unknown): value is InstitutionRole {
  return (
    typeof value === "string" &&
    (INSTITUTION_ROLES as readonly string[]).includes(value)
  );
}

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

  if (!institutionId || !Types.ObjectId.isValid(institutionId)) {
    res.status(400).json({ error: "Invalid institution ID" });
    return;
  }

  try {
    const membership = await InstitutionMembership.findOne({
      institution: institutionId,
      user: userId,
      status: "active",
    })
      .select("role")
      .lean();

    if (!membership || !isInstitutionRole(membership.role)) {
      res.status(403).json({
        error: "You are not an active member of this institution",
      });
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

export function requireInstitutionPermission(
  permission: Permission,
): RequestHandler {
  return (req, res, next) => {
    const access = req.institutionAccess;

    if (!access || !hasPermission(access.role, permission)) {
      res.status(403).json({ error: "You do not have permission" });
      return;
    }

    next();
  };
}