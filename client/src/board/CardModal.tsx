import { useState } from "react";
import { Modal } from "../components/Modal";
import { Button } from "../components/Button";
import { Field, TextArea } from "../components/Field";
import type { Card, ChecklistItem } from "../lib/types";
import styles from "./CardModal.module.css";

const LABELS = ["clay", "moss", "slate", "plum", "rust"] as const;

interface Props {
  card: Card;
  editable: boolean;
  onClose: () => void;
  onSave: (patch: Partial<Card>) => Promise<void>;
  onDelete: () => void;
}

export function CardModal({ card, editable, onClose, onSave, onDelete }: Props) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const [dueDate, setDueDate] = useState(card.dueDate ? card.dueDate.slice(0, 10) : "");
  const [labels, setLabels] = useState<string[]>(card.labels);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(card.checklist);
  const [newItem, setNewItem] = useState("");
  const [busy, setBusy] = useState(false);

  function toggleLabel(label: string) {
    setLabels((current) =>
      current.includes(label) ? current.filter((item) => item !== label) : [...current, label],
    );
  }

  async function save() {
    setBusy(true);
    try {
      await onSave({
        title: title.trim() || card.title,
        description,
        dueDate: dueDate ? new Date(dueDate).toISOString() : null,
        labels,
        checklist,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  }

  const deleteButton = editable ? (
    <Button variant="danger" size="sm" onClick={onDelete}>
      Delete
    </Button>
  ) : undefined;

  return (
    <Modal title={editable ? "Edit card" : "Card"} onClose={onClose} headerAction={deleteButton}>
      <div className={styles.body}>
        <Field
          label="Title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          disabled={!editable}
          maxLength={200}
        />
        <TextArea
          label="Description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          disabled={!editable}
          maxLength={5000}
          placeholder="Plain text. Links are not clickable, on purpose."
        />
        <Field
          label="Due date"
          type="date"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
          disabled={!editable}
        />

        <div className={styles.group}>
          <span className={styles.groupLabel}>Labels</span>
          <div className={styles.labels}>
            {LABELS.map((label) => (
              <button
                key={label}
                type="button"
                className={styles.labelChip}
                data-label={label}
                data-on={labels.includes(label) || undefined}
                onClick={() => editable && toggleLabel(label)}
                disabled={!editable}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.group}>
          <span className={styles.groupLabel}>
            Checklist{" "}
            <span className="tabular">
              {checklist.filter((item) => item.done).length}/{checklist.length}
            </span>
          </span>
          <ul className={styles.checklist}>
            {checklist.map((item, index) => (
              <li key={index} className={styles.checkItem}>
                <label className={styles.checkLabel}>
                  <input
                    type="checkbox"
                    checked={item.done}
                    disabled={!editable}
                    onChange={() =>
                      setChecklist((current) =>
                        current.map((entry, i) =>
                          i === index ? { ...entry, done: !entry.done } : entry,
                        ),
                      )
                    }
                  />
                  <span data-done={item.done || undefined}>{item.text}</span>
                </label>
                {editable && (
                  <button
                    type="button"
                    className={styles.checkRemove}
                    aria-label="Remove item"
                    onClick={() =>
                      setChecklist((current) => current.filter((_, i) => i !== index))
                    }
                  >
                    &times;
                  </button>
                )}
              </li>
            ))}
          </ul>
          {editable && (
            <form
              className={styles.addItem}
              onSubmit={(event) => {
                event.preventDefault();
                const text = newItem.trim();
                if (!text) return;
                setChecklist((current) => [...current, { text, done: false }]);
                setNewItem("");
              }}
            >
              <input
                className={styles.addItemInput}
                value={newItem}
                onChange={(event) => setNewItem(event.target.value)}
                placeholder="Add an item"
                maxLength={200}
              />
              <Button type="submit" size="sm" variant="ghost" disabled={!newItem.trim()}>
                Add
              </Button>
            </form>
          )}
        </div>
      </div>

      {editable && (
        <div className={styles.footer}>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy}>
            {busy ? "Saving..." : "Save changes"}
          </Button>
        </div>
      )}
    </Modal>
  );
}
