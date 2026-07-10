import type { ReactNode } from "react";
import styles from "./EmptyState.module.css";

interface Props {
  /** A small drawn mark, not a stock illustration. */
  art: ReactNode;
  line: string;
  action?: ReactNode;
}

/** Empty states are drawn and offer the one action that fixes the emptiness. */
export function EmptyState({ art, line, action }: Props) {
  return (
    <div className={styles.wrap}>
      <div className={styles.art} aria-hidden="true">
        {art}
      </div>
      <p className={styles.line}>{line}</p>
      {action}
    </div>
  );
}

/** A stack of tilted cards: the mascot for "nothing here yet". */
export function StackMark() {
  return (
    <svg width="72" height="56" viewBox="0 0 72 56" fill="none" role="img">
      <rect
        x="10"
        y="14"
        width="40"
        height="30"
        rx="4"
        transform="rotate(-8 10 14)"
        fill="var(--stone-200)"
        stroke="var(--border-strong)"
      />
      <rect
        x="22"
        y="10"
        width="40"
        height="30"
        rx="4"
        transform="rotate(6 22 10)"
        fill="var(--surface-raised)"
        stroke="var(--accent)"
      />
    </svg>
  );
}
