import type { NextFunction, RequestHandler, Response } from "express";
import {
  createStartupWorkspace,
  listMyStartupMemberships as listMyMembershipsService,
  StartupServiceError,
} from "../services/startup.service";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function handleStartupError(
  error: unknown,
  res: Response,
  next: NextFunction,
): void {
  if (error instanceof StartupServiceError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }

  next(error);
}

export const createStartup: RequestHandler = async (req, res, next) => {
  const userId = req.auth?.userId;
  const body: unknown = req.body;

  if (!userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (
    !isObject(body) ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    typeof body.legalName !== "string" ||
    !body.legalName.trim() ||
    typeof body.slug !== "string" ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(body.slug.trim()) ||
    (body.country !== undefined &&
      (typeof body.country !== "string" || !body.country.trim()))
  ) {
    res.status(400).json({
      error: "Provide a name, legal name, valid slug, and country",
    });
    return;
  }

  if (
    (body.registrationNumber !== undefined &&
      typeof body.registrationNumber !== "string") ||
    (body.sector !== undefined && typeof body.sector !== "string")
  ) {
    res.status(400).json({ error: "Optional fields must be text" });
    return;
  }

  try {
    const result = await createStartupWorkspace(userId, {
      name: body.name,
      legalName: body.legalName,
      slug: body.slug,
      country: body.country as string | undefined,
      registrationNumber: body.registrationNumber as string | undefined,
      sector: body.sector as string | undefined,
    });

    res.status(201).json(result);
  } catch (error) {
    handleStartupError(error, res, next);
  }
};

export const listMyStartupMemberships: RequestHandler = async (req, res, next) => {
  const userId = req.auth?.userId;
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 20);
  if (!userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    res.status(400).json({ error: "Invalid page or limit" });
    return;
  }
  try {
    res.json(await listMyMembershipsService(userId, page, limit));
  } catch (error) {
    handleStartupError(error, res, next);
  }
};