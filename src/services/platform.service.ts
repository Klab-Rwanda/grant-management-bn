import mongoose from "mongoose";
import { AuditEvent } from "../models/auditEvent";
import { Institution } from "../models/institution";
import { GrantProgram } from "../models/grantProgram";
import { Startup } from "../models/startup";
import { InstitutionMembership } from "../models/institutionMembers";
import { User } from "../models/user";
import type { InstitutionRole } from "../models/roles";

type InstitutionInput = {
  name: string;
  slug: string;
  country: string;
};
type InstitutionStatus = "active" | "suspended" | "closed";
export class PlatformServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "PlatformServiceError";
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

export async function provisionInstitution(
  userId: string,
  input: InstitutionInput,
) {
  const session = await mongoose.startSession();

  let result:
    | { id: string; name: string; slug: string; country: string; status: string }
    | undefined;

  try {
    await session.withTransaction(async () => {
      const [institution] = await Institution.create(
        [
          {
            name: input.name.trim(),
            slug: input.slug.trim().toLowerCase(),
            country: input.country.trim(),
            createdBy: userId,
          },
        ],
        { session },
      );

      await AuditEvent.create(
        [
          {
            scopeType: "platform",
            actor: userId,
            action: "institution.provisioned",
            entityType: "Institution",
            entityId: institution._id,
            metadata: {
              name: institution.name,
              slug: institution.slug,
              country: institution.country,
            },
          },
        ],
        { session },
      );

      result = {
        id: institution._id.toString(),
        name: institution.name,
        slug: institution.slug,
        country: institution.country,
        status: institution.status,
      };
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new PlatformServiceError(
        "An institution with that slug already exists",
        409,
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Institution provisioning did not complete");
  }

  return result;
}
export async function updateInstitutionStatus(
  userId: string,
  institutionId: string,
  status: InstitutionStatus,
) {
  const session = await mongoose.startSession();

  let result:
    | { id: string; name: string; slug: string; status: string }
    | undefined;

  try {
    await session.withTransaction(async () => {
      const institution = await Institution.findById(institutionId).session(
        session,
      );

      if (!institution) {
        throw new PlatformServiceError("Institution not found", 404);
      }

      const previousStatus = institution.status;
      institution.status = status;
      await institution.save({ session });

      await AuditEvent.create(
        [
          {
            scopeType: "platform",
            actor: userId,
            action: "institution.status_updated",
            entityType: "Institution",
            entityId: institution._id,
            metadata: { previousStatus, status },
          },
        ],
        { session },
      );

      result = {
        id: institution._id.toString(),
        name: institution.name,
        slug: institution.slug,
        status: institution.status,
      };
    });
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Institution status update did not complete");
  }

  return result;
}

export async function addInstitutionMember(input: {
  institutionId: string;
  userId: string;
  role: InstitutionRole;
  addedBy: string;
}) {
  const session = await mongoose.startSession();

  let result:
    | {
        id: string;
        institutionId: string;
        userId: string;
        role: InstitutionRole;
        status: string;
      }
    | undefined;

  try {
    await session.withTransaction(async () => {
      const institution = await Institution.findById(input.institutionId)
        .select("_id")
        .session(session);

      if (!institution) {
        throw new PlatformServiceError("Institution not found", 404);
      }

      const user = await User.findOne({
        _id: input.userId,
        status: "active",
      })
        .select("_id")
        .session(session);

      if (!user) {
        throw new PlatformServiceError("Active user not found", 404);
      }

      const [membership] = await InstitutionMembership.create(
        [
          {
            institution: institution._id,
            user: user._id,
            role: input.role,
            status: "active",
            invitedBy: input.addedBy,
          },
        ],
        { session },
      );

      await AuditEvent.create(
        [
          {
            scopeType: "platform",
            actor: input.addedBy,
            action: "institution.member_added",
            entityType: "InstitutionMembership",
            entityId: membership._id,
            metadata: {
              institutionId: institution._id.toString(),
              userId: user._id.toString(),
              role: input.role,
            },
          },
        ],
        { session },
      );

      result = {
        id: membership._id.toString(),
        institutionId: institution._id.toString(),
        userId: user._id.toString(),
        role: input.role,
        status: membership.status,
      };
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new PlatformServiceError(
        "This user is already a member of the institution",
        409,
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Institution membership creation did not complete");
  }

  return result;
}


type StatusCount = {
  _id: string;
  count: number;
};

function mapStatusCounts(counts: StatusCount[]): Record<string, number> {
  return Object.fromEntries(
    counts.map(({ _id, count }) => [_id, count]),
  );
}

export async function getPlatformAnalyticsSummary() {
  const groupByStatus = [
    {
      $group: {
        _id: "$status",
        count: { $sum: 1 },
      },
    },
  ];

  const [institutionCounts, startupCounts, programCounts] = await Promise.all([
    Institution.aggregate<StatusCount>(groupByStatus),
    Startup.aggregate<StatusCount>(groupByStatus),
    GrantProgram.aggregate<StatusCount>(groupByStatus),
  ]);

  return {
    institutions: mapStatusCounts(institutionCounts),
    startups: mapStatusCounts(startupCounts),
    grantPrograms: mapStatusCounts(programCounts),
    generatedAt: new Date().toISOString(),
  };
}