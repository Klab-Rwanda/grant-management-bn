import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Types } from "mongoose";
import {
  createInstitutionInvitation as createInvitationService,
  InstitutionWorkspaceServiceError,
  institutionRoles,
  listInstitutionInvitations as listInvitationsService,
  listInstitutionMembers as listMembersService,
  listMyInstitutionMemberships as listMyMembershipsService,
  revokeInstitutionInvitation as revokeInvitationService,
  updateInstitutionMembership as updateMembershipService,
} from "../services/institutionWorkspace.service";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pagination(req: Request): { page: number; limit: number } | null {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) return null;
  return { page, limit };
}

function isInstitutionRole(value: unknown): value is (typeof institutionRoles)[number] {
  return typeof value === "string" &&
    institutionRoles.some((role) => role === value);
}

function getParam(req: Request, name: string): string | null {
  const value = req.params[name];
  return typeof value === "string" ? value : null;
}

function handleError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof InstitutionWorkspaceServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  next(error);
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const listMyInstitutionMemberships: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listMyMembershipsService(
      req.auth!.userId,
      paging.page,
      paging.limit,
    ));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listInstitutionMembers: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listMembersService(
      req.institutionAccess!.institutionId,
      paging.page,
      paging.limit,
    ));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createInstitutionInvitation: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  if (
    !isObject(body) ||
    typeof body.email !== "string" ||
    !emailPattern.test(body.email) ||
    !isInstitutionRole(body.role)
  ) {
    res.status(400).json({ error: "Provide a valid email and institution role" });
    return;
  }
  try {
    const invitation = await createInvitationService({
      institutionId: req.institutionAccess!.institutionId,
      invitedBy: req.auth!.userId,
      email: body.email,
      role: body.role,
      appOrigin: req.get("origin"),
    });
    res.status(201).json({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      inviteToken: invitation.inviteToken,
      emailDelivery: invitation.emailDelivery,
    });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listInstitutionInvitations: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listInvitationsService(
      req.institutionAccess!.institutionId,
      paging.page,
      paging.limit,
    ));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const revokeInstitutionInvitation: RequestHandler = async (req, res, next) => {
  const invitationId = getParam(req, "invitationId");
  if (!invitationId || !Types.ObjectId.isValid(invitationId)) {
    res.status(400).json({ error: "Invalid institution invitation ID" });
    return;
  }
  try {
    const invitation = await revokeInvitationService({
      institutionId: req.institutionAccess!.institutionId,
      actorId: req.auth!.userId,
      invitationId,
    });
    res.json({ invitation: { id: invitation._id, status: invitation.status } });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const updateInstitutionMembership: RequestHandler = async (req, res, next) => {
  const membershipId = getParam(req, "membershipId");
  const body: unknown = req.body;
  if (
    !membershipId ||
    !Types.ObjectId.isValid(membershipId) ||
    !isObject(body) ||
    (body.role !== undefined && !isInstitutionRole(body.role)) ||
    (body.status !== undefined &&
      body.status !== "active" &&
      body.status !== "suspended") ||
    (body.role === undefined && body.status === undefined)
  ) {
    res.status(400).json({ error: "Provide a valid membership ID, role, or status" });
    return;
  }
  try {
    const membership = await updateMembershipService({
      institutionId: req.institutionAccess!.institutionId,
      actorId: req.auth!.userId,
      membershipId,
      role: isInstitutionRole(body.role) ? body.role : undefined,
      status:
        body.status === "active" || body.status === "suspended"
          ? body.status
          : undefined,
    });
    res.json({ membership });
  } catch (error) {
    handleError(error, res, next);
  }
};
