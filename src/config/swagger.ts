import type { JsonObject } from "swagger-ui-express";

type RequestSchema = {
  required: string[];
  properties: Record<string, unknown>;
};

const errorResponse = {
  description: "Request failed",
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/ErrorResponse" },
    },
  },
};

function documentedOperation(
  tag: string,
  summary: string,
  successCode: "200" | "201",
  pathIds: string[] = [],
  request?: RequestSchema,
  paginated = false,
) {
  const responses: Record<string, unknown> = {
    [successCode]: {
      description: "Request completed successfully",
      content: { "application/json": { schema: { type: "object" } } },
    },
    "400": errorResponse,
    "401": errorResponse,
    "403": errorResponse,
    "404": errorResponse,
    "409": errorResponse,
  };
  return {
    tags: [tag],
    summary,
    security: [{ bearerAuth: [] }],
    ...(pathIds.length
      ? {
          parameters: pathIds.map((name) => ({
            name,
            in: "path",
            required: true,
            schema: { type: "string" },
            description: "MongoDB ObjectId",
          })),
        }
      : {}),
    ...(paginated
      ? {
          parameters: [
            ...(pathIds.length
              ? pathIds.map((name) => ({
                  name,
                  in: "path",
                  required: true,
                  schema: { type: "string" },
                  description: "MongoDB ObjectId",
                }))
              : []),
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
        }
      : {}),
    ...(request
      ? {
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: request.required,
                  properties: request.properties,
                },
              },
            },
          },
        }
      : {}),
    responses,
  };
}

const remainingApiPaths: Record<string, unknown> = {
  "/api/institutions/mine": {
    get: documentedOperation("Institution Workspace", "List the signed-in user's active institution memberships", "200", [], undefined, true),
  },
  "/api/startups/mine": {
    get: documentedOperation("Startups", "List the signed-in user's active startup memberships", "200", [], undefined, true),
  },
  "/api/platform/institutions/{institutionId}/invitations": {
    post: {
      tags: ["Platform"],
      summary: "Invite the initial grant program manager to an institution",
      security: [{ platformAdminAuth: [] }],
      parameters: [{
        name: "institutionId",
        in: "path",
        required: true,
        schema: { type: "string" },
      }],
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["email"],
              properties: { email: { type: "string", format: "email" } },
            },
          },
        },
      },
      responses: {
        "201": {
          description: "Initial manager invitation created; securely deliver its one-time token",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["id", "email", "role", "expiresAt", "inviteToken"],
                properties: {
                  id: { type: "string" },
                  email: { type: "string", format: "email" },
                  role: { $ref: "#/components/schemas/InstitutionRole" },
                  expiresAt: { type: "string", format: "date-time" },
                  inviteToken: { type: "string" },
                },
              },
            },
          },
        },
        "400": errorResponse,
        "401": errorResponse,
        "403": errorResponse,
        "404": errorResponse,
        "409": errorResponse,
      },
    },
  },
  "/api/startups/{startupId}/grants": {
    get: documentedOperation("Startup Operations", "List grant awards for a startup", "200", ["startupId"], undefined, true),
  },
  "/api/institutions/{institutionId}/members": {
    get: documentedOperation("Institution Workspace", "List institution members and roles", "200", ["institutionId"], undefined, true),
  },
  "/api/institutions/{institutionId}/members/{membershipId}": {
    patch: documentedOperation("Institution Workspace", "Update an institution member role or status (manager only)", "200", ["institutionId", "membershipId"], {
      required: [],
      properties: {
        role: { $ref: "#/components/schemas/InstitutionRole" },
        status: { type: "string", enum: ["active", "suspended"] },
      },
    }),
  },
  "/api/institutions/{institutionId}/invitations": {
    get: documentedOperation("Institution Workspace", "List pending institution invitations (manager only)", "200", ["institutionId"], undefined, true),
    post: {
      ...documentedOperation("Institution Workspace", "Invite a member to the institution (manager only)", "201", ["institutionId"], {
        required: ["email", "role"],
        properties: {
          email: { type: "string", format: "email" },
          role: { $ref: "#/components/schemas/InstitutionRole" },
        },
      }),
      responses: {
        "201": {
          description: "Invitation created; securely deliver the one-time token to the invitee",
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["id", "email", "role", "expiresAt", "inviteToken"],
                properties: {
                  id: { type: "string" },
                  email: { type: "string", format: "email" },
                  role: { $ref: "#/components/schemas/InstitutionRole" },
                  expiresAt: { type: "string", format: "date-time" },
                  inviteToken: { type: "string" },
                },
              },
            },
          },
        },
        "400": errorResponse,
        "401": errorResponse,
        "403": errorResponse,
        "404": errorResponse,
        "409": errorResponse,
      },
    },
  },
  "/api/institutions/{institutionId}/invitations/{invitationId}": {
    delete: documentedOperation("Institution Workspace", "Revoke a pending institution invitation (manager only)", "200", ["institutionId", "invitationId"]),
  },
  "/api/startups/{startupId}/grants/{grantAwardId}/accept": {
    post: documentedOperation("Startup Operations", "Accept a grant award", "200", ["startupId", "grantAwardId"]),
  },
  "/api/startups/{startupId}/grants/{grantAwardId}/tranches": {
    get: documentedOperation("Startup Operations", "List award tranches", "200", ["startupId", "grantAwardId"]),
  },
  "/api/startups/{startupId}/grants/{grantAwardId}/submissions": {
    get: documentedOperation("Submissions", "List tranche submissions", "200", ["startupId", "grantAwardId"], undefined, true),
  },
  "/api/startups/{startupId}/grants/{grantAwardId}/tranches/{trancheId}/submissions": {
    post: documentedOperation("Submissions", "Submit expenses and deliverables for a tranche", "201", ["startupId", "grantAwardId", "trancheId"], {
      required: [],
      properties: {
        expenseIds: { type: "array", items: { type: "string" } },
        deliverableIds: { type: "array", items: { type: "string" } },
      },
    }),
  },
  "/api/startups/{startupId}/accounts": {
    get: documentedOperation("Startup Operations", "List ledger accounts", "200", ["startupId"], undefined, true),
    post: documentedOperation("Startup Operations", "Create a ledger account", "201", ["startupId"], {
      required: ["code", "name", "accountType"],
      properties: {
        code: { type: "string" },
        name: { type: "string" },
        accountType: { type: "string", enum: ["asset", "liability", "equity", "income", "expense"] },
      },
    }),
  },
  "/api/startups/{startupId}/journal-entries": {
    get: documentedOperation("Startup Operations", "List journal entries", "200", ["startupId"], undefined, true),
    post: documentedOperation("Startup Operations", "Create a balanced journal entry", "201", ["startupId"], {
      required: ["entryDate", "description", "currency", "lines"],
      properties: {
        entryDate: { type: "string", format: "date-time" },
        description: { type: "string" },
        currency: { type: "string", pattern: "^[A-Za-z]{3}$" },
        grantAwardId: { type: "string" },
        lines: {
          type: "array",
          minItems: 2,
          items: {
            type: "object",
            required: ["accountId", "debitMinor", "creditMinor"],
            properties: {
              accountId: { type: "string" },
              debitMinor: { type: "integer", minimum: 0 },
              creditMinor: { type: "integer", minimum: 0 },
              memo: { type: "string" },
            },
          },
        },
      },
    }),
  },
  "/api/startups/{startupId}/journal-entries/{entryId}/post": {
    post: documentedOperation("Startup Operations", "Post a journal entry", "200", ["startupId", "entryId"]),
  },
  "/api/startups/{startupId}/expenses": {
    get: documentedOperation("Startup Operations", "List expenses", "200", ["startupId"], undefined, true),
    post: documentedOperation("Startup Operations", "Record an expense against a posted journal entry", "201", ["startupId"], {
      required: ["journalEntryId", "expenseDate", "amountMinor", "currency", "category", "description"],
      properties: {
        journalEntryId: { type: "string" },
        grantAwardId: { type: "string" },
        expenseDate: { type: "string", format: "date-time" },
        amountMinor: { type: "integer", minimum: 1 },
        currency: { type: "string", pattern: "^[A-Za-z]{3}$" },
        category: { type: "string" },
        description: { type: "string" },
        evidenceIds: { type: "array", items: { type: "string" } },
      },
    }),
  },
  "/api/startups/{startupId}/evidence": {
    get: documentedOperation("Evidence", "List startup evidence metadata", "200", ["startupId"], undefined, true),
    post: {
      ...documentedOperation("Evidence", "Upload PDF, JPEG, or PNG evidence (maximum 20 MB)", "201", ["startupId"]),
      parameters: [
        { name: "startupId", in: "path", required: true, schema: { type: "string" } },
        { name: "x-file-name", in: "header", required: true, schema: { type: "string" } },
        {
          name: "x-evidence-category",
          in: "header",
          required: false,
          schema: { type: "string", enum: ["receipt", "invoice", "bank_statement", "deliverable", "agreement", "other"] },
        },
        { name: "x-grant-award-id", in: "header", required: false, schema: { type: "string" } },
      ],
      requestBody: {
        required: true,
        content: {
          "application/pdf": { schema: { type: "string", format: "binary" } },
          "image/jpeg": { schema: { type: "string", format: "binary" } },
          "image/png": { schema: { type: "string", format: "binary" } },
        },
      },
    },
  },
  "/api/startups/{startupId}/evidence/{evidenceId}/download": {
    get: documentedOperation("Evidence", "Download an evidence file", "200", ["startupId", "evidenceId"]),
  },
  "/api/startups/{startupId}/activity-logs": {
    get: documentedOperation("Startup Operations", "List startup activity logs", "200", ["startupId"], undefined, true),
    post: documentedOperation("Startup Operations", "Create an activity log", "201", ["startupId"], {
      required: ["title", "details", "activityDate"],
      properties: {
        title: { type: "string" },
        details: { type: "string" },
        activityDate: { type: "string", format: "date-time" },
        grantAwardId: { type: "string" },
      },
    }),
  },
  "/api/startups/{startupId}/grants/{grantAwardId}/tranches/{trancheId}/deliverables": {
    get: documentedOperation("Startup Operations", "List tranche deliverables", "200", ["startupId", "grantAwardId", "trancheId"]),
    post: documentedOperation("Startup Operations", "Create a milestone deliverable", "201", ["startupId", "grantAwardId", "trancheId"], {
      required: ["title", "description"],
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        evidenceIds: { type: "array", items: { type: "string" } },
      },
    }),
  },
  "/api/startups/{startupId}/tasks": {
    get: documentedOperation("Startup Operations", "List team tasks", "200", ["startupId"], undefined, true),
    post: documentedOperation("Startup Operations", "Create a team task", "201", ["startupId"], {
      required: ["assignedTo", "title"],
      properties: {
        assignedTo: { type: "string" },
        title: { type: "string" },
        description: { type: "string" },
        dueDate: { type: "string", format: "date-time" },
      },
    }),
  },
  "/api/startups/{startupId}/tasks/{taskId}/status": {
    patch: documentedOperation("Startup Operations", "Update a team task status", "200", ["startupId", "taskId"], {
      required: ["status"],
      properties: { status: { type: "string", enum: ["open", "in_progress", "completed", "cancelled"] } },
    }),
  },
  "/api/institutions/{institutionId}/funds": {
    get: documentedOperation("Grant Administration", "List institution funds", "200", ["institutionId"], undefined, true),
    post: documentedOperation("Grant Administration", "Create a fund", "201", ["institutionId"], {
      required: ["name", "code", "currency", "totalAmountMinor"],
      properties: {
        name: { type: "string" },
        code: { type: "string" },
        currency: { type: "string", pattern: "^[A-Za-z]{3}$" },
        totalAmountMinor: { type: "integer", minimum: 1 },
      },
    }),
  },
  "/api/institutions/{institutionId}/programs": {
    get: documentedOperation("Grant Administration", "List grant programs", "200", ["institutionId"], undefined, true),
    post: documentedOperation("Grant Administration", "Create a grant program", "201", ["institutionId"], {
      required: ["fundId", "code", "name", "budgetMinor", "currency"],
      properties: {
        fundId: { type: "string" },
        code: { type: "string" },
        name: { type: "string" },
        description: { type: "string" },
        budgetMinor: { type: "integer", minimum: 1 },
        currency: { type: "string", pattern: "^[A-Za-z]{3}$" },
        applicationOpensAt: { type: "string", format: "date-time" },
        applicationClosesAt: { type: "string", format: "date-time" },
      },
    }),
  },
  "/api/institutions/{institutionId}/programs/{programId}/status": {
    patch: documentedOperation("Grant Administration", "Change grant program status", "200", ["institutionId", "programId"], {
      required: ["status"],
      properties: { status: { type: "string", enum: ["draft", "open", "closed", "archived"] } },
    }),
  },
  "/api/institutions/{institutionId}/programs/{programId}/awards": {
    get: documentedOperation("Grant Administration", "List program awards", "200", ["institutionId", "programId"], undefined, true),
    post: documentedOperation("Grant Administration", "Award a grant to a startup", "201", ["institutionId", "programId"], {
      required: ["startupId", "awardedAmountMinor", "currency"],
      properties: {
        startupId: { type: "string" },
        awardedAmountMinor: { type: "integer", minimum: 1 },
        currency: { type: "string", pattern: "^[A-Za-z]{3}$" },
        startDate: { type: "string", format: "date-time" },
        endDate: { type: "string", format: "date-time" },
      },
    }),
  },
  "/api/institutions/{institutionId}/awards/{grantAwardId}/tranches": {
    get: documentedOperation("Grant Administration", "List award tranches", "200", ["institutionId", "grantAwardId"]),
    post: documentedOperation("Grant Administration", "Create an award tranche", "201", ["institutionId", "grantAwardId"], {
      required: ["sequence", "amountMinor", "milestone"],
      properties: {
        sequence: { type: "integer", minimum: 1 },
        amountMinor: { type: "integer", minimum: 1 },
        milestone: { type: "string" },
        plannedDate: { type: "string", format: "date-time" },
      },
    }),
  },
  "/api/institutions/{institutionId}/reviews": {
    get: documentedOperation("Submissions", "List the institution review queue", "200", ["institutionId"], undefined, true),
  },
  "/api/institutions/{institutionId}/submissions/{submissionId}/reviews": {
    post: documentedOperation("Submissions", "Review a submission or its item", "200", ["institutionId", "submissionId"], {
      required: ["targetModel", "targetId", "decision"],
      properties: {
        targetModel: { type: "string", enum: ["TrancheSubmission", "Expense", "MilestoneDeliverable"] },
        targetId: { type: "string" },
        decision: { type: "string", enum: ["approved", "rejected", "changes_requested"] },
        comment: { type: "string" },
      },
    }),
  },
  "/api/institutions/{institutionId}/submissions/{submissionId}/signoffs": {
    post: documentedOperation("Submissions", "Record a committee disbursement signoff", "201", ["institutionId", "submissionId"], {
      required: ["decision"],
      properties: {
        decision: { type: "string", enum: ["approved", "rejected"] },
        comment: { type: "string" },
      },
    }),
  },
  "/api/institutions/{institutionId}/submissions/{submissionId}/disbursements": {
    post: documentedOperation("Submissions", "Reconcile a disbursement", "201", ["institutionId", "submissionId"], {
      required: ["paymentReference", "amountMinor", "currency", "paymentDate"],
      properties: {
        paymentReference: { type: "string" },
        amountMinor: { type: "integer", minimum: 1 },
        currency: { type: "string", pattern: "^[A-Za-z]{3}$" },
        paymentDate: { type: "string", format: "date-time" },
      },
    }),
  },
};

export const swaggerSpec: JsonObject = {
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
    { name: "Startup Operations", description: "Startup finance, evidence, activity, and task workflows" },
    { name: "Institution Workspace", description: "Institution invitations, memberships, and role management" },
    { name: "Grant Administration", description: "Institution fund, program, award, and tranche management" },
    { name: "Submissions", description: "Grant submission review, approval, and disbursement" },
    { name: "Evidence", description: "Startup evidence metadata and file access" },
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
      InstitutionRole: {
        type: "string",
        enum: ["grant_program_manager", "financial_reviewer", "committee_approver"],
      },
      StartupInviteRole: {
        type: "string",
        enum: ["finance_lead", "operations_lead"],
      },
    },
  },
  paths: {
    ...remainingApiPaths,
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
                required: ["name", "legalName", "slug"],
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
                  required: ["id", "email", "role", "expiresAt", "inviteToken"],
                  properties: {
                    id: { type: "string" },
                    email: { type: "string", format: "email" },
                    role: { $ref: "#/components/schemas/StartupInviteRole" },
                    expiresAt: { type: "string", format: "date-time" },
                    inviteToken: {
                      type: "string",
                      description: "Returned to the authenticated founder to copy the invitation link",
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
        summary: "Accept a startup or institution workspace invitation",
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
                  required: ["message", "workspaceModel", "role"],
                  properties: {
                    message: { type: "string", example: "Invitation accepted" },
                    workspaceModel: { type: "string", enum: ["Startup", "Institution"] },
                    startupId: { type: "string" },
                    institutionId: { type: "string" },
                    role: {
                      oneOf: [
                        { $ref: "#/components/schemas/StartupInviteRole" },
                        { $ref: "#/components/schemas/InstitutionRole" },
                      ],
                    },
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
            description: "User is already a member of this workspace",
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
