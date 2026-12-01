import { createStartupWorkspace, StartupServiceError, } from "../services/startup.service";
function isObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function handleStartupError(error, res, next) {
    if (error instanceof StartupServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
    }
    next(error);
}
export const createStartup = async (req, res, next) => {
    const userId = req.auth?.userId;
    const body = req.body;
    if (!userId) {
        res.status(401).json({ error: "Authentication required" });
        return;
    }
    if (!isObject(body) ||
        typeof body.name !== "string" ||
        !body.name.trim() ||
        typeof body.legalName !== "string" ||
        !body.legalName.trim() ||
        typeof body.slug !== "string" ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(body.slug.trim()) ||
        typeof body.country !== "string" ||
        !body.country.trim()) {
        res.status(400).json({
            error: "Provide a name, legal name, valid slug, and country",
        });
        return;
    }
    if ((body.registrationNumber !== undefined &&
        typeof body.registrationNumber !== "string") ||
        (body.sector !== undefined && typeof body.sector !== "string")) {
        res.status(400).json({ error: "Optional fields must be text" });
        return;
    }
    try {
        const result = await createStartupWorkspace(userId, {
            name: body.name,
            legalName: body.legalName,
            slug: body.slug,
            country: body.country,
            registrationNumber: body.registrationNumber,
            sector: body.sector,
        });
        res.status(201).json(result);
    }
    catch (error) {
        handleStartupError(error, res, next);
    }
};
