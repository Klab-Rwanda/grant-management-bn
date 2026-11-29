import "express";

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
    }
  }
}

export {};