import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Types } from "mongoose";
import {
  createDisbursementSignoff as createDisbursementSignoffService,
  listInstitutionReviewQueue as listInstitutionReviewQueueService,
  listStartupSubmissions as listStartupSubmissionsService,
  reconcileDisbursement as reconcileDisbursementService,
  reviewSubmission as reviewSubmissionService,
  SubmissionWorkflowServiceError,
  submitTranchePackage as submitTranchePackageService,
} from "../services/submissionWorkflow.service";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseIds(value: unknown): string[] | null {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.some((id) => typeof id !== "string" || !Types.ObjectId.isValid(id))
  ) return null;
  return [...new Set(value)];
}

function getParam(req: Request, name: string): string | null {
  const value = req.params[name];
  return typeof value === "string" ? value : null;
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

function handleError(error: unknown, res: Response, next: NextFunction): void {
  if (error instanceof SubmissionWorkflowServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  next(error);
}

export const submitTranchePackage: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const grantAwardId = getParam(req, "grantAwardId");
  const trancheId = getParam(req, "trancheId");
  const expenseIds = isObject(body) ? parseIds(body.expenseIds) : null;
  const deliverableIds = isObject(body) ? parseIds(body.deliverableIds) : null;
  if (
    !isObject(body) ||
    !grantAwardId ||
    !Types.ObjectId.isValid(grantAwardId) ||
    !trancheId ||
    !Types.ObjectId.isValid(trancheId) ||
    expenseIds === null ||
    deliverableIds === null
  ) {
    res.status(400).json({ error: "Provide valid expense and deliverable IDs" });
    return;
  }
  try {
    const submission = await submitTranchePackageService({
      startupId: req.startupAccess!.startupId,
      actorId: req.auth!.userId,
      grantAwardId,
      trancheId,
      expenseIds,
      deliverableIds,
    });
    res.status(201).json({ submission });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listStartupSubmissions: RequestHandler = async (req, res, next) => {
  const grantAwardId = getParam(req, "grantAwardId");
  const paging = pagination(req);
  if (!grantAwardId || !Types.ObjectId.isValid(grantAwardId) || !paging) {
    res.status(400).json({ error: "Invalid grant award ID, page, or limit" });
    return;
  }
  try {
    const result = await listStartupSubmissionsService(
      req.startupAccess!.startupId,
      grantAwardId,
      paging.page,
      paging.limit,
    );
    res.json(result);
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listInstitutionReviewQueue: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    const result = await listInstitutionReviewQueueService(
      req.institutionAccess!.institutionId,
      paging.page,
      paging.limit,
    );
    res.json(result);
  } catch (error) {
    handleError(error, res, next);
  }
};

export const reviewSubmission: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const submissionId = getParam(req, "submissionId");
  const targetModels = ["TrancheSubmission", "Expense", "MilestoneDeliverable"];
  const decisions = ["approved", "rejected", "changes_requested"];
  if (
    !isObject(body) ||
    !submissionId ||
    !Types.ObjectId.isValid(submissionId) ||
    typeof body.targetModel !== "string" ||
    !targetModels.includes(body.targetModel) ||
    typeof body.targetId !== "string" ||
    !Types.ObjectId.isValid(body.targetId) ||
    typeof body.decision !== "string" ||
    !decisions.includes(body.decision) ||
    (body.comment !== undefined && typeof body.comment !== "string")
  ) {
    res.status(400).json({ error: "Provide a valid review target and decision" });
    return;
  }
  try {
    const submission = await reviewSubmissionService({
      institutionId: req.institutionAccess!.institutionId,
      actorId: req.auth!.userId,
      submissionId,
      targetModel: body.targetModel as "TrancheSubmission" | "Expense" | "MilestoneDeliverable",
      targetId: body.targetId,
      decision: body.decision as "approved" | "rejected" | "changes_requested",
      comment: typeof body.comment === "string" ? body.comment : undefined,
    });
    res.json({ submission });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createDisbursementSignoff: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const submissionId = getParam(req, "submissionId");
  if (
    !isObject(body) ||
    !submissionId ||
    !Types.ObjectId.isValid(submissionId) ||
    (body.decision !== "approved" && body.decision !== "rejected") ||
    (body.comment !== undefined && typeof body.comment !== "string")
  ) {
    res.status(400).json({ error: "Provide a valid signoff decision" });
    return;
  }
  try {
    const signoff = await createDisbursementSignoffService({
      institutionId: req.institutionAccess!.institutionId,
      actorId: req.auth!.userId,
      submissionId,
      decision: body.decision,
      comment: typeof body.comment === "string" ? body.comment : undefined,
    });
    res.status(201).json({ signoff });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const reconcileDisbursement: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const submissionId = getParam(req, "submissionId");
  const paymentDate = isObject(body) ? parseDate(body.paymentDate) : null;
  if (
    !isObject(body) ||
    !submissionId ||
    !Types.ObjectId.isValid(submissionId) ||
    typeof body.paymentReference !== "string" ||
    !body.paymentReference.trim() ||
    !Number.isSafeInteger(body.amountMinor) ||
    typeof body.amountMinor !== "number" ||
    body.amountMinor <= 0 ||
    typeof body.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(body.currency.trim()) ||
    !paymentDate
  ) {
    res.status(400).json({ error: "Provide a payment reference, date, amount, and currency" });
    return;
  }
  try {
    const disbursement = await reconcileDisbursementService({
      institutionId: req.institutionAccess!.institutionId,
      actorId: req.auth!.userId,
      submissionId,
      amountMinor: body.amountMinor,
      currency: body.currency,
      paymentReference: body.paymentReference,
      paymentDate,
    });
    res.status(201).json({ disbursement });
  } catch (error) {
    handleError(error, res, next);
  }
};
