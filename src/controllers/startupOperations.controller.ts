import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Types } from "mongoose";
import {
  acceptGrantAward as acceptGrantAwardService,
  createActivityLog as createActivityLogService,
  createExpense as createExpenseService,
  createJournalEntry as createJournalEntryService,
  createLedgerAccount as createLedgerAccountService,
  createMilestoneDeliverable as createMilestoneDeliverableService,
  createTeamTask as createTeamTaskService,
  listActivityLogs as listActivityLogsService,
  listExpenses as listExpensesService,
  listJournalEntries as listJournalEntriesService,
  listLedgerAccounts as listLedgerAccountsService,
  listMilestoneDeliverables as listMilestoneDeliverablesService,
  listStartupGrantAwards as listStartupGrantAwardsService,
  listStartupTranches as listStartupTranchesService,
  listTeamTasks as listTeamTasksService,
  postJournalEntry as postJournalEntryService,
  StartupOperationsServiceError,
  updateTeamTaskStatus as updateTeamTaskStatusService,
} from "../services/startupOperations.service";

type JsonObject = Record<string, unknown>;
type JournalLineInput = {
  accountId: string;
  debitMinor: number;
  creditMinor: number;
  memo?: string;
};

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function nonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function parseDate(value: unknown): Date | null | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseIdList(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.some((id) => typeof id !== "string" || !Types.ObjectId.isValid(id))
  ) return null;
  return [...new Set(value)];
}

function parseJournalLines(value: unknown): JournalLineInput[] | null {
  if (!Array.isArray(value) || value.length < 2) return null;
  const lines: JournalLineInput[] = [];
  for (const candidate of value) {
    if (
      !isObject(candidate) ||
      typeof candidate.accountId !== "string" ||
      !Types.ObjectId.isValid(candidate.accountId) ||
      !nonNegativeSafeInteger(candidate.debitMinor) ||
      !nonNegativeSafeInteger(candidate.creditMinor) ||
      ((candidate.debitMinor > 0) === (candidate.creditMinor > 0)) ||
      (candidate.memo !== undefined && typeof candidate.memo !== "string")
    ) return null;
    lines.push({
      accountId: candidate.accountId,
      debitMinor: candidate.debitMinor,
      creditMinor: candidate.creditMinor,
      memo: typeof candidate.memo === "string" ? candidate.memo : undefined,
    });
  }
  const debit = lines.reduce((sum, line) => sum + line.debitMinor, 0);
  const credit = lines.reduce((sum, line) => sum + line.creditMinor, 0);
  if (!Number.isSafeInteger(debit) || debit <= 0 || debit !== credit) return null;
  return lines;
}

function pagination(req: Request): { page: number; limit: number } | null {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) return null;
  return { page, limit };
}

function getParam(req: Request, name: string): string | null {
  const value = req.params[name];
  return typeof value === "string" ? value : null;
}

function handleError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof StartupOperationsServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  next(error);
}

export const listStartupGrantAwards: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listStartupGrantAwardsService(
      req.startupAccess!.startupId,
      paging.page,
      paging.limit,
    ));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const acceptGrantAward: RequestHandler = async (req, res, next) => {
  const grantAwardId = getParam(req, "grantAwardId");
  if (!grantAwardId || !Types.ObjectId.isValid(grantAwardId)) {
    res.status(400).json({ error: "Invalid grant award ID" });
    return;
  }
  try {
    const award = await acceptGrantAwardService(
      req.startupAccess!.startupId,
      req.auth!.userId,
      grantAwardId,
    );
    res.json({ award });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listStartupTranches: RequestHandler = async (req, res, next) => {
  const grantAwardId = getParam(req, "grantAwardId");
  if (!grantAwardId || !Types.ObjectId.isValid(grantAwardId)) {
    res.status(400).json({ error: "Invalid grant award ID" });
    return;
  }
  try {
    const tranches = await listStartupTranchesService(
      req.startupAccess!.startupId,
      grantAwardId,
    );
    res.json({ tranches });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listLedgerAccounts: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listLedgerAccountsService(
      req.startupAccess!.startupId,
      paging.page,
      paging.limit,
    ));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createLedgerAccount: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const accountTypes = ["asset", "liability", "equity", "income", "expense"];
  if (
    !isObject(body) ||
    typeof body.code !== "string" ||
    !/^[A-Za-z0-9._-]{1,32}$/.test(body.code.trim()) ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    typeof body.accountType !== "string" ||
    !accountTypes.includes(body.accountType)
  ) {
    res.status(400).json({ error: "Provide a valid account code, name, and type" });
    return;
  }
  try {
    const account = await createLedgerAccountService({
      startupId: req.startupAccess!.startupId,
      actorId: req.auth!.userId,
      code: body.code,
      name: body.name,
      accountType: body.accountType as "asset" | "liability" | "equity" | "income" | "expense",
    });
    res.status(201).json({ account });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listJournalEntries: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listJournalEntriesService(
      req.startupAccess!.startupId,
      paging.page,
      paging.limit,
    ));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createJournalEntry: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const entryDate = isObject(body) ? parseDate(body.entryDate) : null;
  const lines = isObject(body) ? parseJournalLines(body.lines) : null;
  if (
    !isObject(body) ||
    entryDate === null ||
    !entryDate ||
    typeof body.description !== "string" ||
    !body.description.trim() ||
    typeof body.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(body.currency.trim()) ||
    !lines ||
    (body.grantAwardId !== undefined &&
      (typeof body.grantAwardId !== "string" || !Types.ObjectId.isValid(body.grantAwardId)))
  ) {
    res.status(400).json({ error: "Provide a valid balanced journal entry" });
    return;
  }
  try {
    const entry = await createJournalEntryService({
      startupId: req.startupAccess!.startupId,
      actorId: req.auth!.userId,
      grantAwardId: typeof body.grantAwardId === "string" ? body.grantAwardId : undefined,
      entryDate,
      description: body.description,
      currency: body.currency,
      lines,
    });
    res.status(201).json({ entry });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const postJournalEntry: RequestHandler = async (req, res, next) => {
  const entryId = getParam(req, "entryId");
  if (!entryId || !Types.ObjectId.isValid(entryId)) {
    res.status(400).json({ error: "Invalid journal entry ID" });
    return;
  }
  try {
    const entry = await postJournalEntryService(
      req.startupAccess!.startupId,
      req.auth!.userId,
      entryId,
    );
    res.json({ entry });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listExpenses: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listExpensesService(
      req.startupAccess!.startupId,
      paging.page,
      paging.limit,
    ));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createExpense: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const expenseDate = isObject(body) ? parseDate(body.expenseDate) : null;
  const evidenceIds = isObject(body) ? parseIdList(body.evidenceIds) : null;
  if (
    !isObject(body) ||
    typeof body.journalEntryId !== "string" ||
    !Types.ObjectId.isValid(body.journalEntryId) ||
    expenseDate === null ||
    !expenseDate ||
    !positiveSafeInteger(body.amountMinor) ||
    typeof body.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(body.currency.trim()) ||
    typeof body.category !== "string" ||
    !body.category.trim() ||
    typeof body.description !== "string" ||
    !body.description.trim() ||
    evidenceIds === null ||
    (body.grantAwardId !== undefined &&
      (typeof body.grantAwardId !== "string" || !Types.ObjectId.isValid(body.grantAwardId)))
  ) {
    res.status(400).json({ error: "Provide valid expense details and a posted journal entry" });
    return;
  }
  try {
    const expense = await createExpenseService({
      startupId: req.startupAccess!.startupId,
      actorId: req.auth!.userId,
      journalEntryId: body.journalEntryId,
      grantAwardId: typeof body.grantAwardId === "string" ? body.grantAwardId : undefined,
      expenseDate,
      amountMinor: body.amountMinor,
      currency: body.currency,
      category: body.category,
      description: body.description,
      evidenceIds,
    });
    res.status(201).json({ expense });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listActivityLogs: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listActivityLogsService(
      req.startupAccess!.startupId,
      paging.page,
      paging.limit,
    ));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createActivityLog: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const activityDate = isObject(body) ? parseDate(body.activityDate) : null;
  if (
    !isObject(body) ||
    typeof body.title !== "string" ||
    !body.title.trim() ||
    typeof body.details !== "string" ||
    !body.details.trim() ||
    activityDate === null ||
    !activityDate ||
    (body.grantAwardId !== undefined &&
      (typeof body.grantAwardId !== "string" || !Types.ObjectId.isValid(body.grantAwardId)))
  ) {
    res.status(400).json({ error: "Provide a title, details, and valid activity date" });
    return;
  }
  try {
    const activity = await createActivityLogService({
      startupId: req.startupAccess!.startupId,
      actorId: req.auth!.userId,
      grantAwardId: typeof body.grantAwardId === "string" ? body.grantAwardId : undefined,
      title: body.title,
      details: body.details,
      activityDate,
    });
    res.status(201).json({ activity });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listMilestoneDeliverables: RequestHandler = async (req, res, next) => {
  const grantAwardId = getParam(req, "grantAwardId");
  const trancheId = getParam(req, "trancheId");
  if (
    !grantAwardId ||
    !Types.ObjectId.isValid(grantAwardId) ||
    !trancheId ||
    !Types.ObjectId.isValid(trancheId)
  ) {
    res.status(400).json({ error: "Invalid grant award or tranche ID" });
    return;
  }
  try {
    const deliverables = await listMilestoneDeliverablesService(
      req.startupAccess!.startupId,
      grantAwardId,
      trancheId,
    );
    res.json({ deliverables });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createMilestoneDeliverable: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const grantAwardId = getParam(req, "grantAwardId");
  const trancheId = getParam(req, "trancheId");
  const evidenceIds = isObject(body) ? parseIdList(body.evidenceIds) : null;
  if (
    !isObject(body) ||
    !grantAwardId ||
    !Types.ObjectId.isValid(grantAwardId) ||
    !trancheId ||
    !Types.ObjectId.isValid(trancheId) ||
    typeof body.title !== "string" ||
    !body.title.trim() ||
    typeof body.description !== "string" ||
    !body.description.trim() ||
    evidenceIds === null
  ) {
    res.status(400).json({ error: "Provide a title, description, and valid evidence IDs" });
    return;
  }
  try {
    const deliverable = await createMilestoneDeliverableService({
      startupId: req.startupAccess!.startupId,
      actorId: req.auth!.userId,
      grantAwardId,
      trancheId,
      title: body.title,
      description: body.description,
      evidenceIds,
    });
    res.status(201).json({ deliverable });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listTeamTasks: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listTeamTasksService(
      req.startupAccess!.startupId,
      paging.page,
      paging.limit,
    ));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createTeamTask: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const dueDate = isObject(body) ? parseDate(body.dueDate) : null;
  if (
    !isObject(body) ||
    typeof body.assignedTo !== "string" ||
    !Types.ObjectId.isValid(body.assignedTo) ||
    typeof body.title !== "string" ||
    !body.title.trim() ||
    (body.description !== undefined && typeof body.description !== "string") ||
    dueDate === null
  ) {
    res.status(400).json({ error: "Provide a valid assignee, title, and optional due date" });
    return;
  }
  try {
    const task = await createTeamTaskService({
      startupId: req.startupAccess!.startupId,
      actorId: req.auth!.userId,
      assignedTo: body.assignedTo,
      title: body.title,
      description: typeof body.description === "string" ? body.description : undefined,
      dueDate,
    });
    res.status(201).json({ task });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const updateTeamTaskStatus: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const taskId = getParam(req, "taskId");
  const statuses = ["open", "in_progress", "completed", "cancelled"];
  if (
    !taskId ||
    !Types.ObjectId.isValid(taskId) ||
    !isObject(body) ||
    typeof body.status !== "string" ||
    !statuses.includes(body.status)
  ) {
    res.status(400).json({ error: "Provide a valid task ID and status" });
    return;
  }
  try {
    const task = await updateTeamTaskStatusService(
      req.startupAccess!.startupId,
      req.auth!.userId,
      taskId,
      body.status as "open" | "in_progress" | "completed" | "cancelled",
      ["founder_ceo", "operations_lead"].includes(req.startupAccess!.role),
    );
    res.json({ task });
  } catch (error) {
    handleError(error, res, next);
  }
};
