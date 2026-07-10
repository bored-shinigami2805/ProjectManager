import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { Activity } from "../lib/types";
import styles from "./ActivityPanel.module.css";

/** Human sentence for one activity row. All values are rendered as text. */
function describe(item: Activity): string {
  const what = item.meta.title || item.meta.name || item.targetType;
  const verb =
    item.verb === "created"
      ? "created"
      : item.verb === "updated"
        ? "updated"
        : item.verb === "moved"
          ? "moved"
          : item.verb === "deleted"
            ? "deleted"
            : item.verb === "joined"
              ? "added"
              : "removed";
  return `${verb} ${item.targetType} ${what}`.trim();
}

export function ActivityPanel({ boardId, onClose }: { boardId: string; onClose: () => void }) {
  const [items, setItems] = useState<Activity[] | null>(null);

  useEffect(() => {
    let active = true;
    api<{ activity: Activity[] }>(`/api/boards/${boardId}/activity?limit=50`)
      .then((data) => {
        if (active) setItems(data.activity);
      })
      .catch(() => {
        if (active) setItems([]);
      });
    return () => {
      active = false;
    };
  }, [boardId]);

  return (
    <aside className={styles.panel} aria-label="Activity log">
      <header className={styles.header}>
        <h2 className={styles.title}>Activity</h2>
        <button className={styles.close} aria-label="Close activity" onClick={onClose}>
          &times;
        </button>
      </header>
      {items === null ? (
        <p className={styles.muted}>Loading...</p>
      ) : items.length === 0 ? (
        <p className={styles.muted}>Nothing has happened here yet.</p>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => (
            <li key={item.id} className={styles.row}>
              <span className={styles.line}>
                <strong>{item.actor}</strong> {describe(item)}
              </span>
              <time className={`${styles.time} tabular`} dateTime={item.createdAt}>
                {new Date(item.createdAt).toLocaleString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </time>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
