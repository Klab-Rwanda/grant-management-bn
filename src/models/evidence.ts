import { model, models, Schema } from "mongoose";

const evidenceSchema = new Schema(
  {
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
    sha256: {
      type: String,
      match: /^[a-f0-9]{64}$/,
    },
  },
  { timestamps: true },
);



evidenceSchema.index({ startup: 1, createdAt: -1 });

evidenceSchema.index(
  { startup: 1, sha256: 1 },
  {
    unique: true,
    partialFilterExpression: { sha256: { $type: "string" } },
  },
);

export const Evidence = models.Evidence ?? model("Evidence", evidenceSchema);