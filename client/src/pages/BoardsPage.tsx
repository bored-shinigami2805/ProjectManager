import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppHeader } from "../components/AppHeader";
import { Button } from "../components/Button";
import { EmptyState, StackMark } from "../components/EmptyState";
import { Field } from "../components/Field";
import { Modal } from "../components/Modal";
import { BoardGridSkeleton } from "../components/Skeleton";
import { ShortcutSheet } from "../components/ShortcutSheet";
import { useToast } from "../components/Toast";
import { api, ApiError } from "../lib/api";
import type { BoardSummary } from "../lib/types";
import styles from "./BoardsPage.module.css";

export function BoardsPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{ boards: BoardSummary[] }>("/api/boards?limit=100");
      setBoards(data.boards);
    } catch {
      toast.error("Could not load your boards.", load);
      setBoards([]);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "?" && !isTyping(event)) {
        setShortcuts(true);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  async function createBoard(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const { board } = await api<{ board: BoardSummary }>("/api/boards", {
        method: "POST",
        body: { title: title.trim() },
      });
      setCreating(false);
      setTitle("");
      navigate(`/boards/${board.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not create the board.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AppHeader onShowShortcuts={() => setShortcuts(true)} />
      <main className={styles.main}>
        <div className={styles.head}>
          <h1 className={styles.title}>Your boards</h1>
          <Button onClick={() => setCreating(true)}>New board</Button>
        </div>

        {boards === null ? (
          <BoardGridSkeleton />
        ) : boards.length === 0 ? (
          <EmptyState
            art={<StackMark />}
            line="No boards yet. A board is where a project's lists and cards live."
            action={<Button onClick={() => setCreating(true)}>Create your first board</Button>}
          />
        ) : (
          <ul className={styles.grid}>
            {boards.map((board) => (
              <li key={board.id}>
                <button
                  className={styles.card}
                  onClick={() => navigate(`/boards/${board.id}`)}
                >
                  <span className={styles.cardTitle}>{board.title}</span>
                  <span className={styles.meta}>
                    <span className={styles.role} data-role={board.role}>
                      {board.role}
                    </span>
                    <span className="tabular">
                      {board.memberCount} member{board.memberCount === 1 ? "" : "s"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>

      {creating && (
        <Modal title="New board" onClose={() => setCreating(false)}>
          <form onSubmit={createBoard} className={styles.form}>
            <Field
              label="Board title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              autoFocus
              required
            />
            <div className={styles.formActions}>
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !title.trim()}>
                Create
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {shortcuts && <ShortcutSheet onClose={() => setShortcuts(false)} />}
    </>
  );
}

function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  return (
    !!target &&
    (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
  );
}
