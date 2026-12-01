import { model, models, Schema } from "mongoose";
import { STARTUP_ROLES } from "./roles.js";
const startupMembershipSchema = new Schema({
    startup: {
        type: Schema.Types.ObjectId,
        ref: "Startup",
        required: true,
    },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: [...STARTUP_ROLES], required: true },
    status: {
        type: String,
        enum: ["active", "suspended"],
        default: "active",
        required: true,
    },
    invitedBy: { type: Schema.Types.ObjectId, ref: "User" },
    joinedAt: { type: Date, default: Date.now },
}, { timestamps: true });
startupMembershipSchema.index({ startup: 1, user: 1 }, { unique: true });
export const StartupMembership = models.StartupMembership ??
    model("StartupMembership", startupMembershipSchema);
