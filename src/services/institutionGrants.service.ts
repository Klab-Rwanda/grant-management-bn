import mongoose, { Types } from "mongoose";
import { AuditEvent } from "../models/auditEvent";
import { Fund } from "../models/fund";
import { GrantAward } from "../models/grantAwards";
import { GrantProgram } from "../models/grantProgram";
import { Startup } from "../models/startup";
import { Tranche } from "../models/tranche";

export class InstitutionGrantServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "InstitutionGrantServiceError";
  }
}

export async function listActiveStartups(
  search: string,
  page: number,
  limit: number,
) {
  const query = search.trim();
  const filter = {
    status: "active",
    ...(query
      ? {
          $or: [
            { name: { $regex: escapeRegExp(query), $options: "i" } },
            { legalName: { $regex: escapeRegExp(query), $options: "i" } },
            { slug: { $regex: escapeRegExp(query), $options: "i" } },
          ],
        }
      : {}),
  };
  const [startups, total] = await Promise.all([
    Startup.find(filter)
      .select("name legalName slug country")
      .sort({ name: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Startup.countDocuments(filter),
  ]);
  return { startups, pagination: { page, limit, total } };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

async function writeAudit(
  institutionId: string,
  actorId: string,
  action: string,
  entityType: string,
  entityId: Types.ObjectId,
  session: mongoose.ClientSession,
): Promise<void> {
  await AuditEvent.create(
    [{
      scopeType: "institution",
      scopeId: institutionId,
      actor: actorId,
      action,
      entityType,
      entityId,
    }],
    { session },
  );
}

export async function listFunds(
  institutionId: string,
  page: number,
  limit: number,
) {
  const filter = { institution: institutionId };
  const [funds, total] = await Promise.all([
    Fund.find(filter)
      .select("name code currency totalAmountMinor allocatedBudgetMinor status createdAt")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Fund.countDocuments(filter),
  ]);
  return { funds, pagination: { page, limit, total } };
}

export async function createFund(input: {
  institutionId: string;
  actorId: string;
  name: string;
  code: string;
  currency: string;
  totalAmountMinor: number;
}) {
  const session = await mongoose.startSession();
  let fund: Awaited<ReturnType<typeof Fund.create>>[number] | undefined;

  try {
    await session.withTransaction(async () => {
      const [created] = await Fund.create(
        [{
          institution: input.institutionId,
          name: input.name.trim(),
          code: input.code.trim().toUpperCase(),
          currency: input.currency.trim().toUpperCase(),
          totalAmountMinor: input.totalAmountMinor,
          allocatedBudgetMinor: 0,
        }],
        { session },
      );
      await writeAudit(
        input.institutionId,
        input.actorId,
        "fund.created",
        "Fund",
        created._id,
        session,
      );
      fund = created;
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new InstitutionGrantServiceError("A fund with that code already exists", 409);
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!fund) throw new Error("Fund creation did not complete");
  return fund;
}

export async function listGrantPrograms(
  institutionId: string,
  page: number,
  limit: number,
) {
  const filter = { institution: institutionId };
  const [programs, total] = await Promise.all([
    GrantProgram.find(filter)
      .select("fund code name description budgetMinor allocatedAmountMinor currency applicationOpensAt applicationClosesAt status createdAt")
      .populate("fund", "name code currency")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    GrantProgram.countDocuments(filter),
  ]);
  return { programs, pagination: { page, limit, total } };
}

export async function createGrantProgram(input: {
  institutionId: string;
  actorId: string;
  fundId: string;
  code: string;
  name: string;
  description?: string;
  budgetMinor: number;
  currency: string;
  applicationOpensAt?: Date;
  applicationClosesAt?: Date;
}) {
  const session = await mongoose.startSession();
  let program: InstanceType<typeof GrantProgram> | undefined;

  try {
    await session.withTransaction(async () => {
      const currency = input.currency.trim().toUpperCase();
      const fund = await Fund.findOne({
        _id: input.fundId,
        institution: input.institutionId,
        status: "active",
        currency,
      }).session(session);
      if (!fund) {
        throw new InstitutionGrantServiceError(
          "An active fund in the same currency is required",
          400,
        );
      }

      const reservedFund = await Fund.findOneAndUpdate(
        {
          _id: fund._id,
          institution: input.institutionId,
          status: "active",
          $expr: {
            $lte: [
              { $add: [{ $ifNull: ["$allocatedBudgetMinor", 0] }, input.budgetMinor] },
              "$totalAmountMinor",
            ],
          },
        },
        { $inc: { allocatedBudgetMinor: input.budgetMinor } },
        { new: true, session },
      );
      if (!reservedFund) {
        throw new InstitutionGrantServiceError(
          "The grant program budget exceeds the fund's remaining amount",
          409,
        );
      }

      const [created] = await GrantProgram.create(
        [{
          institution: input.institutionId,
          fund: fund._id,
          code: input.code.trim().toUpperCase(),
          name: input.name.trim(),
          description: input.description?.trim(),
          budgetMinor: input.budgetMinor,
          allocatedAmountMinor: 0,
          currency,
          applicationOpensAt: input.applicationOpensAt,
          applicationClosesAt: input.applicationClosesAt,
          status: "draft",
          createdBy: input.actorId,
        }],
        { session },
      );
      await writeAudit(
        input.institutionId,
        input.actorId,
        "grant_program.created",
        "GrantProgram",
        created._id,
        session,
      );
      program = created;
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new InstitutionGrantServiceError("A program with that code already exists", 409);
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!program) throw new Error("Grant program creation did not complete");
  return program;
}

export async function updateGrantProgramStatus(
  institutionId: string,
  actorId: string,
  programId: string,
  status: "draft" | "open" | "closed" | "archived",
) {
  const session = await mongoose.startSession();
  let updated: InstanceType<typeof GrantProgram> | null = null;

  try {
    await session.withTransaction(async () => {
      const program = await GrantProgram.findOne({
        _id: programId,
        institution: institutionId,
      }).session(session);
      if (!program) {
        throw new InstitutionGrantServiceError("Grant program not found", 404);
      }

      const allowed: Record<string, string[]> = {
        draft: ["open", "archived"],
        open: ["closed"],
        closed: ["open", "archived"],
        archived: [],
      };
      if (!allowed[program.status]?.includes(status)) {
        throw new InstitutionGrantServiceError(
          `Cannot change a ${program.status} program to ${status}`,
          409,
        );
      }

      program.status = status;
      await program.save({ session });
      await writeAudit(
        institutionId,
        actorId,
        "grant_program.status_updated",
        "GrantProgram",
        program._id,
        session,
      );
      updated = program;
    });
  } finally {
    await session.endSession();
  }

  if (!updated) throw new InstitutionGrantServiceError("Grant program not found", 404);
  return updated;
}

export async function listGrantAwards(
  institutionId: string,
  programId: string,
  page: number,
  limit: number,
) {
  const programExists = await GrantProgram.exists({
    _id: programId,
    institution: institutionId,
  });
  if (!programExists) {
    throw new InstitutionGrantServiceError("Grant program not found", 404);
  }

  const filter = { grantProgram: programId };
  const [awards, total] = await Promise.all([
    GrantAward.find(filter)
      .select("startup awardedAmountMinor scheduledAmountMinor currency status startDate endDate createdAt")
      .populate("startup", "name slug")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    GrantAward.countDocuments(filter),
  ]);
  return { awards, pagination: { page, limit, total } };
}

export async function createGrantAward(input: {
  institutionId: string;
  actorId: string;
  programId: string;
  startupId: string;
  awardedAmountMinor: number;
  currency: string;
  startDate?: Date;
  endDate?: Date;
}) {
  const session = await mongoose.startSession();
  let award: InstanceType<typeof GrantAward> | undefined;

  try {
    await session.withTransaction(async () => {
      const program = await GrantProgram.findOne({
        _id: input.programId,
        institution: input.institutionId,
        status: "open",
        currency: input.currency.trim().toUpperCase(),
      }).session(session);
      if (!program) {
        throw new InstitutionGrantServiceError(
          "An open grant program in the same currency is required",
          400,
        );
      }

      const startup = await Startup.findOne({
        _id: input.startupId,
        status: "active",
      }).session(session);
      if (!startup) {
        throw new InstitutionGrantServiceError("Active startup not found", 404);
      }

      const reservedProgram = await GrantProgram.findOneAndUpdate(
        {
          _id: program._id,
          institution: input.institutionId,
          status: "open",
          currency: program.currency,
          $expr: {
            $lte: [
              { $add: [{ $ifNull: ["$allocatedAmountMinor", 0] }, input.awardedAmountMinor] },
              "$budgetMinor",
            ],
          },
        },
        { $inc: { allocatedAmountMinor: input.awardedAmountMinor } },
        { new: true, session },
      );
      if (!reservedProgram) {
        throw new InstitutionGrantServiceError(
          "The award exceeds the program's remaining budget",
          409,
        );
      }

      const [created] = await GrantAward.create(
        [{
          grantProgram: program._id,
          startup: startup._id,
          awardedAmountMinor: input.awardedAmountMinor,
          scheduledAmountMinor: 0,
          currency: program.currency,
          status: "offered",
          startDate: input.startDate,
          endDate: input.endDate,
          createdBy: input.actorId,
        }],
        { session },
      );
      await writeAudit(
        input.institutionId,
        input.actorId,
        "grant_award.offered",
        "GrantAward",
        created._id,
        session,
      );
      award = created;
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new InstitutionGrantServiceError(
        "An award already exists for this startup and program",
        409,
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!award) throw new Error("Grant award creation did not complete");
  return award;
}

export async function createTranche(input: {
  institutionId: string;
  actorId: string;
  grantAwardId: string;
  sequence: number;
  amountMinor: number;
  milestone: string;
  plannedDate?: Date;
}) {
  const session = await mongoose.startSession();
  let tranche: InstanceType<typeof Tranche> | undefined;

  try {
    await session.withTransaction(async () => {
      const award = await GrantAward.findById(input.grantAwardId).session(session);
      if (!award) {
        throw new InstitutionGrantServiceError("Grant award not found", 404);
      }

      const program = await GrantProgram.findOne({
        _id: award.grantProgram,
        institution: input.institutionId,
      }).session(session);
      if (!program) {
        throw new InstitutionGrantServiceError("Grant award not found", 404);
      }
      if (award.status === "terminated" || award.status === "completed") {
        throw new InstitutionGrantServiceError(
          "Tranches cannot be added to a completed or terminated award",
          409,
        );
      }

      const reservedAward = await GrantAward.findOneAndUpdate(
        {
          _id: award._id,
          $expr: {
            $lte: [
              { $add: [{ $ifNull: ["$scheduledAmountMinor", 0] }, input.amountMinor] },
              "$awardedAmountMinor",
            ],
          },
        },
        { $inc: { scheduledAmountMinor: input.amountMinor } },
        { new: true, session },
      );
      if (!reservedAward) {
        throw new InstitutionGrantServiceError(
          "Tranche amounts exceed the award amount",
          409,
        );
      }

      const [created] = await Tranche.create(
        [{
          grantAward: award._id,
          sequence: input.sequence,
          amountMinor: input.amountMinor,
          milestone: input.milestone.trim(),
          plannedDate: input.plannedDate,
          status: "scheduled",
        }],
        { session },
      );
      await writeAudit(
        input.institutionId,
        input.actorId,
        "tranche.scheduled",
        "Tranche",
        created._id,
        session,
      );
      tranche = created;
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new InstitutionGrantServiceError(
        "A tranche with that sequence already exists",
        409,
      );
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!tranche) throw new Error("Tranche creation did not complete");
  return tranche;
}

export async function listGrantAwardTranches(
  institutionId: string,
  grantAwardId: string,
) {
  const award = await GrantAward.findById(grantAwardId).select("grantProgram").lean();
  if (!award || !(await GrantProgram.exists({
    _id: award.grantProgram,
    institution: institutionId,
  }))) {
    throw new InstitutionGrantServiceError("Grant award not found", 404);
  }

  return Tranche.find({ grantAward: grantAwardId })
    .sort({ sequence: 1 })
    .lean();
}
