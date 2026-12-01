import { model, models, Schema } from "mongoose";
import { WORKSPACE_ROLES } from "./roles.js";
const workspaceInvitationSchema = new Schema({
    workspaceModel: {
        type: String,
        enum: ["Startup", "Institution"],
        required: true,
    },
    workspace: {
        type: Schema.Types.ObjectId,
        required: true,
        refPath: "workspaceModel",
    },
    email: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
    },
    role: { type: String, enum: [...WORKSPACE_ROLES], required: true },
    invitedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true },
    status: {
        type: String,
        enum: ["pending", "accepted", "expired", "revoked"],
        default: "pending",
        required: true,
    },
    acceptedAt: Date,
    acceptedBy: { type: Schema.Types.ObjectId, ref: "User" },
}, { timestamps: true });
workspaceInvitationSchema.index({ workspaceModel: 1, workspace: 1, email: 1 }, {
    unique: true,
    partialFilterExpression: { status: "pending" },
});
export const WorkspaceInvitation = models.WorkspaceInvitation ??
    model("WorkspaceInvitation", workspaceInvitationSchema);
