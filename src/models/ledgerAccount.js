import { model, models, Schema } from "mongoose";
const ledgerAccountSchema = new Schema({
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    accountType: {
        type: String,
        enum: ["asset", "liability", "equity", "income", "expense"],
        required: true,
    },
    status: {
        type: String,
        enum: ["active", "archived"],
        default: "active",
        required: true,
    },
}, { timestamps: true });
ledgerAccountSchema.index({ startup: 1, code: 1 }, { unique: true });
export const LedgerAccount = models.LedgerAccount ?? model("LedgerAccount", ledgerAccountSchema);
