import type { NextFunction, RequestHandler, Response } from "express";
import {
  acceptWorkspaceInvitation,
  createStartupInvitation,
  InvitationServiceError,
} from "../services/startupInvitation.service";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sendError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof InvitationServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }

  next(error);
}

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const createInvitation: RequestHandler = async (req, res, next) => {
  const userId = req.auth?.userId;
  const startupId = req.params.startupId;
  const body: unknown = req.body;

  if (!userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (typeof startupId !== "string" || !startupId) {
    res.status(400).json({ error: "Invalid startup ID" });
    return;
  }

  if (
    !isObject(body) ||
    typeof body.email !== "string" ||
    !emailPattern.test(body.email) ||
    typeof body.role !== "string" ||
    !["finance_lead", "operations_lead"].includes(body.role)
  ) {
    res.status(400).json({ error: "Provide a valid email and startup role" });
    return;
  }

  try {
    const invitation = await createStartupInvitation({
      startupId,
      invitedBy: userId,
      email: body.email,
      role: body.role,
      appOrigin: req.get("origin"),
    });

    res.status(201).json({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
      emailDelivery: invitation.emailDelivery,
      ...(process.env.NODE_ENV === "production"
        ? {}
        : { inviteToken: invitation.inviteToken }),
    });
  } catch (error) {
    sendError(error, res, next);
  }
};

export const acceptInvitation: RequestHandler = async (req, res, next) => {
  const userId = req.auth?.userId;
  const body: unknown = req.body;

  if (!userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (!isObject(body) || typeof body.inviteToken !== "string") {
    res.status(400).json({ error: "Provide an invitation token" });
    return;
  }

  try {
    const result = await acceptWorkspaceInvitation(userId, body.inviteToken);
    res.json({ message: "Invitation accepted", ...result });
  } catch (error) {
    sendError(error, res, next);
  }
};