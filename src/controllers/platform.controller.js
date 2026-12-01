import mongoose from "mongoose";
import { PlatformServiceError, getPlatformAnalyticsSummary, provisionInstitution as provisionInstitutionService, updateInstitutionStatus as updateInstitutionStatusService, } from "../services/platform.service";
import { Institution } from "../models/institution";
import { AuditEvent } from "../models/auditEvent";
export const getPlatformHealth = (_req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({
        status: connected ? "healthy" : "degraded",
        database: connected ? "connected" : "disconnected",
        uptimeSeconds: Math.floor(process.uptime()),
        checkedAt: new Date().toISOString(),
    });
};
function isObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function handlePlatformError(error, res, next) {
    if (error instanceof PlatformServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
    }
    next(error);
}
export const provisionInstitution = async (req, res, next) => {
    const body = req.body;
    const userId = req.auth?.userId;
    if (!userId) {
        res.status(401).json({ error: "Authentication required" });
        return;
    }
    if (!isObject(body) ||
        typeof body.name !== "string" ||
        !body.name.trim() ||
        typeof body.slug !== "string" ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(body.slug.trim()) ||
        typeof body.country !== "string" ||
        !body.country.trim()) {
        res.status(400).json({
            error: "Provide an institution name, valid slug, and country",
        });
        return;
    }
    try {
        const institution = await provisionInstitutionService(userId, {
            name: body.name,
            slug: body.slug,
            country: body.country,
        });
        res.status(201).json({ institution });
    }
    catch (error) {
        handlePlatformError(error, res, next);
    }
};
export const listInstitutions = async (req, res, next) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    if (!Number.isSafeInteger(page) ||
        page < 1 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100) {
        res.status(400).json({ error: "Invalid page or limit" });
        return;
    }
    try {
        const [institutions, total] = await Promise.all([
            Institution.find()
                .select("name slug country status createdAt")
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            Institution.countDocuments(),
        ]);
        res.json({
            institutions,
            pagination: { page, limit, total },
        });
    }
    catch (error) {
        next(error);
    }
};
export const updateInstitutionStatus = async (req, res, next) => {
    const institutionId = req.params.institutionId;
    const body = req.body;
    const userId = req.auth?.userId;
    if (!userId) {
        res.status(401).json({ error: "Authentication required" });
        return;
    }
    if (typeof institutionId !== "string" ||
        !mongoose.Types.ObjectId.isValid(institutionId)) {
        res.status(400).json({ error: "Invalid institution ID" });
        return;
    }
    if (!isObject(body) ||
        (body.status !== "active" &&
            body.status !== "suspended" &&
            body.status !== "closed")) {
        res.status(400).json({
            error: "Status must be active, suspended, or closed",
        });
        return;
    }
    try {
        const institution = await updateInstitutionStatusService(userId, institutionId, body.status);
        res.json({ institution });
    }
    catch (error) {
        handlePlatformError(error, res, next);
    }
};
export const getPlatformAnalytics = async (_req, res, next) => {
    try {
        res.json(await getPlatformAnalyticsSummary());
    }
    catch (error) {
        next(error);
    }
};
export const listPlatformAuditEvents = async (req, res, next) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    if (!Number.isSafeInteger(page) ||
        page < 1 ||
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100) {
        res.status(400).json({ error: "Invalid page or limit" });
        return;
    }
    try {
        const filter = { scopeType: "platform" };
        const [events, total] = await Promise.all([
            AuditEvent.find(filter)
                .select("actor action entityType entityId createdAt")
                .sort({ createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean(),
            AuditEvent.countDocuments(filter),
        ]);
        res.json({
            events,
            pagination: { page, limit, total },
        });
    }
    catch (error) {
        next(error);
    }
};
