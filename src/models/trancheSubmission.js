import { model, models, Schema } from "mongoose";
const trancheSubmissionSchema = new Schema({
    grantAward: {
        type: Schema.Types.ObjectId,
        ref: "GrantAward",
        required: true,
    },
    tranche: { type: Schema.Types.ObjectId, ref: "Tranche", required: true },
    version: { type: Number, required: true, min: 1 },
    expenses: [{ type: Schema.Types.ObjectId, ref: "Expense" }],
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
}, { timestamps: true });
trancheSubmissionSchema.index({ grantAward: 1, tranche: 1, version: 1 }, { unique: true });
export const TrancheSubmission = models.TrancheSubmission ??
    model("TrancheSubmission", trancheSubmissionSchema);
