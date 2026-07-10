import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Card } from "../lib/types";
import styles from "./CardTile.module.css";

interface Props {
  card: Card;
  editable: boolean;
  onOpen: (card: Card) => void;
}

/**
 * A single card. The title, labels and any text come straight from the server
 * and are rendered as React children, i.e. as text nodes. Nothing here builds
 * HTML from a string, so a card titled `<img onerror=...>` shows those
 * characters and never executes.
 */
export function CardTile({ card, editable, onOpen }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    data: { type: "card", listId: card.listId },
    disabled: !editable,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const done = card.checklist.filter((item) => item.done).length;

  return (
    <li
      ref={setNodeRef}
      style={style}
      className={styles.card}
      data-dragging={isDragging || undefined}
    >
      <button
        type="button"
        className={styles.hit}
        onClick={() => onOpen(card)}
        {...(editable ? { ...attributes, ...listeners } : {})}
      >
        {card.labels.length > 0 && (
          <span className={styles.labels}>
            {card.labels.map((label) => (
              <span key={label} className={styles.label} data-label={label}>
                {label}
              </span>
            ))}
          </span>
        )}
        <span className={styles.title}>{card.title}</span>
        <span className={styles.footer}>
          {card.dueDate && (
            <span className={`${styles.due} tabular`}>
              {new Date(card.dueDate).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}
            </span>
          )}
          {card.checklist.length > 0 && (
            <span className={`${styles.checkCount} tabular`}>
              {done}/{card.checklist.length}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
