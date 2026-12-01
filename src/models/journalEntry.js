import { model, models, Schema } from "mongoose";
const journalLineSchema = new Schema({
    account: {
        type: Schema.Types.ObjectId,
        ref: "LedgerAccount",
        required: true,
    },
    debitMinor: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger,
    },
    creditMinor: {
        type: Number,
        default: 0,
        min: 0,
        validate: Number.isSafeInteger,
    },
    memo: { type: String, trim: true },
}, { _id: false });
const journalEntrySchema = new Schema({
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true },
    grantAward: { type: Schema.Types.ObjectId, ref: "GrantAward" },
    entryDate: { type: Date, required: true },
    description: { type: String, required: true, trim: true },
    currency: {
        type: String,
        required: true,
        uppercase: true,
        match: /^[A-Z]{3}$/,
    },
    lines: {
        type: [journalLineSchema],
        required: true,
        validate: {
            validator: (lines) => {
                if (!Array.isArray(lines) || lines.length < 2)
                    return false;
                let debitTotal = 0;
                let creditTotal = 0;
                for (const line of lines) {
                    const debit = line.debitMinor ?? 0;
                    const credit = line.creditMinor ?? 0;
                    if (!Number.isSafeInteger(debit) ||
                        !Number.isSafeInteger(credit) ||
                        debit < 0 ||
                        credit < 0 ||
                        (debit > 0) === (credit > 0)) {
                        return false;
                    }
                    debitTotal += debit;
                    creditTotal += credit;
                }
                return (Number.isSafeInteger(debitTotal) &&
                    Number.isSafeInteger(creditTotal) &&
                    debitTotal > 0 &&
                    debitTotal === creditTotal);
            },
            message: "Journal entry lines must have equal, positive debit and credit totals.",
        },
    },
    sourceType: {
        type: String,
        enum: ["manual", "expense"],
        default: "manual",
        required: true,
    },
    sourceId: Schema.Types.ObjectId,
    status: {
        type: String,
        enum: ["draft", "posted", "void"],
        default: "draft",
        required: true,
    },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    postedAt: Date,
}, { timestamps: true });
journalEntrySchema.index({ startup: 1, entryDate: -1 });
export const JournalEntry = models.JournalEntry ?? model("JournalEntry", journalEntrySchema);
