import { model, models, Schema } from "mongoose";
const evidenceSchema = new Schema({
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true },
    grantAward: { type: Schema.Types.ObjectId, ref: "GrantAward" },
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    category: {
        type: String,
        enum: [
            "receipt",
            "invoice",
            "bank_statement",
            "deliverable",
            "agreement",
            "other",
        ],
        default: "other",
        required: true,
    },
    originalFilename: { type: String, required: true, trim: true },
    storageKey: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
}, { timestamps: true });
evidenceSchema.index({ startup: 1, createdAt: -1 });
export const Evidence = models.Evidence ?? model("Evidence", evidenceSchema);
