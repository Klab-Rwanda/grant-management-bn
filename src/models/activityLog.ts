import { model, models, Schema } from "mongoose";

const activityLogSchema = new Schema(
  {
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true },
    grantAward: { type: Schema.Types.ObjectId, ref: "GrantAward" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    title: { type: String, required: true, trim: true },
    details: { type: String, required: true, trim: true },
    activityDate: { type: Date, required: true },
  },
  { timestamps: true },
);

activityLogSchema.index({ startup: 1, activityDate: -1 });

export const ActivityLog =
  models.ActivityLog ?? model("ActivityLog", activityLogSchema);