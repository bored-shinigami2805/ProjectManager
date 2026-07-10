import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import type { ReactNode } from "react";
import styles from "./AppHeader.module.css";

interface Props {
  /** Optional middle slot, e.g. a board title and search box. */
  center?: ReactNode;
  onShowShortcuts: () => void;
}

export function AppHeader({ center, onShowShortcuts }: Props) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <header className={styles.header}>
      <button className={styles.brand} onClick={() => navigate("/boards")}>
        <span className={styles.mark} aria-hidden="true" />
        <span className={styles.wordmark}>Kanbo</span>
      </button>

      <div className={styles.center}>{center}</div>

      <nav className={styles.nav}>
        <button
          className={styles.iconButton}
          onClick={onShowShortcuts}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
        >
          ?
        </button>
        <button className={styles.link} onClick={() => navigate("/settings")}>
          {user?.name ?? "Account"}
        </button>
        <button
          className={styles.link}
          onClick={async () => {
            await logout();
            navigate("/login", { replace: true });
          }}
        >
          Sign out
        </button>
      </nav>
    </header>
  );
}
