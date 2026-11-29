import { model, models, Schema } from "mongoose";
import { INSTITUTION_ROLES } from "./roles.js";

const institutionMembershipSchema = new Schema(
  {
    institution: {
      type: Schema.Types.ObjectId,
      ref: "Institution",
      required: true,
    },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, enum: [...INSTITUTION_ROLES], required: true },
    status: {
      type: String,
      enum: ["active", "suspended"],
      default: "active",
      required: true,
    },
    invitedBy: { type: Schema.Types.ObjectId, ref: "User" },
    joinedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

institutionMembershipSchema.index(
  { institution: 1, user: 1 },
  { unique: true },
);

export const InstitutionMembership =
  models.InstitutionMembership ??
  model("InstitutionMembership", institutionMembershipSchema);