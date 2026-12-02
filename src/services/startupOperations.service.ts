import mongoose from "mongoose";
import { ActivityLog } from "../models/activityLog";
import { AuditEvent } from "../models/auditEvent";
import { Expense } from "../models/expense";
import { Evidence } from "../models/evidence";
import { GrantAward } from "../models/grantAwards";
import { JournalEntry } from "../models/journalEntry";
import { LedgerAccount } from "../models/ledgerAccount";
import { MilestoneDeliverable } from "../models/milestoneDeliverable";
import { StartupMembership } from "../models/startupMembers";
import { TeamTask } from "../models/teamTask";
import { Tranche } from "../models/tranche";

export class StartupOperationsServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "StartupOperationsServiceError";
  }
}

async function writeAudit(
  startupId: string,
  actorId: string,
  action: string,
  entityType: string,
  entityId: mongoose.Types.ObjectId,
  session: mongoose.ClientSession,
): Promise<void> {
  await AuditEvent.create(
    [{
      scopeType: "startup",
      scopeId: startupId,
      actor: actorId,
      action,
      entityType,
      entityId,
    }],
    { session },
  );
}

export async function listStartupGrantAwards(
  startupId: string,
  page: number,
  limit: number,
) {
  const filter = { startup: startupId };
  const [awards, total] = await Promise.all([
    GrantAward.find(filter)
      .select("grantProgram awardedAmountMinor scheduledAmountMinor currency status startDate endDate createdAt")
      .populate({
        path: "grantProgram",
        select: "code name institution",
        populate: { path: "institution", select: "name slug" },
      })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    GrantAward.countDocuments(filter),
  ]);
  return { awards, pagination: { page, limit, total } };
}

export async function acceptGrantAward(
  startupId: string,
  actorId: string,
  grantAwardId: string,
) {
  const session = await mongoose.startSession();
  let award: InstanceType<typeof GrantAward> | null = null;
  try {
    await session.withTransaction(async () => {
      award = await GrantAward.findOneAndUpdate(
        {
          _id: grantAwardId,
          startup: startupId,
          status: "offered",
        },
        { $set: { status: "active" } },
        { new: true, session },
      );
      if (!award) {
        const existing = await GrantAward.findOne({
          _id: grantAwardId,
          startup: startupId,
        }).session(session);
        if (!existing) {
          throw new StartupOperationsServiceError("Grant award not found", 404);
        }
        throw new StartupOperationsServiceError(
          "Only an offered grant can be accepted",
          409,
        );
      }

      const firstTranche = await Tranche.findOne({
        grantAward: award._id,
        status: "scheduled",
      })
        .sort({ sequence: 1 })
        .session(session);
      if (!firstTranche) {
        throw new StartupOperationsServiceError(
          "The grant cannot be accepted until at least one tranche is scheduled",
          409,
        );
      }
      firstTranche.status = "open";
      await firstTranche.save({ session });

      await writeAudit(
        startupId,
        actorId,
        "grant_award.accepted",
        "GrantAward",
        award._id,
        session,
      );
    });
  } finally {
    await session.endSession();
  }
  if (!award) throw new Error("Grant acceptance did not complete");
  return award;
}

export async function listStartupTranches(
  startupId: string,
  grantAwardId: string,
) {
  const awardExists = await GrantAward.exists({
    _id: grantAwardId,
    startup: startupId,
  });
  if (!awardExists) {
    throw new StartupOperationsServiceError("Grant award not found", 404);
  }
  return Tranche.find({ grantAward: grantAwardId })
    .sort({ sequence: 1 })
    .lean();
}

export async function listLedgerAccounts(
  startupId: string,
  page: number,
  limit: number,
) {
  const filter = { startup: startupId };
  const [accounts, total] = await Promise.all([
    LedgerAccount.find(filter)
      .sort({ code: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    LedgerAccount.countDocuments(filter),
  ]);
  return { accounts, pagination: { page, limit, total } };
}

export async function createLedgerAccount(input: {
  startupId: string;
  actorId: string;
  code: string;
  name: string;
  accountType: "asset" | "liability" | "equity" | "income" | "expense";
}) {
  const session = await mongoose.startSession();
  let account: InstanceType<typeof LedgerAccount> | undefined;
  try {
    await session.withTransaction(async () => {
      const [created] = await LedgerAccount.create(
        [{
          startup: input.startupId,
          code: input.code.trim(),
          name: input.name.trim(),
          accountType: input.accountType,
        }],
        { session },
      );
      await writeAudit(
        input.startupId,
        input.actorId,
        "ledger_account.created",
        "LedgerAccount",
        created._id,
        session,
      );
      account = created;
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      throw new StartupOperationsServiceError("An account with that code already exists", 409);
    }
    throw error;
  } finally {
    await session.endSession();
  }
  if (!account) throw new Error("Ledger account creation did not complete");
  return account;
}

export async function listJournalEntries(
  startupId: string,
  page: number,
  limit: number,
) {
  const filter = { startup: startupId };
  const [entries, total] = await Promise.all([
    JournalEntry.find(filter)
      .populate("lines.account", "code name accountType")
      .sort({ entryDate: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    JournalEntry.countDocuments(filter),
  ]);
  return { entries, pagination: { page, limit, total } };
}

export async function createJournalEntry(input: {
  startupId: string;
  actorId: string;
  grantAwardId?: string;
  entryDate: Date;
  description: string;
  currency: string;
  lines: Array<{
    accountId: string;
    debitMinor: number;
    creditMinor: number;
    memo?: string;
  }>;
}) {
  const session = await mongoose.startSession();
  let entry: InstanceType<typeof JournalEntry> | undefined;
  try {
    await session.withTransaction(async () => {
      if (input.grantAwardId) {
        const awardExists = await GrantAward.exists({
          _id: input.grantAwardId,
          startup: input.startupId,
        }).session(session);
        if (!awardExists) {
          throw new StartupOperationsServiceError("Grant award not found", 404);
        }
      }

      const accountIds = [...new Set(input.lines.map((line) => line.accountId))];
      const accounts = await LedgerAccount.find({
        _id: { $in: accountIds },
        startup: input.startupId,
        status: "active",
      })
        .select("_id")
        .session(session)
        .lean();
      if (accounts.length !== accountIds.length) {
        throw new StartupOperationsServiceError(
          "Every journal line must use an active account in this startup",
          400,
        );
      }

      const lines = input.lines.map((line) => ({
        account: line.accountId,
        debitMinor: line.debitMinor,
        creditMinor: line.creditMinor,
        memo: line.memo?.trim(),
      }));
      const debitTotal = lines.reduce((sum, line) => sum + line.debitMinor, 0);
      const creditTotal = lines.reduce((sum, line) => sum + line.creditMinor, 0);
      if (
        lines.length < 2 ||
        !Number.isSafeInteger(debitTotal) ||
        debitTotal <= 0 ||
        debitTotal !== creditTotal ||
        lines.some((line) =>
          !Number.isSafeInteger(line.debitMinor) ||
          !Number.isSafeInteger(line.creditMinor) ||
          line.debitMinor < 0 ||
          line.creditMinor < 0 ||
          ((line.debitMinor > 0) === (line.creditMinor > 0))
        )
      ) {
        throw new StartupOperationsServiceError(
          "Journal lines must have positive, balanced debit and credit totals",
          400,
        );
      }

      const [created] = await JournalEntry.create(
        [{
          startup: input.startupId,
          grantAward: input.grantAwardId,
          entryDate: input.entryDate,
          description: input.description.trim(),
          currency: input.currency.trim().toUpperCase(),
          lines,
          sourceType: "manual",
          status: "draft",
          createdBy: input.actorId,
        }],
        { session },
      );
      await writeAudit(
        input.startupId,
        input.actorId,
        "journal_entry.created",
        "JournalEntry",
        created._id,
        session,
      );
      entry = created;
    });
  } finally {
    await session.endSession();
  }
  if (!entry) throw new Error("Journal entry creation did not complete");
  return entry;
}

export async function postJournalEntry(
  startupId: string,
  actorId: string,
  entryId: string,
) {
  const session = await mongoose.startSession();
  let entry: InstanceType<typeof JournalEntry> | null = null;
  try {
    await session.withTransaction(async () => {
      entry = await JournalEntry.findOne({
        _id: entryId,
        startup: startupId,
      }).session(session);
      if (!entry) {
        throw new StartupOperationsServiceError("Journal entry not found", 404);
      }
      if (entry.status !== "draft") {
        throw new StartupOperationsServiceError(
          "Only draft journal entries can be posted",
          409,
        );
      }
      entry.status = "posted";
      entry.postedAt = new Date();
      await entry.save({ session });
      await writeAudit(
        startupId,
        actorId,
        "journal_entry.posted",
        "JournalEntry",
        entry._id,
        session,
      );
    });
  } finally {
    await session.endSession();
  }
  if (!entry) throw new Error("Journal posting did not complete");
  return entry;
}

export async function listExpenses(
  startupId: string,
  page: number,
  limit: number,
) {
  const filter = { startup: startupId };
  const [expenses, total] = await Promise.all([
    Expense.find(filter)
      .populate("grantAward", "awardedAmountMinor currency status")
      .populate("journalEntry", "entryDate description status")
      .populate("evidence", "category originalFilename mimeType sizeBytes createdAt")
      .sort({ expenseDate: -1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Expense.countDocuments(filter),
  ]);
  return { expenses, pagination: { page, limit, total } };
}

export async function createExpense(input: {
  startupId: string;
  actorId: string;
  journalEntryId: string;
  grantAwardId?: string;
  expenseDate: Date;
  amountMinor: number;
  currency: string;
  category: string;
  description: string;
  evidenceIds: string[];
}) {
  const session = await mongoose.startSession();
  let expense: InstanceType<typeof Expense> | undefined;
  try {
    await session.withTransaction(async () => {
      const journal = await JournalEntry.findOne({
        _id: input.journalEntryId,
        startup: input.startupId,
        status: "posted",
        currency: input.currency.trim().toUpperCase(),
      }).session(session);
      if (!journal) {
        throw new StartupOperationsServiceError(
          "A posted journal entry in the same currency is required",
          400,
        );
      }
      if (
        (input.grantAwardId && journal.grantAward?.toString() !== input.grantAwardId) ||
        (!input.grantAwardId && journal.grantAward)
      ) {
        throw new StartupOperationsServiceError(
          "The expense and journal entry must reference the same grant",
          400,
        );
      }
      if (await Expense.exists({ journalEntry: journal._id }).session(session)) {
        throw new StartupOperationsServiceError(
          "That journal entry is already linked to an expense",
          409,
        );
      }

      const journalAccountIds = [...new Set(
        journal.lines.map((line) => line.account.toString()),
      )];
      const journalAccounts = await LedgerAccount.find({
        _id: { $in: journalAccountIds },
        startup: input.startupId,
      })
        .select("_id accountType")
        .session(session)
        .lean();
      if (journalAccounts.length !== journalAccountIds.length) {
        throw new StartupOperationsServiceError(
          "Journal entry accounts are not valid for this startup",
          400,
        );
      }
      const accountTypes = new Map(
        journalAccounts.map((account) => [account._id.toString(), account.accountType]),
      );
      const expenseDebitMinor = journal.lines.reduce(
        (sum, line) =>
          accountTypes.get(line.account.toString()) === "expense"
            ? sum + line.debitMinor
            : sum,
        0,
      );
      if (!Number.isSafeInteger(expenseDebitMinor) || expenseDebitMinor !== input.amountMinor) {
        throw new StartupOperationsServiceError(
          "Expense amount must match the journal entry's expense debits",
          400,
        );
      }

      if (input.grantAwardId) {
        const awardExists = await GrantAward.exists({
          _id: input.grantAwardId,
          startup: input.startupId,
        }).session(session);
        if (!awardExists) {
          throw new StartupOperationsServiceError("Grant award not found", 404);
        }
      }

      if (input.evidenceIds.length > 0) {
        const evidence = await Evidence.find({
          _id: { $in: input.evidenceIds },
          startup: input.startupId,
          ...(input.grantAwardId ? { $or: [{ grantAward: input.grantAwardId }, { grantAward: { $exists: false } }] } : {}),
        })
          .select("_id")
          .session(session)
          .lean();
        if (evidence.length !== input.evidenceIds.length) {
          throw new StartupOperationsServiceError(
            "Evidence must belong to this startup and grant",
            400,
          );
        }
      }

      const [created] = await Expense.create(
        [{
          startup: input.startupId,
          grantAward: input.grantAwardId,
          recordedBy: input.actorId,
          journalEntry: journal._id,
          expenseDate: input.expenseDate,
          amountMinor: input.amountMinor,
          currency: input.currency.trim().toUpperCase(),
          category: input.category.trim(),
          description: input.description.trim(),
          evidence: input.evidenceIds,
        }],
        { session },
      );
      await writeAudit(
        input.startupId,
        input.actorId,
        "expense.recorded",
        "Expense",
        created._id,
        session,
      );
      expense = created;
    });
  } finally {
    await session.endSession();
  }
  if (!expense) throw new Error("Expense creation did not complete");
  return expense;
}

export async function listActivityLogs(
  startupId: string,
  page: number,
  limit: number,
) {
  const filter = { startup: startupId };
  const [activities, total] = await Promise.all([
    ActivityLog.find(filter)
      .populate("createdBy", "name email")
      .populate("grantAward", "awardedAmountMinor currency status")
      .sort({ activityDate: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ActivityLog.countDocuments(filter),
  ]);
  return { activities, pagination: { page, limit, total } };
}

export async function createActivityLog(input: {
  startupId: string;
  actorId: string;
  grantAwardId?: string;
  title: string;
  details: string;
  activityDate: Date;
}) {
  const session = await mongoose.startSession();
  let activity: InstanceType<typeof ActivityLog> | undefined;
  try {
    await session.withTransaction(async () => {
      if (input.grantAwardId && !(await GrantAward.exists({
        _id: input.grantAwardId,
        startup: input.startupId,
      }).session(session))) {
        throw new StartupOperationsServiceError("Grant award not found", 404);
      }
      const [created] = await ActivityLog.create(
        [{
          startup: input.startupId,
          grantAward: input.grantAwardId,
          createdBy: input.actorId,
          title: input.title.trim(),
          details: input.details.trim(),
          activityDate: input.activityDate,
        }],
        { session },
      );
      await writeAudit(
        input.startupId,
        input.actorId,
        "activity_log.created",
        "ActivityLog",
        created._id,
        session,
      );
      activity = created;
    });
  } finally {
    await session.endSession();
  }
  if (!activity) throw new Error("Activity log creation did not complete");
  return activity;
}

export async function listMilestoneDeliverables(
  startupId: string,
  grantAwardId: string,
  trancheId: string,
) {
  const trancheExists = await Tranche.exists({
    _id: trancheId,
    grantAward: grantAwardId,
  });
  const awardExists = await GrantAward.exists({
    _id: grantAwardId,
    startup: startupId,
  });
  if (!trancheExists || !awardExists) {
    throw new StartupOperationsServiceError("Grant tranche not found", 404);
  }
  return MilestoneDeliverable.find({
    startup: startupId,
    grantAward: grantAwardId,
    tranche: trancheId,
  })
    .populate("evidence", "category originalFilename mimeType sizeBytes createdAt")
    .sort({ createdAt: -1 })
    .lean();
}

export async function createMilestoneDeliverable(input: {
  startupId: string;
  actorId: string;
  grantAwardId: string;
  trancheId: string;
  title: string;
  description: string;
  evidenceIds: string[];
}) {
  const session = await mongoose.startSession();
  let deliverable: InstanceType<typeof MilestoneDeliverable> | undefined;
  try {
    await session.withTransaction(async () => {
      const [awardExists, trancheExists] = await Promise.all([
        GrantAward.exists({ _id: input.grantAwardId, startup: input.startupId }).session(session),
        Tranche.exists({ _id: input.trancheId, grantAward: input.grantAwardId }).session(session),
      ]);
      if (!awardExists || !trancheExists) {
        throw new StartupOperationsServiceError("Grant tranche not found", 404);
      }
      if (input.evidenceIds.length) {
        const count = await Evidence.countDocuments({
          _id: { $in: input.evidenceIds },
          startup: input.startupId,
        }).session(session);
        if (count !== input.evidenceIds.length) {
          throw new StartupOperationsServiceError(
            "Evidence must belong to this startup",
            400,
          );
        }
      }
      const [created] = await MilestoneDeliverable.create(
        [{
          startup: input.startupId,
          grantAward: input.grantAwardId,
          tranche: input.trancheId,
          title: input.title.trim(),
          description: input.description.trim(),
          evidence: input.evidenceIds,
          submittedBy: input.actorId,
          submittedAt: new Date(),
          status: "submitted",
        }],
        { session },
      );
      await writeAudit(
        input.startupId,
        input.actorId,
        "milestone_deliverable.submitted",
        "MilestoneDeliverable",
        created._id,
        session,
      );
      deliverable = created;
    });
  } finally {
    await session.endSession();
  }
  if (!deliverable) throw new Error("Deliverable submission did not complete");
  return deliverable;
}

export async function listTeamTasks(
  startupId: string,
  page: number,
  limit: number,
) {
  const filter = { startup: startupId };
  const [tasks, total] = await Promise.all([
    TeamTask.find(filter)
      .populate("assignedTo", "name email")
      .populate("assignedBy", "name email")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    TeamTask.countDocuments(filter),
  ]);
  return { tasks, pagination: { page, limit, total } };
}

export async function createTeamTask(input: {
  startupId: string;
  actorId: string;
  assignedTo: string;
  title: string;
  description?: string;
  dueDate?: Date;
}) {
  const session = await mongoose.startSession();
  let task: InstanceType<typeof TeamTask> | undefined;
  try {
    await session.withTransaction(async () => {
      const member = await StartupMembership.exists({
        startup: input.startupId,
        user: input.assignedTo,
        status: "active",
      }).session(session);
      if (!member) {
        throw new StartupOperationsServiceError(
          "The assignee must be an active member of this startup",
          400,
        );
      }
      const [created] = await TeamTask.create(
        [{
          startup: input.startupId,
          assignedTo: input.assignedTo,
          assignedBy: input.actorId,
          title: input.title.trim(),
          description: input.description?.trim(),
          dueDate: input.dueDate,
          status: "open",
        }],
        { session },
      );
      await writeAudit(
        input.startupId,
        input.actorId,
        "team_task.created",
        "TeamTask",
        created._id,
        session,
      );
      task = created;
    });
  } finally {
    await session.endSession();
  }
  if (!task) throw new Error("Team task creation did not complete");
  return task;
}

export async function updateTeamTaskStatus(
  startupId: string,
  actorId: string,
  taskId: string,
  status: "open" | "in_progress" | "completed" | "cancelled",
  canManage: boolean,
) {
  const session = await mongoose.startSession();
  let task: InstanceType<typeof TeamTask> | null = null;
  try {
    await session.withTransaction(async () => {
      task = await TeamTask.findOne({ _id: taskId, startup: startupId }).session(session);
      if (!task) {
        throw new StartupOperationsServiceError("Team task not found", 404);
      }
      if (!canManage && task.assignedTo.toString() !== actorId) {
        throw new StartupOperationsServiceError(
          "Only the assignee or a workspace manager can update this task",
          403,
        );
      }
      task.status = status;
      task.completedAt = status === "completed" ? new Date() : undefined;
      await task.save({ session });
      await writeAudit(
        startupId,
        actorId,
        "team_task.status_updated",
        "TeamTask",
        task._id,
        session,
      );
    });
  } finally {
    await session.endSession();
  }
  if (!task) throw new StartupOperationsServiceError("Team task not found", 404);
  return task;
}
