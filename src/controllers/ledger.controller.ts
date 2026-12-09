import type { Request, RequestHandler } from "express";
import mongoose, { Types } from "mongoose";
import { JournalEntry } from "../models/journalEntry";
import { LedgerAccount } from "../models/ledgerAccount";

const STARTUP_CHART_OF_ACCOUNTS = [
  { code: "1000", name: "Cash and Bank", accountType: "asset" },
  { code: "1100", name: "Accounts Receivable", accountType: "asset" },
  { code: "1500", name: "Equipment", accountType: "asset" },
  { code: "2000", name: "Accounts Payable", accountType: "liability" },
  { code: "2100", name: "Taxes Payable", accountType: "liability" },
  { code: "3000", name: "Founder Capital", accountType: "equity" },
  { code: "4000", name: "Grant Income", accountType: "income" },
  { code: "4100", name: "Other Income", accountType: "income" },
  {
    code: "5000",
    name: "Salaries and Contractors",
    accountType: "expense",
  },
  { code: "5100", name: "Cloud and Software", accountType: "expense" },
  { code: "5200", name: "Research and Development", accountType: "expense" },
  { code: "5300", name: "Marketing", accountType: "expense" },
  { code: "5400", name: "Travel", accountType: "expense" },
] as const;

const VALID_ACCOUNT_TYPES = [
  "asset",
  "liability",
  "equity",
  "income",
  "expense",
] as const;

type JournalLineInput = {
  accountId: string;
  debitMinor: number;
  creditMinor: number;
  memo?: string;
};

type ParsedJournalLines =
  | { ok: true; lines: JournalLineInput[] }
  | { ok: false; error: string };

class LedgerRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "LedgerRequestError";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function getStartupId(req: Request): string | undefined {
  const startupId = req.startupAccess?.startupId;

  if (!startupId || !Types.ObjectId.isValid(startupId)) {
    return undefined;
  }

  return startupId;
}

function parseJournalLines(rawLines: unknown): ParsedJournalLines {
  if (!Array.isArray(rawLines) || rawLines.length < 2) {
    return {
      ok: false,
      error: "At least two journal lines are required",
    };
  }

  const lines: JournalLineInput[] = [];
  let debitTotal = 0;
  let creditTotal = 0;

  for (const rawLine of rawLines) {
    if (!isObject(rawLine)) {
      return {
        ok: false,
        error: "Each journal line must be an object",
      };
    }

    const accountId = rawLine.accountId;
    const debitMinor = rawLine.debitMinor;
    const creditMinor = rawLine.creditMinor;
    const memo = rawLine.memo;

    if (
      typeof accountId !== "string" ||
      !Types.ObjectId.isValid(accountId) ||
      typeof debitMinor !== "number" ||
      !Number.isSafeInteger(debitMinor) ||
      typeof creditMinor !== "number" ||
      !Number.isSafeInteger(creditMinor) ||
      debitMinor < 0 ||
      creditMinor < 0 ||
      (debitMinor > 0) === (creditMinor > 0) ||
      (memo !== undefined && typeof memo !== "string")
    ) {
      return {
        ok: false,
        error:
          "Each journal line needs a valid account, a non-negative whole-number debit or credit, and an optional text memo",
      };
    }

    debitTotal += debitMinor;
    creditTotal += creditMinor;

    lines.push({
      accountId,
      debitMinor,
      creditMinor,
      memo: typeof memo === "string" ? memo.trim() : undefined,
    });
  }

  if (
    !Number.isSafeInteger(debitTotal) ||
    !Number.isSafeInteger(creditTotal) ||
    debitTotal <= 0 ||
    debitTotal !== creditTotal
  ) {
    return {
      ok: false,
      error: "Journal entry debits and credits must be equal and greater than zero",
    };
  }

  return { ok: true, lines };
}

async function ensureActiveAccountsBelongToStartup(
  accountIds: string[],
  startupId: string,
  session?: mongoose.ClientSession,
): Promise<void> {
  const uniqueAccountIds = [...new Set(accountIds)];

  const query = LedgerAccount.countDocuments({
    _id: { $in: uniqueAccountIds },
    startup: startupId,
    status: "active",
  });

  if (session) {
    query.session(session);
  }

  const count = await query;

  if (count !== uniqueAccountIds.length) {
    throw new LedgerRequestError(
      "Every journal line must use an active account belonging to this startup",
      400,
    );
  }
}

export const initializeChartOfAccounts: RequestHandler = async (
  req,
  res,
  next,
) => {
  const startupId = getStartupId(req);

  if (!startupId) {
    res.status(400).json({ error: "Invalid startup ID" });
    return;
  }

  try {
    await LedgerAccount.bulkWrite(
      STARTUP_CHART_OF_ACCOUNTS.map((account) => ({
        updateOne: {
          filter: { startup: startupId, code: account.code },
          update: {
            $setOnInsert: {
              startup: startupId,
              ...account,
              status: "active",
            },
          },
          upsert: true,
        },
      })),
    );

    const accounts = await LedgerAccount.find({ startup: startupId })
      .sort({ code: 1 })
      .lean();

    res.status(200).json({ accounts });
  } catch (error) {
    next(error);
  }
};

export const listLedgerAccounts: RequestHandler = async (req, res, next) => {
  const startupId = getStartupId(req);

  if (!startupId) {
    res.status(400).json({ error: "Invalid startup ID" });
    return;
  }

  try {
    const accounts = await LedgerAccount.find({ startup: startupId })
      .sort({ code: 1 })
      .lean();

    res.json({ accounts });
  } catch (error) {
    next(error);
  }
};

export const createLedgerAccount: RequestHandler = async (req, res, next) => {
  const startupId = getStartupId(req);
  const body: unknown = req.body;

  if (!startupId) {
    res.status(400).json({ error: "Invalid startup ID" });
    return;
  }

  if (
    !isObject(body) ||
    typeof body.code !== "string" ||
    !body.code.trim() ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    typeof body.accountType !== "string" ||
    !VALID_ACCOUNT_TYPES.includes(
      body.accountType as (typeof VALID_ACCOUNT_TYPES)[number],
    )
  ) {
    res.status(400).json({
      error: "Provide an account code, name, and valid account type",
    });
    return;
  }

  const code = body.code.trim();
  const name = body.name.trim();
  const accountType = body.accountType;

  try {
    const account = await LedgerAccount.create({
      startup: startupId,
      code,
      name,
      accountType,
      status: "active",
    });

    res.status(201).json({ account });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        error: "An account with that code already exists for this startup",
      });
      return;
    }

    next(error);
  }
};

export const archiveLedgerAccount: RequestHandler = async (
  req,
  res,
  next,
) => {
  const startupId = getStartupId(req);
  const accountId = req.params.accountId;

  if (!startupId) {
    res.status(400).json({ error: "Invalid startup ID" });
    return;
  }

  if (!accountId || !Types.ObjectId.isValid(accountId)) {
    res.status(400).json({ error: "Invalid account ID" });
    return;
  }

  try {
    const account = await LedgerAccount.findOne({
      _id: accountId,
      startup: startupId,
    });

    if (!account) {
      res.status(404).json({ error: "Ledger account not found" });
      return;
    }

    if (account.status === "archived") {
      res.status(409).json({ error: "Ledger account is already archived" });
      return;
    }

    account.status = "archived";
    await account.save();

    res.json({ account });
  } catch (error) {
    next(error);
  }
};

export const createJournalEntry: RequestHandler = async (
  req,
  res,
  next,
) => {
  const startupId = getStartupId(req);
  const userId = req.auth?.userId;
  const body: unknown = req.body;

  if (!startupId || !userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (
    !isObject(body) ||
    typeof body.description !== "string" ||
    !body.description.trim() ||
    typeof body.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(body.currency.trim()) ||
    typeof body.entryDate !== "string"
  ) {
    res.status(400).json({
      error: "Provide a description, three-letter currency, and entry date",
    });
    return;
  }

  const description = body.description.trim();
  const currency = body.currency.trim().toUpperCase();
  const entryDate = new Date(body.entryDate);

  if (Number.isNaN(entryDate.getTime())) {
    res.status(400).json({ error: "Invalid entry date" });
    return;
  }

  const parsed = parseJournalLines(body.lines);

  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const journalLines = parsed.lines;
  const session = await mongoose.startSession();
  let createdEntryId: Types.ObjectId | undefined;

  try {
    await session.withTransaction(async () => {
      await ensureActiveAccountsBelongToStartup(
        journalLines.map((line) => line.accountId),
        startupId,
        session,
      );

      const [entry] = await JournalEntry.create(
        [
          {
            startup: startupId,
            entryDate,
            description,
            currency,
            lines: journalLines.map((line) => ({
              account: line.accountId,
              debitMinor: line.debitMinor,
              creditMinor: line.creditMinor,
              memo: line.memo,
            })),
            status: "draft",
            createdBy: userId,
          },
        ],
        { session },
      );

      createdEntryId = entry._id;
    });

    if (!createdEntryId) {
      throw new Error("Journal entry creation did not complete");
    }

    const createdEntry = await JournalEntry.findOne({
      _id: createdEntryId,
      startup: startupId,
    }).lean();

    if (!createdEntry) {
      throw new Error("Created journal entry could not be retrieved");
    }

    res.status(201).json({ journalEntry: createdEntry });
  } catch (error) {
    if (error instanceof LedgerRequestError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }

    next(error);
  } finally {
    await session.endSession();
  }
};

export const postJournalEntry: RequestHandler = async (req, res, next) => {
  const startupId = getStartupId(req);
  const entryId = req.params.entryId;

  if (!startupId) {
    res.status(400).json({ error: "Invalid startup ID" });
    return;
  }

  if (!entryId || !Types.ObjectId.isValid(entryId)) {
    res.status(400).json({ error: "Invalid journal entry ID" });
    return;
  }

  const session = await mongoose.startSession();
  let postedEntryId: Types.ObjectId | undefined;

  try {
    await session.withTransaction(async () => {
      const entry = await JournalEntry.findOne({
        _id: entryId,
        startup: startupId,
      }).session(session);

      if (!entry) {
        throw new LedgerRequestError("Journal entry not found", 404);
      }

      if (entry.status !== "draft") {
        throw new LedgerRequestError(
          "Only draft journal entries can be posted",
          409,
        );
      }

      await ensureActiveAccountsBelongToStartup(
        entry.lines.map((line) => String(line.account)),
        startupId,
        session,
      );

      const updatedEntry = await JournalEntry.findOneAndUpdate(
        {
          _id: entryId,
          startup: startupId,
          status: "draft",
        },
        {
          $set: {
            status: "posted",
            postedAt: new Date(),
          },
        },
        {
          new: true,
          runValidators: true,
          session,
        },
      );

      if (!updatedEntry) {
        throw new LedgerRequestError(
          "Journal entry is no longer a draft",
          409,
        );
      }

      postedEntryId = updatedEntry._id;
    });

    if (!postedEntryId) {
      throw new Error("Journal entry posting did not complete");
    }

    const postedEntry = await JournalEntry.findOne({
      _id: postedEntryId,
      startup: startupId,
    }).lean();

    if (!postedEntry) {
      throw new Error("Posted journal entry could not be retrieved");
    }

    res.json({ journalEntry: postedEntry });
  } catch (error) {
    if (error instanceof LedgerRequestError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }

    next(error);
  } finally {
    await session.endSession();
  }
};

export const listJournalEntries: RequestHandler = async (
  req,
  res,
  next,
) => {
  const startupId = getStartupId(req);

  if (!startupId) {
    res.status(400).json({ error: "Invalid startup ID" });
    return;
  }

  const status = req.query.status;

  if (
    status !== undefined &&
    (typeof status !== "string" ||
      !["draft", "posted", "void"].includes(status))
  ) {
    res.status(400).json({ error: "Invalid journal entry status filter" });
    return;
  }

  const rawLimit = req.query.limit;
  const rawPage = req.query.page;

  if (
    (rawLimit !== undefined &&
      (typeof rawLimit !== "string" || !/^\d+$/.test(rawLimit))) ||
    (rawPage !== undefined &&
      (typeof rawPage !== "string" || !/^\d+$/.test(rawPage)))
  ) {
    res.status(400).json({
      error: "Page and limit must be positive integers",
    });
    return;
  }

  const limit = rawLimit === undefined ? 50 : Number(rawLimit);
  const page = rawPage === undefined ? 1 : Number(rawPage);

  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isSafeInteger(page) ||
    page < 1
  ) {
    res.status(400).json({
      error: "Limit must be 1-100 and page must be a positive integer",
    });
    return;
  }

  try {
    const filter: { startup: string; status?: string } = {
      startup: startupId,
    };

    if (typeof status === "string") {
      filter.status = status;
    }

    const [entries, total] = await Promise.all([
      JournalEntry.find(filter)
        .populate("lines.account", "code name accountType status")
        .sort({ entryDate: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      JournalEntry.countDocuments(filter),
    ]);

    res.json({
      entries,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getAccountBalances: RequestHandler = async (
  req,
  res,
  next,
) => {
  const startupId = getStartupId(req);

  if (!startupId) {
    res.status(400).json({ error: "Invalid startup ID" });
    return;
  }

  try {
    const [accounts, totals] = await Promise.all([
      LedgerAccount.find({ startup: startupId }).sort({ code: 1 }).lean(),
      JournalEntry.aggregate<{
        _id: Types.ObjectId;
        debitMinor: number;
        creditMinor: number;
      }>([
        {
          $match: {
            startup: new Types.ObjectId(startupId),
            status: "posted",
          },
        },
        { $unwind: "$lines" },
        {
          $group: {
            _id: "$lines.account",
            debitMinor: { $sum: "$lines.debitMinor" },
            creditMinor: { $sum: "$lines.creditMinor" },
          },
        },
      ]),
    ]);

    const totalsByAccount = new Map(
      totals.map((total) => [total._id.toString(), total]),
    );

    const balances = accounts.map((account) => {
      const total = totalsByAccount.get(account._id.toString());
      const debitMinor = total?.debitMinor ?? 0;
      const creditMinor = total?.creditMinor ?? 0;
      const debitNormal =
        account.accountType === "asset" || account.accountType === "expense";

      return {
        accountId: account._id.toString(),
        code: account.code,
        name: account.name,
        accountType: account.accountType,
        status: account.status,
        debitMinor,
        creditMinor,
        balanceMinor: debitNormal
          ? debitMinor - creditMinor
          : creditMinor - debitMinor,
      };
    });

    res.json({ balances });
  } catch (error) {
    next(error);
  }
};