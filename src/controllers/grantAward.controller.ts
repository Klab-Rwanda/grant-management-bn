import type { RequestHandler } from "express";
import mongoose from "mongoose";
import { GrantAward } from "../models/grantAwards";
import { GrantProgram } from "../models/grantProgram";
import { Startup } from "../models/startup";

class GrantAwardRequestError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "GrantAwardRequestError";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const createGrantAward: RequestHandler = async (req, res, next) => {
  const institutionId = req.institutionAccess?.institutionId;
  const userId = req.auth?.userId;
  const programId = req.params.programId;
  const body: unknown = req.body;

  if (!institutionId || !userId) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  if (!programId || !mongoose.Types.ObjectId.isValid(programId)) {
    res.status(400).json({ error: "Invalid grant program ID" });
    return;
  }

  if (
    !isObject(body) ||
    typeof body.startupId !== "string" ||
    !mongoose.Types.ObjectId.isValid(body.startupId) ||
    typeof body.awardedAmountMinor !== "number" ||
    !Number.isSafeInteger(body.awardedAmountMinor) ||
    body.awardedAmountMinor <= 0
  ) {
    res.status(400).json({
      error: "Provide a valid startup ID and positive whole-number award amount",
    });
    return;
  }

  const session = await mongoose.startSession();
  let result:
    | {
        id: string;
        grantProgram: string;
        startup: string;
        awardedAmountMinor: number;
        currency: string;
        status: string;
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      const program = await GrantProgram.findOne({
        _id: programId,
        institution: institutionId,
      }).session(session);

      if (!program) {
        throw new GrantAwardRequestError("Grant program not found", 404);
      }

      if (program.status !== "open" && program.status !== "closed") {
        throw new GrantAwardRequestError(
          "Only open or closed programs can receive awards",
          409,
        );
      }

      const startup = await Startup.findOne({
        _id: body.startupId,
        status: "active",
      }).session(session);

      if (!startup) {
        throw new GrantAwardRequestError("Active startup not found", 404);
      }

      const allocations = await GrantAward.aggregate<{ total: number }>([
        {
          $match: {
            grantProgram: program._id,
            status: { $in: ["offered", "active", "suspended", "completed"] },
          },
        },
        {
          $group: {
            _id: null,
            total: { $sum: "$awardedAmountMinor" },
          },
        },
      ]).session(session);

      const alreadyAllocated = allocations[0]?.total ?? 0;

      if (alreadyAllocated + body.awardedAmountMinor > program.budgetMinor) {
        throw new GrantAwardRequestError(
          "This award would exceed the program budget",
          409,
        );
      }

      program.updatedAt = new Date();
      await program.save({ session });

      const [award] = await GrantAward.create(
        [
          {
            grantProgram: program._id,
            startup: startup._id,
            awardedAmountMinor: body.awardedAmountMinor,
            currency: program.currency,
            status: "offered",
            createdBy: userId,
          },
        ],
        { session },
      );

      result = {
        id: award._id.toString(),
        grantProgram: program._id.toString(),
        startup: startup._id.toString(),
        awardedAmountMinor: award.awardedAmountMinor,
        currency: award.currency,
        status: award.status,
      };
    });
  } catch (error) {
    if (error instanceof GrantAwardRequestError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }

    next(error);
    return;
  } finally {
    await session.endSession();
  }

  if (!result) {
    next(new Error("Grant award creation did not complete"));
    return;
  }

  res.status(201).json({ grantAward: result });
};