import { Model, model, models, Schema, Types } from "mongoose";

interface ExpenseSnapshot {
  expense: Types.ObjectId;
  expenseDate: Date;
  amountMinor: number;
  currency: string;
  category: string;
  description: string;
  evidence: Types.ObjectId[];
}

interface TrancheSubmissionRecord {
  grantAward: Types.ObjectId;
  tranche: Types.ObjectId;
  version: number;
  expenses: Types.ObjectId[];
  expenseSnapshots: ExpenseSnapshot[];
  deliverables: Types.ObjectId[];
  submittedBy: Types.ObjectId;
  submittedAt: Date;
  status: "submitted" | "in_review" | "changes_requested" | "approved" | "rejected";
}

const expenseSnapshotSchema = new Schema(
  {
    expense: {
      type: Schema.Types.ObjectId,
      ref: "Expense",
      required: true,
    },
    expenseDate: { type: Date, required: true },
    amountMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    currency: { type: String, required: true, uppercase: true },
    category: { type: String, required: true },
    description: { type: String, required: true },
    evidence: [{ type: Schema.Types.ObjectId, ref: "Evidence" }],
  },
  { _id: false },
);

const trancheSubmissionSchema = new Schema<TrancheSubmissionRecord>(
  {
    grantAward: {
      type: Schema.Types.ObjectId,
      ref: "GrantAward",
      required: true,
    },
    tranche: { type: Schema.Types.ObjectId, ref: "Tranche", required: true },
    version: { type: Number, required: true, min: 1 },
    expenses: [{ type: Schema.Types.ObjectId, ref: "Expense" }],
    expenseSnapshots: { type: [expenseSnapshotSchema], default: [] },
    deliverables: [
      { type: Schema.Types.ObjectId, ref: "MilestoneDeliverable" },
    ],
    submittedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    submittedAt: { type: Date, required: true },
    status: {
      type: String,
      enum: [
        "submitted",
        "in_review",
        "changes_requested",
        "approved",
        "rejected",
      ],
      default: "submitted",
      required: true,
    },
  },
  { timestamps: true },
);

trancheSubmissionSchema.index(
  { grantAward: 1, tranche: 1, version: 1 },
  { unique: true },
);

export const TrancheSubmission: Model<TrancheSubmissionRecord> =
  (models.TrancheSubmission as Model<TrancheSubmissionRecord> | undefined) ??
  model<TrancheSubmissionRecord>("TrancheSubmission", trancheSubmissionSchema);