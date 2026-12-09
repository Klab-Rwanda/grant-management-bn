import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { GrantAward } from "../models/grantAwards";
import { GrantProgram } from "../models/grantProgram";
import { Tranche } from "../models/tranche";

type NewTranche = {
  sequence: number;
  amountMinor: number;
  milestone: string;
  plannedDate?: Date;
};

class TrancheRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "TrancheRequestError";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const createTrancheSchedule: RequestHandler = async (
  req,
  res,
  next,
) => {
  const institutionId = req.institutionAccess?.institutionId;
  const awardId = req.params.awardId;
  const body: unknown = req.body;

  if (!institutionId) {
    res.status(403).json({ error: "Institution access required" });
    return;
  }

  if (!awardId || !mongoose.Types.ObjectId.isValid(awardId)) {
    res.status(400).json({ error: "Invalid grant award ID" });
    return;
  }

  if (!isObject(body) || !Array.isArray(body.tranches) || !body.tranches.length) {
    res.status(400).json({ error: "Provide at least one tranche" });
    return;
  }

  const tranches: NewTranche[] = [];

  for (const item of body.tranches) {
    if (
      !isObject(item) ||
      typeof item.sequence !== "number" ||
      !Number.isSafeInteger(item.sequence) ||
      item.sequence < 1 ||
      typeof item.amountMinor !== "number" ||
      !Number.isSafeInteger(item.amountMinor) ||
      item.amountMinor <= 0 ||
      typeof item.milestone !== "string" ||
      !item.milestone.trim() ||
      (item.plannedDate !== undefined && typeof item.plannedDate !== "string")
    ) {
      res.status(400).json({
        error: "Each tranche needs a sequence, positive amount, and milestone",
      });
      return;
    }

    let plannedDate: Date | undefined;

    if (typeof item.plannedDate === "string") {
      plannedDate = new Date(item.plannedDate);

      if (Number.isNaN(plannedDate.getTime())) {
        res.status(400).json({ error: "Invalid planned date" });
        return;
      }
    }

    tranches.push({
      sequence: item.sequence,
      amountMinor: item.amountMinor,
      milestone: item.milestone.trim(),
      plannedDate,
    });
  }

  tranches.sort((a, b) => a.sequence - b.sequence);

  if (tranches.some((tranche, index) => tranche.sequence !== index + 1)) {
    res.status(400).json({
      error: "Tranche sequences must be consecutive, starting at 1",
    });
    return;
  }

  const totalAmountMinor = tranches.reduce(
    (total, tranche) => total + tranche.amountMinor,
    0,
  );

  if (
    !Number.isSafeInteger(totalAmountMinor)
  ) {
    res.status(400).json({ error: "Total tranche amount is too large" });
    return;
  }

  const session = await mongoose.startSession();
  let createdTranches:
    | Array<{
        id: string;
        sequence: number;
        amountMinor: number;
        milestone: string;
        status: string;
      }>
    | undefined;

  try {
    await session.withTransaction(async () => {
      const award = await GrantAward.findById(awardId).session(session);

      if (!award) {
        throw new TrancheRequestError("Grant award not found", 404);
      }

      if (award.status !== "offered" && award.status !== "active") {
        throw new TrancheRequestError(
          "Tranches can only be set up for offered or active awards",
          409,
        );
      }

      const program = await GrantProgram.findOne({
        _id: award.grantProgram,
        institution: institutionId,
      })
        .select("_id")
        .session(session);

      if (!program) {
        throw new TrancheRequestError(
          "Grant award does not belong to this institution",
          404,
        );
      }

      if (totalAmountMinor !== award.awardedAmountMinor) {
        throw new TrancheRequestError(
          "Tranche amounts must add up to the grant award amount",
          400,
        );
      }

      const existingCount = await Tranche.countDocuments({
        grantAward: award._id,
      }).session(session);

      if (existingCount > 0) {
        throw new TrancheRequestError(
          "A tranche schedule already exists for this award",
          409,
        );
      }

      const created = await Tranche.create(
        tranches.map((tranche) => ({
          grantAward: award._id,
          sequence: tranche.sequence,
          amountMinor: tranche.amountMinor,
          milestone: tranche.milestone,
          plannedDate: tranche.plannedDate,
          status: tranche.sequence === 1 ? "open" : "locked",
        })),
        { session, ordered: true },
      );

      createdTranches = created.map((tranche) => ({
        id: tranche._id.toString(),
        sequence: tranche.sequence,
        amountMinor: tranche.amountMinor,
        milestone: tranche.milestone,
        status: tranche.status,
      }));
    });
  } catch (error) {
    if (error instanceof TrancheRequestError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }

    next(error);
    return;
  } finally {
    await session.endSession();
  }

  if (!createdTranches) {
    next(new Error("Tranche schedule creation did not complete"));
    return;
  }

  res.status(201).json({ tranches: createdTranches });
};