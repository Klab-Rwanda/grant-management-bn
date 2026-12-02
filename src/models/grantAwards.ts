import { model, models, Schema } from "mongoose";

const grantAwardSchema = new Schema(
  {
    grantProgram: {
      type: Schema.Types.ObjectId,
      ref: "GrantProgram",
      required: true,
    },
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true },
    awardedAmountMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    scheduledAmountMinor: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
      validate: Number.isSafeInteger,
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      match: /^[A-Z]{3}$/,
    },
    agreementEvidence: {
      type: Schema.Types.ObjectId,
      ref: "Evidence",
    },
    status: {
      type: String,
      enum: ["offered", "active", "completed", "suspended", "terminated"],
      default: "offered",
      required: true,
    },
    startDate: Date,
    endDate: Date,
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

grantAwardSchema.index({ startup: 1, grantProgram: 1 });

export const GrantAward =
  models.GrantAward ?? model("GrantAward", grantAwardSchema);