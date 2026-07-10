import { useEffect, useRef, useState } from "react";
import { useSortable, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { CardTile } from "./CardTile";
import { Button } from "../components/Button";
import type { Card, List } from "../lib/types";
import styles from "./ListColumn.module.css";

interface Props {
  list: List;
  cards: Card[];
  editable: boolean;
  registerAddCard: (listId: string, fn: () => void) => void;
  onOpenCard: (card: Card) => void;
  onAddCard: (listId: string, title: string) => Promise<void>;
  onRenameList: (list: List, title: string) => Promise<void>;
  onDeleteList: (list: List) => void;
}

export function ListColumn({
  list,
  cards,
  editable,
  registerAddCard,
  onOpenCard,
  onAddCard,
  onRenameList,
  onDeleteList,
}: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: list.id,
    data: { type: "list" },
    disabled: !editable,
  });

  // A dedicated droppable so a card can be dropped onto an empty column.
  const { setNodeRef: setDropRef } = useDroppable({
    id: `list-drop-${list.id}`,
    data: { type: "list-drop", listId: list.id },
  });

  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(list.title);

  // Let the board's `n` shortcut open this list's add-card form.
  const openAdd = useRef(() => setAdding(true));
  openAdd.current = () => setAdding(true);
  useEffect(() => {
    registerAddCard(list.id, () => openAdd.current());
  }, [list.id, registerAddCard]);

  const style = { transform: CSS.Transform.toString(transform), transition };

  async function submitCard(event: React.FormEvent) {
    event.preventDefault();
    const title = draft.trim();
    if (!title) return;
    setDraft("");
    setAdding(false);
    await onAddCard(list.id, title);
  }

  async function submitTitle() {
    const title = titleDraft.trim();
    setEditingTitle(false);
    if (title && title !== list.title) await onRenameList(list, title);
    else setTitleDraft(list.title);
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={styles.column}
      data-dragging={isDragging || undefined}
    >
      <div className={styles.header}>
        {editingTitle && editable ? (
          <input
            className={styles.titleInput}
            value={titleDraft}
            autoFocus
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={submitTitle}
            onKeyDown={(event) => {
              if (event.key === "Enter") submitTitle();
              if (event.key === "Escape") {
                setEditingTitle(false);
                setTitleDraft(list.title);
              }
            }}
            maxLength={120}
          />
        ) : (
          <button
            className={styles.title}
            onClick={() => editable && setEditingTitle(true)}
            {...(editable ? { ...attributes, ...listeners } : {})}
          >
            {list.title}
            <span className={`${styles.count} tabular`}>{cards.length}</span>
          </button>
        )}
        {editable && (
          <button
            className={styles.remove}
            aria-label={`Delete list ${list.title}`}
            onClick={() => onDeleteList(list)}
          >
            &times;
          </button>
        )}
      </div>

      <SortableContext items={cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
        <ul className={styles.cards} ref={setDropRef}>
          {cards.map((card) => (
            <CardTile key={card.id} card={card} editable={editable} onOpen={onOpenCard} />
          ))}
        </ul>
      </SortableContext>

      {editable &&
        (adding ? (
          <form className={styles.addForm} onSubmit={submitCard}>
            <textarea
              className={styles.addInput}
              value={draft}
              autoFocus
              placeholder="What needs doing?"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void submitCard(event);
                }
                if (event.key === "Escape") {
                  setAdding(false);
                  setDraft("");
                }
              }}
              rows={2}
            />
            <div className={styles.addActions}>
              <Button type="submit" size="sm" disabled={!draft.trim()}>
                Add card
              </Button>
              <Button
                type="button"
                size="sm"
                variant="subtle"
                onClick={() => {
                  setAdding(false);
                  setDraft("");
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <button className={styles.addTrigger} data-add-card={list.id} onClick={() => setAdding(true)}>
            + Add a card
          </button>
        ))}
    </div>
  );
}
