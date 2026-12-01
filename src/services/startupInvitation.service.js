import { createHash, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { StartupMembership } from "../models/startupMembers";
import { User } from "../models/user";
import { WorkspaceInvitation } from "../models/workspaceInvitation";
export class InvitationServiceError extends Error {
    statusCode;
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
        this.name = "InvitationServiceError";
    }
}
function isDuplicateKeyError(error) {
    return (typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000);
}
function isStartupInviteRole(role) {
    return role === "finance_lead" || role === "operations_lead";
}
export async function createStartupInvitation(input) {
    if (!isStartupInviteRole(input.role)) {
        throw new InvitationServiceError("Invalid startup invitation role", 400);
    }
    const email = input.email.trim().toLowerCase();
    const now = new Date();
    await WorkspaceInvitation.updateMany({
        workspaceModel: "Startup",
        workspace: input.startupId,
        email,
        status: "pending",
        expiresAt: { $lte: now },
    }, { $set: { status: "expired" } });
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
        return {
            id: invitation._id.toString(),
            email,
            role: input.role,
            expiresAt: invitation.expiresAt,
            inviteToken,
        };
    }
    catch (error) {
        if (isDuplicateKeyError(error)) {
            throw new InvitationServiceError("There is already a pending invitation for that email", 409);
        }
        throw error;
    }
}
export async function acceptStartupInvitation(userId, inviteToken) {
    const tokenHash = createHash("sha256").update(inviteToken).digest("hex");
    const session = await mongoose.startSession();
    let accepted;
    try {
        await session.withTransaction(async () => {
            const user = await User.findById(userId)
                .select("email status")
                .session(session);
            if (!user || user.status !== "active") {
                throw new InvitationServiceError("Active account required", 401);
            }
            const invitation = await WorkspaceInvitation.findOne({
                workspaceModel: "Startup",
                tokenHash,
                status: "pending",
                expiresAt: { $gt: new Date() },
            }).session(session);
            if (!invitation) {
                throw new InvitationServiceError("Invitation is invalid, expired, or already used", 400);
            }
            if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
                throw new InvitationServiceError("Sign in with the email address that was invited", 403);
            }
            if (!isStartupInviteRole(invitation.role)) {
                throw new InvitationServiceError("Invalid startup invitation role", 400);
            }
            const existingMembership = await StartupMembership.findOne({
                startup: invitation.workspace,
                user: userId,
            }).session(session);
            if (existingMembership) {
                throw new InvitationServiceError("You are already a member of this startup", 409);
            }
            await StartupMembership.create([
                {
                    startup: invitation.workspace,
                    user: userId,
                    role: invitation.role,
                    status: "active",
                    invitedBy: invitation.invitedBy,
                    joinedAt: new Date(),
                },
            ], { session });
            invitation.status = "accepted";
            invitation.acceptedAt = new Date();
            invitation.acceptedBy = user._id;
            await invitation.save({ session });
            accepted = {
                startupId: invitation.workspace.toString(),
                role: invitation.role,
            };
        });
    }
    catch (error) {
        if (isDuplicateKeyError(error)) {
            throw new InvitationServiceError("You are already a member of this startup", 409);
        }
        throw error;
    }
    finally {
        await session.endSession();
    }
    if (!accepted) {
        throw new Error("Invitation acceptance did not complete");
    }
    return accepted;
}
