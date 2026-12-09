import { model, models, Schema, Types } from "mongoose";

const disbursementSchema = new Schema(
  {
    institution: {
      type: Schema.Types.ObjectId,
      ref: "Institution",
      required: true,
    },
    grantAward: {
      type: Schema.Types.ObjectId,
      ref: "GrantAward",
      required: true,
    },
    submission: {
      type: Schema.Types.ObjectId,
      ref: "TrancheSubmission",
      required: true,
    },
        tranche: {
      type: Schema.Types.ObjectId,
      ref: "Tranche",
      required: true,
    },
    proofEvidence: {
      type: Schema.Types.ObjectId,
      ref: "Evidence",
    },
    reconciledAt: Date,
       signoffs: {
      type: [{ type: Schema.Types.ObjectId, ref: "DisbursementSignoff" }],
      required: true,
      validate: {
        validator: (signoffs: Types.ObjectId[]) => signoffs.length >= 2,
        message: "At least two committee sign-offs are required",
      },
    },
    amountMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      match: /^[A-Z]{3}$/,
    },
    paymentReference: { type: String, required: true, trim: true },
        status: {
      type: String,
      enum: ["paid", "reconciled"],
      default: "paid",
      required: true,
    },
    paymentDate: { type: Date, required: true },
    recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

disbursementSchema.index(
  { institution: 1, paymentReference: 1 },
  { unique: true },
);

export const Disbursement =
  models.Disbursement ?? model("Disbursement", disbursementSchema);