import mongoose from "mongoose";
import { AuditEvent } from "../models/auditEvent";
import { Institution } from "../models/institution";
import { GrantProgram } from "../models/grantProgram";
import { Startup } from "../models/startup";
export class PlatformServiceError extends Error {
    statusCode;
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
        this.name = "PlatformServiceError";
    }
}
function isDuplicateKeyError(error) {
    return (typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === 11000);
}
export async function provisionInstitution(userId, input) {
    const session = await mongoose.startSession();
    let result;
    try {
        await session.withTransaction(async () => {
            const [institution] = await Institution.create([
                {
                    name: input.name.trim(),
                    slug: input.slug.trim().toLowerCase(),
                    country: input.country.trim(),
                    createdBy: userId,
                },
            ], { session });
            await AuditEvent.create([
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
            ], { session });
            result = {
                id: institution._id.toString(),
                name: institution.name,
                slug: institution.slug,
                country: institution.country,
                status: institution.status,
            };
        });
    }
    catch (error) {
        if (isDuplicateKeyError(error)) {
            throw new PlatformServiceError("An institution with that slug already exists", 409);
        }
        throw error;
    }
    finally {
        await session.endSession();
    }
    if (!result) {
        throw new Error("Institution provisioning did not complete");
    }
    return result;
}
export async function updateInstitutionStatus(userId, institutionId, status) {
    const session = await mongoose.startSession();
    let result;
    try {
        await session.withTransaction(async () => {
            const institution = await Institution.findById(institutionId).session(session);
            if (!institution) {
                throw new PlatformServiceError("Institution not found", 404);
            }
            const previousStatus = institution.status;
            institution.status = status;
            await institution.save({ session });
            await AuditEvent.create([
                {
                    scopeType: "platform",
                    actor: userId,
                    action: "institution.status_updated",
                    entityType: "Institution",
                    entityId: institution._id,
                    metadata: { previousStatus, status },
                },
            ], { session });
            result = {
                id: institution._id.toString(),
                name: institution.name,
                slug: institution.slug,
                status: institution.status,
            };
        });
    }
    finally {
        await session.endSession();
    }
    if (!result) {
        throw new Error("Institution status update did not complete");
    }
    return result;
}
function mapStatusCounts(counts) {
    return Object.fromEntries(counts.map(({ _id, count }) => [_id, count]));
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
        Institution.aggregate(groupByStatus),
        Startup.aggregate(groupByStatus),
        GrantProgram.aggregate(groupByStatus),
    ]);
    return {
        institutions: mapStatusCounts(institutionCounts),
        startups: mapStatusCounts(startupCounts),
        grantPrograms: mapStatusCounts(programCounts),
        generatedAt: new Date().toISOString(),
    };
}
