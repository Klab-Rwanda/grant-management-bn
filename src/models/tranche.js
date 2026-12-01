import { model, models, Schema } from "mongoose";
const trancheSchema = new Schema({
    grantAward: {
        type: Schema.Types.ObjectId,
        ref: "GrantAward",
        required: true,
    },
    sequence: { type: Number, required: true, min: 1 },
    amountMinor: {
        type: Number,
        required: true,
        min: 0,
        validate: Number.isSafeInteger,
    },
    milestone: { type: String, required: true, trim: true },
    plannedDate: Date,
    status: {
        type: String,
        enum: ["scheduled", "open", "completed", "cancelled"],
        default: "scheduled",
        required: true,
    },
}, { timestamps: true });
trancheSchema.index({ grantAward: 1, sequence: 1 }, { unique: true });
export const Tranche = models.Tranche ?? model("Tranche", trancheSchema);
