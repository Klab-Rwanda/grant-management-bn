import type { RequestHandler } from "express";
import { Types } from "mongoose";
import { Expense } from "../models/expense";
import { GrantAward } from "../models/grantAwards";
import { Tranche } from "../models/tranche";
import { TrancheSubmission } from "../models/trancheSubmission";
import { AuditEvent } from "../models/auditEvent";
//import { AuditEvent } from "../models/auditEvent";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isObjectIdArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every(
      (id) => typeof id === "string" && Types.ObjectId.isValid(id),
    )
  );
}

export const submitTrancheExpenses: RequestHandler = async (
  req,
  res,
  next,
) => {
  const startupId = req.startupAccess?.startupId;
  const userId = req.auth?.userId;
  const { awardId, trancheId } = req.params;
  const body: unknown = req.body;

  if (!startupId || !userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (
    !Types.ObjectId.isValid(awardId) ||
    !Types.ObjectId.isValid(trancheId)
  ) {
    res.status(400).json({ error: "Invalid grant award or tranche ID" });
    return;
  }

  if (!isObject(body) || !isObjectIdArray(body.expenseIds)) {
    res.status(400).json({
      error: "Provide expenseIds as an array of expense IDs",
    });
    return;
  }

  const expenseIds = body.expenseIds;

  if (
    expenseIds.length === 0 ||
    new Set(expenseIds).size !== expenseIds.length
  ) {
    res.status(400).json({
      error: "Provide one or more unique expense IDs",
    });
    return;
  }

  try {
    const award = await GrantAward.findOne({
      _id: awardId,
      startup: startupId,
      status: "active",
    })
      .select("_id")
      .lean();

    if (!award) {
      res.status(404).json({
        error: "Active grant award not found for this startup",
      });
      return;
    }

    const tranche = await Tranche.findOne({
      _id: trancheId,
      grantAward: award._id,
      status: "open",
    })
      .select("_id")
      .lean();

    if (!tranche) {
      res.status(409).json({
        error: "This tranche is not open for submission",
      });
      return;
    }

    const expenses = await Expense.find({
      _id: { $in: expenseIds },
      startup: startupId,
    })
      .select("_id evidence")
      .lean();

    if (expenses.length !== expenseIds.length) {
      res.status(400).json({
        error: "One or more expenses do not belong to this startup",
      });
      return;
    }

    if (expenses.some((expense) => expense.evidence.length === 0)) {
      res.status(400).json({
        error: "Every submitted expense must have at least one receipt",
      });
      return;
    }

    const previousSubmission = await TrancheSubmission.findOne({
      grantAward: award._id,
      tranche: tranche._id,
    })
      .sort({ version: -1 })
      .select("version status")
      .lean();

    if (
      previousSubmission &&
      previousSubmission.status !== "changes_requested"
    ) {
      res.status(409).json({
        error: "This tranche already has a submission under review or completed",
      });
      return;
    }

    const version = previousSubmission
      ? previousSubmission.version + 1
      : 1;

    const submission = await TrancheSubmission.create({
      grantAward: award._id,
      tranche: tranche._id,
      version,
      expenses: expenseIds,
      deliverables: [],
      submittedBy: userId,
      submittedAt: new Date(),
      status: "submitted",
    });

    // Create an audit event for the submission
    await AuditEvent.create(
  [
    {
      scopeType: "startup",
      scopeId: startupId,
      actor: userId,
      action: "tranche_submission.submitted",
      entityType: "TrancheSubmission",
      entityId: submission._id,
      metadata: {
        grantAwardId: award._id.toString(),
        trancheId: tranche._id.toString(),
        expenseIds,
        version,
      },
    },
  ],
  { session },
);

    res.status(201).json({
      submission: {
        id: submission._id.toString(),
        grantAwardId: award._id.toString(),
        trancheId: tranche._id.toString(),
        expenseIds: expenseIds,
        version,
        status: submission.status,
      },
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      res.status(409).json({
        error: "A submission for this tranche already exists",
      });
      return;
    }

    next(error);
  }
};