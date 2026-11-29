import { model, models, Schema } from "mongoose";

const auditEventSchema = new Schema(
  {
    scopeType: {
      type: String,
      enum: ["startup", "institution", "platform"],
      required: true,
    },
    scopeId: Schema.Types.ObjectId,
    actor: { type: Schema.Types.ObjectId, ref: "User" },
    action: { type: String, required: true, trim: true },
    entityType: { type: String, required: true, trim: true },
    entityId: Schema.Types.ObjectId,
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

auditEventSchema.index({ scopeType: 1, scopeId: 1, createdAt: -1 });

export const AuditEvent =
  models.AuditEvent ?? model("AuditEvent", auditEventSchema);