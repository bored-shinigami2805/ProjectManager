import styles from "./Skeleton.module.css";

/** Board-grid skeletons. Deliberately shaped like the cards they replace, so
 * the layout does not jump when real data arrives. Not a spinner. */
export function BoardGridSkeleton() {
  return (
    <div className={styles.grid} aria-hidden="true">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className={styles.card}>
          <div className={styles.line} style={{ width: "70%" }} />
          <div className={styles.line} style={{ width: "40%" }} />
        </div>
      ))}
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <div className={styles.boardRow} aria-hidden="true">
      {Array.from({ length: 3 }).map((_, index) => (
        <div key={index} className={styles.column}>
          <div className={styles.line} style={{ width: "50%" }} />
          <div className={styles.tile} />
          <div className={styles.tile} />
        </div>
      ))}
    </div>
  );
}
