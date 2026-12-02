import { model, models, Schema } from "mongoose";

const institutionSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    country: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["active", "suspended", "closed"],
      default: "active",
      required: true,
    },
    membershipRevision: { type: Number, default: 0, select: false },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export const Institution =
  models.Institution ?? model("Institution", institutionSchema);