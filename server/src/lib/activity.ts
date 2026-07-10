import type { ClientSession, Types } from "mongoose";
import { ActivityModel, type TargetType, type Verb } from "../models/Activity";

interface LogInput {
  boardId: Types.ObjectId;
  actorId: string;
  verb: Verb;
  targetType: TargetType;
  targetId?: Types.ObjectId | null;
  /** Server-authored display strings only. Never a request body. */
  meta?: Record<string, string>;
}

export async function logActivity(input: LogInput, session?: ClientSession): Promise<void> {
  await ActivityModel.create(
    [
      {
        boardId: input.boardId,
        actorId: input.actorId,
        verb: input.verb,
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        meta: input.meta ?? {},
      },
    ],
    session ? { session } : {},
  );
}
