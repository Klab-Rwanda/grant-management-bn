import "express";
import type { InstitutionRole } from "../models/roles";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
      };
      startupAccess?: {
        startupId: string;
        role: string;
      };
      institutionAccess?: {
        institutionId: string;
        role: InstitutionRole;
      };
    }
  }
}

export {};