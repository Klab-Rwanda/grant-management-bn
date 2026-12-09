import { model, models, Schema } from "mongoose";

const expenseCategoryRuleSchema = new Schema(
  {
    category: { type: String, required: true, trim: true },
    maxPercent: { type: Number, required: true, min: 0, max: 100 },
  },
  { _id: false },
);

const grantProgramSchema = new Schema(
  {
    institution: {
      type: Schema.Types.ObjectId,
      ref: "Institution",
      required: true,
    },
    code: { type: String, required: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    budgetMinor: {
      type: Number,
      required: true,
      min: 1,
      validate: Number.isSafeInteger,
    },
    currency: {
      type: String,
      required: true,
      uppercase: true,
      match: /^[A-Z]{3}$/,
    },
    eligibleExpenseCategories: {
      type: [expenseCategoryRuleSchema],
      required: true,
      validate: {
        validator: (rules: { maxPercent: number }[]) =>
          rules.length > 0 &&
          rules.reduce((total, rule) => total + rule.maxPercent, 0) <= 100,
        message: "Expense category limits must total no more than 100%",
      },
    },
    allowedVariancePercent: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
    applicationOpensAt: { type: Date, required: true },
    applicationClosesAt: { type: Date, required: true },
    status: {
      type: String,
      enum: ["draft", "open", "closed", "archived"],
      default: "draft",
      required: true,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

grantProgramSchema.index({ institution: 1, code: 1 }, { unique: true });

export const GrantProgram =
  models.GrantProgram ?? model("GrantProgram", grantProgramSchema);