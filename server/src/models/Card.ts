import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";

const checklistItemSchema = new Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 200 },
    done: { type: Boolean, default: false },
  },
  { _id: false },
);

const cardSchema = new Schema(
  {
    listId: { type: Schema.Types.ObjectId, ref: "List", required: true, index: true },
    // Denormalised so authorization can be resolved from the card alone,
    // without a client-supplied board id and without a second lookup.
    boardId: { type: Schema.Types.ObjectId, ref: "Board", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: "", maxlength: 5000 },
    dueDate: { type: Date, default: null },
    labels: { type: [String], default: [] },
    checklist: { type: [checklistItemSchema], default: [] },
    position: { type: Number, required: true },
  },
  { versionKey: false },
);

cardSchema.index({ listId: 1, position: 1 });

export type Card = InferSchemaType<typeof cardSchema>;
export type CardDoc = HydratedDocument<Card>;

export const CardModel = model("Card", cardSchema);
