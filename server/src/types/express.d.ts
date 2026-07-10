import type { BoardDoc, Role } from "../models/Board";

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. Present on every authenticated route. */
      user?: { id: string; tokenVersion: number };
      /** Set by authorizeBoard. The board the caller has proven access to. */
      board?: BoardDoc;
      /** The caller's effective role on req.board. */
      boardRole?: Role;
      requestId?: string;
    }
  }
}

export {};
