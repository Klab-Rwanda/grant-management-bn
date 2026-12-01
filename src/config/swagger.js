export const swaggerSpec = {
    openapi: "3.0.3",
    info: {
        title: "GrantManagement API",
        version: "1.0.0",
        description: "API documentation for GrantManagement backend services",
    },
    servers: [
        {
            url: "/",
            description: "Current server",
        },
    ],
    tags: [
        { name: "Health", description: "Service health check" },
        { name: "Auth", description: "User authentication and profile" },
        { name: "Startups", description: "Startup workspace management and invitations" },
        { name: "Invitations", description: "Workspace invitation acceptance" },
        { name: "Platform Auth", description: "Platform administrator authentication" },
        { name: "Platform", description: "Ecosystem platform administration" },
    ],
    components: {
        securitySchemes: {
            bearerAuth: {
                type: "http",
                scheme: "bearer",
                bearerFormat: "JWT",
                description: "Access token obtained from /api/auth/login or /api/auth/register",
            },
            platformAdminAuth: {
                type: "http",
                scheme: "bearer",
                bearerFormat: "JWT",
                description: "Platform admin access token obtained from /api/platform/auth/login",
            },
        },
        schemas: {
            ErrorResponse: {
                type: "object",
                required: ["error"],
                properties: {
                    error: { type: "string" },
                },
            },
            UserSummary: {
                type: "object",
                required: ["id", "name", "email"],
                properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    email: { type: "string", format: "email" },
                },
            },
            AuthResponse: {
                type: "object",
                required: ["user", "accessToken"],
                properties: {
                    user: { $ref: "#/components/schemas/UserSummary" },
                    accessToken: { type: "string" },
                },
            },
            Pagination: {
                type: "object",
                required: ["page", "limit", "total"],
                properties: {
                    page: { type: "integer", example: 1 },
                    limit: { type: "integer", example: 20 },
                    total: { type: "integer", example: 0 },
                },
            },
            InstitutionStatus: {
                type: "string",
                enum: ["active", "suspended", "closed"],
            },
            StartupInviteRole: {
                type: "string",
                enum: ["finance_lead", "operations_lead"],
            },
        },
    },
    paths: {
        "/": {
            get: {
                tags: ["Health"],
                summary: "API root status",
                responses: {
                    "200": {
                        description: "API is running",
                        content: {
                            "text/plain": {
                                schema: {
                                    type: "string",
                                    example: "GrantManagement API is running",
                                },
                            },
                        },
                    },
                },
            },
        },
        "/api/auth/register": {
            post: {
                tags: ["Auth"],
                summary: "Register a new user account",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["name", "email", "password"],
                                properties: {
                                    name: { type: "string", minLength: 1, example: "Ada Lovelace" },
                                    email: { type: "string", format: "email", example: "ada@example.com" },
                                    password: {
                                        type: "string",
                                        minLength: 8,
                                        maxLength: 72,
                                        format: "password",
                                        example: "StrongPass123",
                                    },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "201": {
                        description: "User registered",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/AuthResponse" },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid registration payload",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "409": {
                        description: "Account with this email already exists",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/auth/login": {
            post: {
                tags: ["Auth"],
                summary: "Sign in as a standard user",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["email", "password"],
                                properties: {
                                    email: { type: "string", format: "email", example: "ada@example.com" },
                                    password: { type: "string", format: "password", example: "StrongPass123" },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "200": {
                        description: "Authenticated",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/AuthResponse" },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid email or password format",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Invalid email or password",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/auth/profile": {
            get: {
                tags: ["Auth"],
                summary: "Get the authenticated user's profile",
                security: [{ bearerAuth: [] }],
                responses: {
                    "200": {
                        description: "Current user profile",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["user"],
                                    properties: {
                                        user: { $ref: "#/components/schemas/UserSummary" },
                                    },
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Authentication required or invalid token",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/startups": {
            post: {
                tags: ["Startups"],
                summary: "Create a startup workspace",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["name", "legalName", "slug", "country"],
                                properties: {
                                    name: { type: "string", example: "Acme Labs" },
                                    legalName: { type: "string", example: "Acme Labs Inc." },
                                    slug: {
                                        type: "string",
                                        pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
                                        example: "acme-labs",
                                    },
                                    country: { type: "string", example: "US" },
                                    registrationNumber: { type: "string", example: "REG-12345" },
                                    sector: { type: "string", example: "CleanTech" },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "201": {
                        description: "Startup workspace created",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["startup", "membership"],
                                    properties: {
                                        startup: {
                                            type: "object",
                                            required: ["id", "name", "slug"],
                                            properties: {
                                                id: { type: "string" },
                                                name: { type: "string" },
                                                slug: { type: "string" },
                                            },
                                        },
                                        membership: {
                                            type: "object",
                                            required: ["role"],
                                            properties: {
                                                role: { type: "string", example: "founder_ceo" },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid startup payload",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Authentication required",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "409": {
                        description: "Startup slug already in use",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/startups/{startupId}/invitations": {
            post: {
                tags: ["Startups"],
                summary: "Invite a member to a startup workspace (founder_ceo only)",
                security: [{ bearerAuth: [] }],
                parameters: [
                    {
                        name: "startupId",
                        in: "path",
                        required: true,
                        schema: { type: "string" },
                        description: "Startup ObjectId",
                    },
                ],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["email", "role"],
                                properties: {
                                    email: { type: "string", format: "email", example: "finance@example.com" },
                                    role: { $ref: "#/components/schemas/StartupInviteRole" },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "201": {
                        description: "Invitation created",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["id", "email", "role", "expiresAt"],
                                    properties: {
                                        id: { type: "string" },
                                        email: { type: "string", format: "email" },
                                        role: { $ref: "#/components/schemas/StartupInviteRole" },
                                        expiresAt: { type: "string", format: "date-time" },
                                        inviteToken: {
                                            type: "string",
                                            description: "Returned in non-production environments",
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid startup ID, email, or role",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Authentication required",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "403": {
                        description: "Insufficient startup membership or role permissions",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "409": {
                        description: "Pending invitation already exists for this email",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/invitations/accept": {
            post: {
                tags: ["Invitations"],
                summary: "Accept a startup workspace invitation",
                security: [{ bearerAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["inviteToken"],
                                properties: {
                                    inviteToken: { type: "string" },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "200": {
                        description: "Invitation accepted",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["message", "startupId", "role"],
                                    properties: {
                                        message: { type: "string", example: "Invitation accepted" },
                                        startupId: { type: "string" },
                                        role: { $ref: "#/components/schemas/StartupInviteRole" },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid, expired, or already used invitation token",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Authentication required or inactive account",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "403": {
                        description: "Signed-in email does not match invited email",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "409": {
                        description: "User is already a member of this startup",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/platform/auth/login": {
            post: {
                tags: ["Platform Auth"],
                summary: "Sign in as a platform ecosystem administrator",
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["email", "password"],
                                properties: {
                                    email: { type: "string", format: "email", example: "admin@example.com" },
                                    password: { type: "string", format: "password", example: "StrongPass123" },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "200": {
                        description: "Authenticated as platform admin",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/AuthResponse" },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid email or password format",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Invalid email or password",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/platform/health": {
            get: {
                tags: ["Platform"],
                summary: "Check platform and database health",
                security: [{ platformAdminAuth: [] }],
                responses: {
                    "200": {
                        description: "Platform is healthy",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["status", "database", "uptimeSeconds", "checkedAt"],
                                    properties: {
                                        status: { type: "string", enum: ["healthy", "degraded"] },
                                        database: { type: "string", enum: ["connected", "disconnected"] },
                                        uptimeSeconds: { type: "integer" },
                                        checkedAt: { type: "string", format: "date-time" },
                                    },
                                },
                            },
                        },
                    },
                    "503": {
                        description: "Platform database is disconnected",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["status", "database", "uptimeSeconds", "checkedAt"],
                                    properties: {
                                        status: { type: "string", example: "degraded" },
                                        database: { type: "string", example: "disconnected" },
                                        uptimeSeconds: { type: "integer" },
                                        checkedAt: { type: "string", format: "date-time" },
                                    },
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Authentication required or invalid admin token",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "403": {
                        description: "Ecosystem administrator access required",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/platform/institutions": {
            post: {
                tags: ["Platform"],
                summary: "Provision a new institution",
                security: [{ platformAdminAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["name", "slug", "country"],
                                properties: {
                                    name: { type: "string", example: "National Science Foundation" },
                                    slug: {
                                        type: "string",
                                        pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
                                        example: "national-science-foundation",
                                    },
                                    country: { type: "string", example: "US" },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "201": {
                        description: "Institution provisioned",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["institution"],
                                    properties: {
                                        institution: {
                                            type: "object",
                                            required: ["id", "name", "slug", "country", "status"],
                                            properties: {
                                                id: { type: "string" },
                                                name: { type: "string" },
                                                slug: { type: "string" },
                                                country: { type: "string" },
                                                status: { $ref: "#/components/schemas/InstitutionStatus" },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid institution payload",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Authentication required or invalid admin token",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "403": {
                        description: "Ecosystem administrator access required",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "409": {
                        description: "Institution with that slug already exists",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
            get: {
                tags: ["Platform"],
                summary: "List institutions",
                security: [{ platformAdminAuth: [] }],
                parameters: [
                    {
                        name: "page",
                        in: "query",
                        schema: { type: "integer", minimum: 1, default: 1 },
                    },
                    {
                        name: "limit",
                        in: "query",
                        schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
                    },
                ],
                responses: {
                    "200": {
                        description: "Paginated institutions list",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["institutions", "pagination"],
                                    properties: {
                                        institutions: {
                                            type: "array",
                                            items: {
                                                type: "object",
                                                properties: {
                                                    _id: { type: "string" },
                                                    name: { type: "string" },
                                                    slug: { type: "string" },
                                                    country: { type: "string" },
                                                    status: { $ref: "#/components/schemas/InstitutionStatus" },
                                                    createdAt: { type: "string", format: "date-time" },
                                                },
                                            },
                                        },
                                        pagination: { $ref: "#/components/schemas/Pagination" },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid page or limit",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Authentication required or invalid admin token",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "403": {
                        description: "Ecosystem administrator access required",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/platform/institutions/{institutionId}/status": {
            patch: {
                tags: ["Platform"],
                summary: "Update an institution's status",
                security: [{ platformAdminAuth: [] }],
                parameters: [
                    {
                        name: "institutionId",
                        in: "path",
                        required: true,
                        schema: { type: "string" },
                        description: "Institution ObjectId",
                    },
                ],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["status"],
                                properties: {
                                    status: { $ref: "#/components/schemas/InstitutionStatus" },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "200": {
                        description: "Institution status updated",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["institution"],
                                    properties: {
                                        institution: {
                                            type: "object",
                                            required: ["id", "name", "slug", "status"],
                                            properties: {
                                                id: { type: "string" },
                                                name: { type: "string" },
                                                slug: { type: "string" },
                                                status: { $ref: "#/components/schemas/InstitutionStatus" },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid institution ID or status",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Authentication required or invalid admin token",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "403": {
                        description: "Ecosystem administrator access required",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "404": {
                        description: "Institution not found",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/platform/analytics": {
            get: {
                tags: ["Platform"],
                summary: "Get platform-wide status counts",
                security: [{ platformAdminAuth: [] }],
                responses: {
                    "200": {
                        description: "Platform analytics summary",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["institutions", "startups", "grantPrograms", "generatedAt"],
                                    properties: {
                                        institutions: {
                                            type: "object",
                                            additionalProperties: { type: "integer" },
                                        },
                                        startups: {
                                            type: "object",
                                            additionalProperties: { type: "integer" },
                                        },
                                        grantPrograms: {
                                            type: "object",
                                            additionalProperties: { type: "integer" },
                                        },
                                        generatedAt: { type: "string", format: "date-time" },
                                    },
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Authentication required or invalid admin token",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "403": {
                        description: "Ecosystem administrator access required",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/platform/audit-events": {
            get: {
                tags: ["Platform"],
                summary: "List platform audit events",
                security: [{ platformAdminAuth: [] }],
                parameters: [
                    {
                        name: "page",
                        in: "query",
                        schema: { type: "integer", minimum: 1, default: 1 },
                    },
                    {
                        name: "limit",
                        in: "query",
                        schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
                    },
                ],
                responses: {
                    "200": {
                        description: "Paginated platform audit events",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    required: ["events", "pagination"],
                                    properties: {
                                        events: {
                                            type: "array",
                                            items: {
                                                type: "object",
                                                properties: {
                                                    _id: { type: "string" },
                                                    actor: { type: "string" },
                                                    action: { type: "string" },
                                                    entityType: { type: "string" },
                                                    entityId: { type: "string" },
                                                    createdAt: { type: "string", format: "date-time" },
                                                },
                                            },
                                        },
                                        pagination: { $ref: "#/components/schemas/Pagination" },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid page or limit",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Authentication required or invalid admin token",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "403": {
                        description: "Ecosystem administrator access required",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
    },
};
