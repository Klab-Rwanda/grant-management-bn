import express, { type ErrorRequestHandler } from "express";
import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger";
import invitationRoutes from "./routes/invitation.routes";
import authenticateRoutes from "./routes/authenticate.routes";
import startupRoutes from "./routes/startup.routes";
import platformAuthRoutes from "./routes/platformAuth.routes";
import platformRoutes from "./routes/platform.routes";
import institutionRoutes from "./routes/institution.routes";
const app = express();

const configuredOrigins = (process.env.APP_ORIGIN ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.get("origin");
  const originAllowed =
    configuredOrigins.length === 0 || (origin !== undefined && configuredOrigins.includes(origin));
  if (origin && originAllowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
  }

  if (req.method === "OPTIONS") {
    res.sendStatus(origin && originAllowed ? 204 : 403);
    return;
  }

  next();
});

app.use(express.json());
app.use("/api/auth", authenticateRoutes);
app.use("/api/startups", startupRoutes);
app.use("/api/institutions", institutionRoutes);
app.use("/api/invitations", invitationRoutes);
app.use("/api/platform/auth", platformAuthRoutes);
app.use("/api/platform", platformRoutes);   

app.get("/api-docs.json", (_req, res) => {
  res.json(swaggerSpec);
});
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.get("/", (_req, res) => {
  res.send("GrantManagement API is running");
});

const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (
    err instanceof SyntaxError &&
    "status" in err &&
    err.status === 400 &&
    "body" in err
  ) {
    res.status(400).json({ error: "Invalid JSON in request body" });
    return;
  }

  if (res.headersSent) {
    next(err);
    return;
  }

  console.error(err);
  res.status(500).json({ error: "Internal server error" });
};

app.use(errorHandler);

export default app;