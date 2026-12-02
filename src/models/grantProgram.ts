import { model, models, Schema } from "mongoose";

const grantProgramSchema = new Schema(
  {
    institution: {
      type: Schema.Types.ObjectId,
      ref: "Institution",
      required: true,
    },
    fund: { type: Schema.Types.ObjectId, ref: "Fund", required: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    budgetMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    allocatedAmountMinor: {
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
    applicationOpensAt: Date,
    applicationClosesAt: Date,
    status: {
      type: String,
      enum: ["draft", "open", "closed", "archived"],
      default: "draft",
      required: true,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

grantProgramSchema.index({ institution: 1, code: 1 }, { unique: true });

export const GrantProgram =
  models.GrantProgram ?? model("GrantProgram", grantProgramSchema);