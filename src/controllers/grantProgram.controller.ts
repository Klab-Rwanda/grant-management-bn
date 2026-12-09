import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { GrantProgram } from "../models/grantProgram";

type ExpenseCategoryRule = {
  category: string;
  maxPercent: number;
};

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

export const listGrantPrograms: RequestHandler = async (req, res, next) => {
  const institutionId = req.institutionAccess?.institutionId;

  if (!institutionId) {
    res.status(403).json({ error: "Institution access required" });
    return;
  }

  try {
    const programs = await GrantProgram.find({
      institution: institutionId,
    }).lean();

    res.json({ programs });
  } catch (error) {
    next(error);
  }
};

export const createGrantProgram: RequestHandler = async (req, res, next) => {
  const institutionId = req.institutionAccess?.institutionId;
  const userId = req.auth?.userId;
  const body: unknown = req.body;

  if (!institutionId || !userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (!isObject(body)) {
    res.status(400).json({ error: "Provide a valid program body" });
    return;
  }

  const rawCategories = body.eligibleExpenseCategories;

  if (
    typeof body.code !== "string" ||
    !body.code.trim() ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    typeof body.budgetMinor !== "number" ||
    !Number.isSafeInteger(body.budgetMinor) ||
    body.budgetMinor <= 0 ||
    typeof body.currency !== "string" ||
    !/^[A-Za-z]{3}$/.test(body.currency.trim()) ||
    typeof body.applicationOpensAt !== "string" ||
    typeof body.applicationClosesAt !== "string" ||
    typeof body.allowedVariancePercent !== "number" ||
    !Number.isFinite(body.allowedVariancePercent) ||
    body.allowedVariancePercent < 0 ||
    body.allowedVariancePercent > 100 ||
    !Array.isArray(rawCategories) ||
    rawCategories.length === 0 ||
    (body.description !== undefined && typeof body.description !== "string")
  ) {
    res.status(400).json({
      error:
        "Provide a code, name, positive whole-number budget, 3-letter currency, application dates, variance percentage, and expense categories",
    });
    return;
  }

  const categories: ExpenseCategoryRule[] = [];
  const categoryNames = new Set<string>();

  for (const item of rawCategories) {
    if (
      !isObject(item) ||
      typeof item.category !== "string" ||
      !item.category.trim() ||
      typeof item.maxPercent !== "number" ||
      !Number.isFinite(item.maxPercent) ||
      item.maxPercent <= 0 ||
      item.maxPercent > 100
    ) {
      res.status(400).json({
        error: "Each expense category needs a name and a percentage from 0 to 100",
      });
      return;
    }

    const category = item.category.trim();
    const normalizedName = category.toLowerCase();

    if (categoryNames.has(normalizedName)) {
      res.status(400).json({ error: "Expense categories must be unique" });
      return;
    }

    categoryNames.add(normalizedName);
    categories.push({ category, maxPercent: item.maxPercent });
  }

  if (categories.reduce((total, item) => total + item.maxPercent, 0) > 100) {
    res.status(400).json({
      error: "Expense category limits must total no more than 100%",
    });
    return;
  }

  const applicationOpensAt = new Date(body.applicationOpensAt);
  const applicationClosesAt = new Date(body.applicationClosesAt);

  if (
    Number.isNaN(applicationOpensAt.getTime()) ||
    Number.isNaN(applicationClosesAt.getTime()) ||
    applicationClosesAt <= applicationOpensAt
  ) {
    res.status(400).json({
      error: "Application closing date must be after the opening date",
    });
    return;
  }

  try {
    const program = await GrantProgram.create({
      institution: institutionId,
      code: body.code.trim().toUpperCase(),
      name: body.name.trim(),
      description:
        typeof body.description === "string"
          ? body.description.trim()
          : undefined,
      budgetMinor: body.budgetMinor,
      currency: body.currency.trim().toUpperCase(),
      eligibleExpenseCategories: categories,
      allowedVariancePercent: body.allowedVariancePercent,
      applicationOpensAt,
      applicationClosesAt,
      status: "draft",
      createdBy: userId,
    });

    res.status(201).json({ program });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      res.status(409).json({
        error: "A program with that code already exists for this institution",
      });
      return;
    }

    next(error);
  }
};

export const openGrantProgram: RequestHandler = async (req, res, next) => {
  const institutionId = req.institutionAccess?.institutionId;
  const programId = req.params.programId;

  if (!institutionId) {
    res.status(403).json({ error: "Institution access required" });
    return;
  }

  if (!programId || !mongoose.Types.ObjectId.isValid(programId)) {
    res.status(400).json({ error: "Invalid grant program ID" });
    return;
  }

  try {
    const program = await GrantProgram.findOne({
      _id: programId,
      institution: institutionId,
    });

    if (!program) {
      res.status(404).json({ error: "Grant program not found" });
      return;
    }

    if (program.status !== "draft") {
      res.status(409).json({ error: "Only draft programs can be opened" });
      return;
    }

    const now = new Date();

    if (
      !program.applicationOpensAt ||
      !program.applicationClosesAt ||
      program.applicationOpensAt > now ||
      program.applicationClosesAt <= now
    ) {
      res.status(400).json({
        error: "The current date must be within the program's application period",
      });
      return;
    }

    program.status = "open";
    await program.save();

    res.json({ program });
  } catch (error) {
    next(error);
  }
};