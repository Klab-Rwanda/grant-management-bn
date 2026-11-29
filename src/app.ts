import express from "express";
import invitationRoutes from "./routes/invitation.routes";
import authenticateRoutes from "./routes/authenticate.routes";
import startupRoutes from "./routes/startup.routes";

const app = express();

app.use(express.json());
app.use("/api/auth", authenticateRoutes);
app.use("/api/startups", startupRoutes);
app.use("/api/invitations", invitationRoutes);

app.get("/", (_req, res) => {
  res.send("GrantManagement API is running");
});

export default app;