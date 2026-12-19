import "express";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: number;
        role: "attendee" | "organizer";
      };
    }
  }
}

export {};
