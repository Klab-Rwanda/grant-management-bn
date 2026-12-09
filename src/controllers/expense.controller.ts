import type { Request, RequestHandler } from "express";
import mongoose, { Types } from "mongoose";
import { Expense } from "../models/expense";
import { JournalEntry } from "../models/journalEntry";
import { LedgerAccount } from "../models/ledgerAccount";

class ExpenseRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "ExpenseRequestError";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getStartupId(req: Request): string | undefined {
  const startupId = req.startupAccess?.startupId;

  if (!startupId || !Types.ObjectId.isValid(startupId)) {
    return undefined;
  }

  return startupId;
}

export const createExpense: RequestHandler = async (req, res, next) => {
  const startupId = getStartupId(req);
  const userId = req.auth?.userId;
  const body: unknown = req.body;

  if (!startupId || !userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (
    !isObject(body) ||
    typeof body.expenseDate !== "string" ||
    typeof body.amountMinor !== "number" ||
    !Number.isSafeInteger(body.amountMinor) ||
    body.amountMinor <= 0 ||
    typeof body.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(body.currency.trim()) ||
    typeof body.category !== "string" ||
    !body.category.trim() ||
    typeof body.description !== "string" ||
    !body.description.trim() ||
    typeof body.expenseAccountId !== "string" ||
    !Types.ObjectId.isValid(body.expenseAccountId) ||
    typeof body.paidFromAccountId !== "string" ||
    !Types.ObjectId.isValid(body.paidFromAccountId)
  ) {
    res.status(400).json({
      error:
        "Provide a date, positive whole-number amount, three-letter currency, category, description, expense account ID, and payment account ID",
    });
    return;
  }

  if (body.expenseAccountId === body.paidFromAccountId) {
    res.status(400).json({
      error: "The expense and payment accounts must be different",
    });
    return;
  }

  const expenseDate = new Date(body.expenseDate);

  if (Number.isNaN(expenseDate.getTime())) {
    res.status(400).json({ error: "Invalid expense date" });
    return;
  }

  const amountMinor = body.amountMinor;
  const currency = body.currency.trim().toUpperCase();
  const category = body.category.trim();
  const description = body.description.trim();
  const expenseAccountId = body.expenseAccountId;
  const paidFromAccountId = body.paidFromAccountId;

  const session = await mongoose.startSession();
  let createdExpenseId: Types.ObjectId | undefined;
  let createdJournalEntryId: Types.ObjectId | undefined;

  try {
    await session.withTransaction(async () => {
      const accounts = await LedgerAccount.find({
        _id: { $in: [expenseAccountId, paidFromAccountId] },
        startup: startupId,
        status: "active",
      })
        .select("_id accountType")
        .session(session)
        .lean();

      const expenseAccount = accounts.find(
        (account) => account._id.toString() === expenseAccountId,
      );
      const paymentAccount = accounts.find(
        (account) => account._id.toString() === paidFromAccountId,
      );

      if (!expenseAccount || !paymentAccount) {
        throw new ExpenseRequestError(
          "Both accounts must be active accounts belonging to this startup",
          400,
        );
      }

      if (expenseAccount.accountType !== "expense") {
        throw new ExpenseRequestError(
          "The selected expense account must have the expense account type",
          400,
        );
      }

      if (paymentAccount.accountType !== "asset") {
        throw new ExpenseRequestError(
          "The payment account must have the asset account type",
          400,
        );
      }

      const [expense] = await Expense.create(
        [
          {
            startup: startupId,
            recordedBy: userId,
            expenseDate,
            amountMinor,
            currency,
            category,
            description,
          },
        ],
        { session },
      );

      const [journalEntry] = await JournalEntry.create(
        [
          {
            startup: startupId,
            entryDate: expenseDate,
            description,
            currency,
            lines: [
              {
                account: expenseAccountId,
                debitMinor: amountMinor,
                creditMinor: 0,
              },
              {
                account: paidFromAccountId,
                debitMinor: 0,
                creditMinor: amountMinor,
              },
            ],
            sourceType: "expense",
            sourceId: expense._id,
            status: "draft",
            createdBy: userId,
          },
        ],
        { session },
      );

      expense.journalEntry = journalEntry._id;
      await expense.save({ session });

      createdExpenseId = expense._id;
      createdJournalEntryId = journalEntry._id;
    });

    if (!createdExpenseId || !createdJournalEntryId) {
      throw new Error("Expense creation did not complete");
    }

    res.status(201).json({
      expense: {
        id: createdExpenseId.toString(),
        startup: startupId,
        expenseDate,
        amountMinor,
        currency,
        category,
        description,
        journalEntry: {
          id: createdJournalEntryId.toString(),
          status: "draft",
        },
      },
    });
  } catch (error) {
    if (error instanceof ExpenseRequestError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }

    next(error);
  } finally {
    await session.endSession();
  }
};

export const listExpenses: RequestHandler = async (req, res, next) => {
  const startupId = getStartupId(req);

  if (!startupId) {
    res.status(400).json({ error: "Invalid startup ID" });
    return;
  }

  try {
    const expenses = await Expense.find({ startup: startupId })
      .populate("journalEntry", "entryDate description currency status")
      .sort({ expenseDate: -1, createdAt: -1 })
      .limit(100)
      .lean();

    res.json({ expenses });
  } catch (error) {
    next(error);
  }
};