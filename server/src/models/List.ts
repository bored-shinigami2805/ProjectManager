import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

const listSchema = new Schema(
  {
    boardId: { type: Schema.Types.ObjectId, ref: "Board", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    position: { type: Number, required: true },
  },
  { versionKey: false },
);

listSchema.index({ boardId: 1, position: 1 });

export type List = InferSchemaType<typeof listSchema>;
export type ListDoc = HydratedDocument<List>;

export const ListModel = model("List", listSchema);
