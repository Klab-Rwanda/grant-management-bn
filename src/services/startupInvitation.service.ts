import { createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { AuditEvent } from "../models/auditEvent";
import { Institution } from "../models/institution";
import { InstitutionMembership } from "../models/institutionMembers";
import { StartupMembership } from "../models/startupMembers";
import { Startup } from "../models/startup";
import { User } from "../models/user";
import { WorkspaceInvitation } from "../models/workspaceInvitation";
import { INSTITUTION_ROLES } from "../models/roles";
import { sendWorkspaceInvitationEmail } from "./email.service";

export type StartupInviteRole = "finance_lead" | "operations_lead";
type InstitutionInviteRole = (typeof INSTITUTION_ROLES)[number];
type AcceptedWorkspace =
  | {
      workspaceModel: "Startup";
      startupId: string;
      startupName: string;
      startupSlug: string;
      role: StartupInviteRole;
    }
  | { workspaceModel: "Institution"; institutionId: string; role: InstitutionInviteRole };

export class InvitationServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "InvitationServiceError";
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function isStartupInviteRole(role: string): role is StartupInviteRole {
  return role === "finance_lead" || role === "operations_lead";
}

function isInstitutionInviteRole(role: string): role is InstitutionInviteRole {
  return INSTITUTION_ROLES.some((institutionRole) => institutionRole === role);
}

export async function createStartupInvitation(input: {
  startupId: string;
  invitedBy: string;
  email: string;
  role: string;
  appOrigin?: string;
}) {
  if (!isStartupInviteRole(input.role)) {
    throw new InvitationServiceError("Invalid startup invitation role", 400);
  }

  const email = input.email.trim().toLowerCase();
  const now = new Date();

  await WorkspaceInvitation.updateMany(
    {
      workspaceModel: "Startup",
      workspace: input.startupId,
      email,
      status: "pending",
      expiresAt: { $lte: now },
    },
    { $set: { status: "expired" } },
  );

  const inviteToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(inviteToken).digest("hex");

  try {
    const invitation = await WorkspaceInvitation.create({
      workspaceModel: "Startup",
      workspace: input.startupId,
      email,
      role: input.role,
      invitedBy: input.invitedBy,
      tokenHash,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      status: "pending",
    });

    const startup = await Startup.findById(input.startupId).select("name").lean();
    const emailDelivery = await sendWorkspaceInvitationEmail({
      email,
      inviteToken,
      workspaceName: startup?.name || "your startup workspace",
      role: input.role,
      expiresAt: invitation.expiresAt,
      appOrigin: input.appOrigin,
    });

    return {
      id: invitation._id.toString(),
      email,
      role: input.role,
      expiresAt: invitation.expiresAt,
      inviteToken,
      emailDelivery,
    };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new InvitationServiceError(
        "There is already a pending invitation for that email",
        409,
      );
    }

    throw error;
  }
}

export async function acceptWorkspaceInvitation(
  userId: string,
  inviteToken: string,
) {
  const tokenHash = createHash("sha256").update(inviteToken).digest("hex");
  const session = await mongoose.startSession();

  let accepted: AcceptedWorkspace | undefined;

  try {
    await session.withTransaction(async () => {
      const user = await User.findById(userId)
        .select("email status")
        .session(session);

      if (!user || user.status !== "active") {
        throw new InvitationServiceError("Active account required", 401);
      }

      const invitation = await WorkspaceInvitation.findOne({
        tokenHash,
        status: "pending",
        expiresAt: { $gt: new Date() },
      }).session(session);

      if (!invitation) {
        throw new InvitationServiceError(
          "Invitation is invalid, expired, or already used",
          400,
        );
      }

      if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
        throw new InvitationServiceError(
          "Sign in with the email address that was invited",
          403,
        );
      }

      if (invitation.workspaceModel === "Startup") {
        if (!isStartupInviteRole(invitation.role)) {
          throw new InvitationServiceError("Invalid startup invitation role", 400);
        }
        const startup = await Startup.findOne({
          _id: invitation.workspace,
          status: "active",
        })
          .select("name slug")
          .session(session);
        if (!startup) {
          throw new InvitationServiceError("Startup is unavailable", 409);
        }
        const existingMembership = await StartupMembership.findOne({
          startup: invitation.workspace,
          user: userId,
        }).session(session);
        if (existingMembership) {
          throw new InvitationServiceError(
            "You are already a member of this startup",
            409,
          );
        }
        await StartupMembership.create(
          [{
            startup: invitation.workspace,
            user: userId,
            role: invitation.role,
            status: "active",
            invitedBy: invitation.invitedBy,
            joinedAt: new Date(),
          }],
          { session },
        );
        accepted = {
          workspaceModel: "Startup",
          startupId: invitation.workspace.toString(),
          startupName: startup.name,
          startupSlug: startup.slug,
          role: invitation.role,
        };
      } else if (invitation.workspaceModel === "Institution") {
        if (!isInstitutionInviteRole(invitation.role)) {
          throw new InvitationServiceError("Invalid institution invitation role", 400);
        }
        if (!(await Institution.exists({
          _id: invitation.workspace,
          status: "active",
        }).session(session))) {
          throw new InvitationServiceError("Institution is unavailable", 409);
        }
        const existingMembership = await InstitutionMembership.findOne({
          institution: invitation.workspace,
          user: userId,
        }).session(session);
        if (existingMembership) {
          throw new InvitationServiceError(
            "You are already a member of this institution",
            409,
          );
        }
        const [membership] = await InstitutionMembership.create(
          [{
            institution: invitation.workspace,
            user: userId,
            role: invitation.role,
            status: "active",
            invitedBy: invitation.invitedBy,
            joinedAt: new Date(),
          }],
          { session },
        );
        await AuditEvent.create(
          [{
            scopeType: "institution",
            scopeId: invitation.workspace,
            actor: userId,
            action: "institution_invitation.accepted",
            entityType: "InstitutionMembership",
            entityId: membership._id,
          }],
          { session },
        );
        accepted = {
          workspaceModel: "Institution",
          institutionId: invitation.workspace.toString(),
          role: invitation.role,
        };
      } else {
        throw new InvitationServiceError("Invalid invitation workspace", 400);
      }

      invitation.status = "accepted";
      invitation.acceptedAt = new Date();
      invitation.acceptedBy = user._id;
      await invitation.save({ session });
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new InvitationServiceError(
        "You are already a member of this workspace",
        409,
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }

  if (!accepted) {
    throw new Error("Invitation acceptance did not complete");
  }

  return accepted;
}