import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    createdAt: { type: Date, default: Date.now },

    // Bumped on logout, password change and refresh-token reuse. Every access
    // and refresh token carries the version it was minted with, so bumping it
    // invalidates every outstanding token for this user immediately.
    tokenVersion: { type: Number, default: 0 },

    // The id (jti) of the single refresh token currently considered live.
    // Rotation overwrites it, which is what makes the previous token dead.
    refreshTokenId: { type: String, default: null },
  },
  { versionKey: false },
);

export type User = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<User>;

export const UserModel = model("User", userSchema);
