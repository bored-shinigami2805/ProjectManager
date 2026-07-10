import { Modal } from "./Modal";
import styles from "./ShortcutSheet.module.css";

const SHORTCUTS: Array<{ keys: string; does: string }> = [
  { keys: "n", does: "New card on the focused list" },
  { keys: "/", does: "Focus search" },
  { keys: "?", does: "Show this sheet" },
  { keys: "Enter", does: "Open the focused card" },
  { keys: "Esc", does: "Close a card or dialog" },
  { keys: "Tab", does: "Move between everything, no mouse needed" },
];

export function ShortcutSheet({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose}>
      <dl className={styles.list}>
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.keys} className={styles.row}>
            <dt>
              <kbd className={styles.kbd}>{shortcut.keys}</kbd>
            </dt>
            <dd className={styles.does}>{shortcut.does}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}
