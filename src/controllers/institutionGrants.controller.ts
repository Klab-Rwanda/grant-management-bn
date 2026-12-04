import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Types } from "mongoose";
import {
  createFund as createFundService,
  createGrantAward as createGrantAwardService,
  createGrantProgram as createGrantProgramService,
  createTranche as createTrancheService,
  InstitutionGrantServiceError,
  listActiveStartups as listActiveStartupsService,
  listFunds as listFundsService,
  listGrantAwardTranches as listGrantAwardTranchesService,
  listGrantAwards as listGrantAwardsService,
  listGrantPrograms as listGrantProgramsService,
  updateGrantProgramStatus as updateGrantProgramStatusService,
} from "../services/institutionGrants.service";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function optionalDate(value: unknown): Date | undefined | null {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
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
  if (error instanceof InstitutionGrantServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  next(error);
}

export const listActiveStartups: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  const search = req.query.search ?? "";
  if (!paging || typeof search !== "string" || search.length > 100) {
    res.status(400).json({ error: "Invalid startup search or pagination" });
    return;
  }
  try {
    res.json(await listActiveStartupsService(search, paging.page, paging.limit));
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listFunds: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    const result = await listFundsService(
      req.institutionAccess!.institutionId,
      paging.page,
      paging.limit,
    );
    res.json(result);
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createFund: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  if (
    !isObject(body) ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    typeof body.code !== "string" ||
    !/^[A-Za-z0-9_-]{2,32}$/.test(body.code.trim()) ||
    typeof body.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(body.currency.trim()) ||
    !isPositiveSafeInteger(body.totalAmountMinor)
  ) {
    res.status(400).json({
      error: "Provide a fund name, code, three-letter currency, and positive total amount in minor units",
    });
    return;
  }

  try {
    const fund = await createFundService({
      institutionId: req.institutionAccess!.institutionId,
      actorId: req.auth!.userId,
      name: body.name,
      code: body.code,
      currency: body.currency,
      totalAmountMinor: body.totalAmountMinor,
    });
    res.status(201).json({ fund });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listGrantPrograms: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  if (!paging) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    const result = await listGrantProgramsService(
      req.institutionAccess!.institutionId,
      paging.page,
      paging.limit,
    );
    res.json(result);
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createGrantProgram: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const opensAt = isObject(body) ? optionalDate(body.applicationOpensAt) : null;
  const closesAt = isObject(body) ? optionalDate(body.applicationClosesAt) : null;

  if (
    !isObject(body) ||
    typeof body.fundId !== "string" ||
    !Types.ObjectId.isValid(body.fundId) ||
    typeof body.code !== "string" ||
    !/^[A-Za-z0-9_-]{2,32}$/.test(body.code.trim()) ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    (body.description !== undefined && typeof body.description !== "string") ||
    !isPositiveSafeInteger(body.budgetMinor) ||
    typeof body.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(body.currency.trim()) ||
    opensAt === null ||
    closesAt === null ||
    (opensAt && closesAt && opensAt > closesAt)
  ) {
    res.status(400).json({ error: "Invalid grant program details" });
    return;
  }

  try {
    const program = await createGrantProgramService({
      institutionId: req.institutionAccess!.institutionId,
      actorId: req.auth!.userId,
      fundId: body.fundId,
      code: body.code,
      name: body.name,
      description: body.description as string | undefined,
      budgetMinor: body.budgetMinor,
      currency: body.currency,
      applicationOpensAt: opensAt,
      applicationClosesAt: closesAt,
    });
    res.status(201).json({ program });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const updateGrantProgramStatus: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const programId = getParam(req, "programId");
  if (
    !programId ||
    !isObject(body) ||
    (body.status !== "draft" &&
      body.status !== "open" &&
      body.status !== "closed" &&
      body.status !== "archived")
  ) {
    res.status(400).json({ error: "Invalid grant program status" });
    return;
  }
  try {
    const program = await updateGrantProgramStatusService(
      req.institutionAccess!.institutionId,
      req.auth!.userId,
      programId,
      body.status,
    );
    res.json({ program });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listGrantAwards: RequestHandler = async (req, res, next) => {
  const paging = pagination(req);
  const programId = getParam(req, "programId");
  if (!paging || !programId) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    const result = await listGrantAwardsService(
      req.institutionAccess!.institutionId,
      programId,
      paging.page,
      paging.limit,
    );
    res.json(result);
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createGrantAward: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const programId = getParam(req, "programId");
  const startDate = isObject(body) ? optionalDate(body.startDate) : null;
  const endDate = isObject(body) ? optionalDate(body.endDate) : null;
  if (
    !isObject(body) ||
    !programId ||
    typeof body.startupId !== "string" ||
    !Types.ObjectId.isValid(body.startupId) ||
    !isPositiveSafeInteger(body.awardedAmountMinor) ||
    typeof body.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(body.currency.trim()) ||
    startDate === null ||
    endDate === null ||
    (startDate && endDate && startDate > endDate)
  ) {
    res.status(400).json({ error: "Invalid grant award details" });
    return;
  }
  try {
    const award = await createGrantAwardService({
      institutionId: req.institutionAccess!.institutionId,
      actorId: req.auth!.userId,
      programId,
      startupId: body.startupId,
      awardedAmountMinor: body.awardedAmountMinor,
      currency: body.currency,
      startDate,
      endDate,
    });
    res.status(201).json({ award });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const createTranche: RequestHandler = async (req, res, next) => {
  const body: unknown = req.body;
  const grantAwardId = getParam(req, "grantAwardId");
  const plannedDate = isObject(body) ? optionalDate(body.plannedDate) : null;
  if (
    !isObject(body) ||
    !grantAwardId ||
    !Types.ObjectId.isValid(grantAwardId) ||
    !Number.isSafeInteger(body.sequence) ||
    typeof body.sequence !== "number" ||
    body.sequence < 1 ||
    !isPositiveSafeInteger(body.amountMinor) ||
    typeof body.milestone !== "string" ||
    !body.milestone.trim() ||
    plannedDate === null
  ) {
    res.status(400).json({ error: "Invalid tranche details" });
    return;
  }
  try {
    const tranche = await createTrancheService({
      institutionId: req.institutionAccess!.institutionId,
      actorId: req.auth!.userId,
      grantAwardId,
      sequence: body.sequence,
      amountMinor: body.amountMinor,
      milestone: body.milestone,
      plannedDate,
    });
    res.status(201).json({ tranche });
  } catch (error) {
    handleError(error, res, next);
  }
};

export const listGrantAwardTranches: RequestHandler = async (req, res, next) => {
  const grantAwardId = getParam(req, "grantAwardId");
  if (!grantAwardId || !Types.ObjectId.isValid(grantAwardId)) {
    res.status(400).json({ error: "Invalid grant award ID" });
    return;
  }
  try {
    const tranches = await listGrantAwardTranchesService(
      req.institutionAccess!.institutionId,
      grantAwardId,
    );
    res.json({ tranches });
  } catch (error) {
    handleError(error, res, next);
  }
};
