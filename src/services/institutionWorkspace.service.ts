import { createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { AuditEvent } from "../models/auditEvent";
import { Institution } from "../models/institution";
import { InstitutionMembership } from "../models/institutionMembers";
import { WorkspaceInvitation } from "../models/workspaceInvitation";
import { sendWorkspaceInvitationEmail } from "./email.service";

export const institutionRoles = [
  "grant_program_manager",
  "financial_reviewer",
  "committee_approver",
] as const;

export type InstitutionRole = (typeof institutionRoles)[number];
export type InstitutionMemberStatus = "active" | "suspended";

export class InstitutionWorkspaceServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "InstitutionWorkspaceServiceError";
  }
}

function isInstitutionRole(value: string): value is InstitutionRole {
  return institutionRoles.some((role) => role === value);
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

async function writeAudit(
  institutionId: string,
  actorId: string,
  action: string,
  entityType: string,
  entityId: mongoose.Types.ObjectId,
  session: mongoose.ClientSession,
): Promise<void> {
  await AuditEvent.create(
    [{
      scopeType: "institution",
      scopeId: institutionId,
      actor: actorId,
      action,
      entityType,
      entityId,
    }],
    { session },
  );
}

export async function listInstitutionMembers(
  institutionId: string,
  page: number,
  limit: number,
) {
  const filter = { institution: institutionId };
  const [members, total] = await Promise.all([
    InstitutionMembership.find(filter)
      .populate("user", "name email")
      .sort({ createdAt: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    InstitutionMembership.countDocuments(filter),
  ]);
  return { members, pagination: { page, limit, total } };
}

export async function listMyInstitutionMemberships(
  userId: string,
  page: number,
  limit: number,
) {
  const filter = { user: userId, status: "active" };
  const [memberships, total] = await Promise.all([
    InstitutionMembership.find(filter)
      .populate("institution", "name slug country status")
      .sort({ createdAt: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    InstitutionMembership.countDocuments(filter),
  ]);
  return { memberships, pagination: { page, limit, total } };
}

export async function createInstitutionInvitation(input: {
  institutionId: string;
  invitedBy: string;
  email: string;
  role: string;
  appOrigin?: string;
}) {
  if (!isInstitutionRole(input.role)) {
    throw new InstitutionWorkspaceServiceError(
      "Invalid institution invitation role",
      400,
    );
  }
  if (!(await Institution.exists({ _id: input.institutionId, status: "active" }))) {
    throw new InstitutionWorkspaceServiceError("Institution not found", 404);
  }

  const email = input.email.trim().toLowerCase();
  await WorkspaceInvitation.updateMany(
    {
      workspaceModel: "Institution",
      workspace: input.institutionId,
      email,
      status: "pending",
      expiresAt: { $lte: new Date() },
    },
    { $set: { status: "expired" } },
  );

  const inviteToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(inviteToken).digest("hex");
  const session = await mongoose.startSession();
  let invitation:
    | InstanceType<typeof WorkspaceInvitation>
    | undefined;

  try {
    await session.withTransaction(async () => {
      const [created] = await WorkspaceInvitation.create(
        [{
          workspaceModel: "Institution",
          workspace: input.institutionId,
          email,
          role: input.role,
          invitedBy: input.invitedBy,
          tokenHash,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          status: "pending",
        }],
        { session },
      );
      await writeAudit(
        input.institutionId,
        input.invitedBy,
        "institution_invitation.created",
        "WorkspaceInvitation",
        created._id,
        session,
      );
      invitation = created;
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new InstitutionWorkspaceServiceError(
        "There is already a pending invitation for that email",
        409,
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!invitation) {
    throw new Error("Institution invitation creation did not complete");
  }
  const institution = await Institution.findById(input.institutionId).select("name").lean();
  const emailDelivery = await sendWorkspaceInvitationEmail({
    email,
    inviteToken,
    workspaceName: institution?.name || "the institution workspace",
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
}

export async function listInstitutionInvitations(
  institutionId: string,
  page: number,
  limit: number,
) {
  const now = new Date();
  await WorkspaceInvitation.updateMany(
    {
      workspaceModel: "Institution",
      workspace: institutionId,
      status: "pending",
      expiresAt: { $lte: now },
    },
    { $set: { status: "expired" } },
  );
  const filter = {
    workspaceModel: "Institution",
    workspace: institutionId,
    status: "pending",
    expiresAt: { $gt: now },
  };
  const [invitations, total] = await Promise.all([
    WorkspaceInvitation.find(filter)
      .select("email role invitedBy expiresAt createdAt")
      .populate("invitedBy", "name email")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    WorkspaceInvitation.countDocuments(filter),
  ]);
  return { invitations, pagination: { page, limit, total } };
}

export async function revokeInstitutionInvitation(input: {
  institutionId: string;
  actorId: string;
  invitationId: string;
}) {
  const session = await mongoose.startSession();
  let invitation: InstanceType<typeof WorkspaceInvitation> | null = null;
  try {
    await session.withTransaction(async () => {
      invitation = await WorkspaceInvitation.findOne({
        _id: input.invitationId,
        workspaceModel: "Institution",
        workspace: input.institutionId,
        status: "pending",
        expiresAt: { $gt: new Date() },
      }).session(session);
      if (!invitation) {
        throw new InstitutionWorkspaceServiceError(
          "Pending institution invitation not found",
          404,
        );
      }
      invitation.status = "revoked";
      await invitation.save({ session });
      await writeAudit(
        input.institutionId,
        input.actorId,
        "institution_invitation.revoked",
        "WorkspaceInvitation",
        invitation._id,
        session,
      );
    });
  } finally {
    await session.endSession();
  }
  if (!invitation) {
    throw new InstitutionWorkspaceServiceError(
      "Pending institution invitation not found",
      404,
    );
  }
  return invitation;
}

export async function updateInstitutionMembership(input: {
  institutionId: string;
  actorId: string;
  membershipId: string;
  role?: InstitutionRole;
  status?: InstitutionMemberStatus;
}) {
  const session = await mongoose.startSession();
  let membership: InstanceType<typeof InstitutionMembership> | null = null;
  try {
    await session.withTransaction(async () => {
      const institution = await Institution.findOneAndUpdate(
        { _id: input.institutionId, status: "active" },
        { $inc: { membershipRevision: 1 } },
        { new: true, session },
      );
      if (!institution) {
        throw new InstitutionWorkspaceServiceError("Institution not found", 404);
      }

      membership = await InstitutionMembership.findOne({
        _id: input.membershipId,
        institution: input.institutionId,
      }).session(session);
      if (!membership) {
        throw new InstitutionWorkspaceServiceError(
          "Institution membership not found",
          404,
        );
      }

      const nextRole = input.role ?? membership.role;
      const nextStatus = input.status ?? membership.status;
      if (
        membership.role === "grant_program_manager" &&
        membership.status === "active" &&
        (nextRole !== "grant_program_manager" || nextStatus !== "active")
      ) {
        const otherActiveManagers = await InstitutionMembership.countDocuments({
          institution: input.institutionId,
          role: "grant_program_manager",
          status: "active",
          _id: { $ne: membership._id },
        }).session(session);
        if (otherActiveManagers === 0) {
          throw new InstitutionWorkspaceServiceError(
            "The institution must retain at least one active grant program manager",
            409,
          );
        }
      }

      membership.role = nextRole;
      membership.status = nextStatus;
      await membership.save({ session });
      await writeAudit(
        input.institutionId,
        input.actorId,
        "institution_membership.updated",
        "InstitutionMembership",
        membership._id,
        session,
      );
    });
  } finally {
    await session.endSession();
  }
  if (!membership) {
    throw new InstitutionWorkspaceServiceError(
      "Institution membership not found",
      404,
    );
  }
  return membership;
}
