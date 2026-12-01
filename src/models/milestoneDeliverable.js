import { model, models, Schema } from "mongoose";
const milestoneDeliverableSchema = new Schema({
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true },
    grantAward: {
        type: Schema.Types.ObjectId,
        ref: "GrantAward",
        required: true,
    },
    tranche: { type: Schema.Types.ObjectId, ref: "Tranche", required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    evidence: [{ type: Schema.Types.ObjectId, ref: "Evidence" }],
    submittedBy: { type: Schema.Types.ObjectId, ref: "User" },
    submittedAt: Date,
    status: {
        type: String,
        enum: ["draft", "submitted", "accepted", "rejected", "changes_requested"],
        default: "draft",
        required: true,
    },
}, { timestamps: true });
milestoneDeliverableSchema.index({ grantAward: 1, tranche: 1 });
export const MilestoneDeliverable = models.MilestoneDeliverable ??
    model("MilestoneDeliverable", milestoneDeliverableSchema);
