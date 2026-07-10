import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

export const VERBS = ["created", "updated", "moved", "deleted", "joined", "left"] as const;
export type Verb = (typeof VERBS)[number];

export const TARGET_TYPES = ["board", "list", "card", "member"] as const;
export type TargetType = (typeof TARGET_TYPES)[number];

const NINETY_DAYS_IN_SECONDS = 60 * 60 * 24 * 90;

const activitySchema = new Schema(
  {
    boardId: { type: Schema.Types.ObjectId, ref: "Board", required: true, index: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    verb: { type: String, enum: VERBS, required: true },
    targetType: { type: String, enum: TARGET_TYPES, required: true },
    targetId: { type: Schema.Types.ObjectId, required: false, default: null },
    // Small, server-authored bag of display strings (titles, list names).
    // Never populated from an unvalidated request body.
    meta: { type: Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now, expires: NINETY_DAYS_IN_SECONDS },
  },
  { versionKey: false, minimize: false },
);

activitySchema.index({ boardId: 1, _id: -1 });

export type Activity = InferSchemaType<typeof activitySchema>;
export type ActivityDoc = HydratedDocument<Activity>;

export const ActivityModel = model("Activity", activitySchema);
