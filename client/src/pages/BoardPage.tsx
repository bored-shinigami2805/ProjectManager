import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { AppHeader } from "../components/AppHeader";
import { Button } from "../components/Button";
import { EmptyState, StackMark } from "../components/EmptyState";
import { BoardSkeleton } from "../components/Skeleton";
import { ShortcutSheet } from "../components/ShortcutSheet";
import { useToast } from "../components/Toast";
import { ListColumn } from "../board/ListColumn";
import { CardTile } from "../board/CardTile";
import { CardModal } from "../board/CardModal";
import { MembersModal } from "../board/MembersModal";
import { ActivityPanel } from "../board/ActivityPanel";
import { api, ApiError } from "../lib/api";
import { canEdit, type BoardDetail, type BoardMember, type Card, type List } from "../lib/types";
import styles from "./BoardPage.module.css";

type CardMap = Record<string, Card[]>;

const byPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

export function BoardPage() {
  const { boardId = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [board, setBoard] = useState<BoardDetail | null>(null);
  const [lists, setLists] = useState<List[]>([]);
  const [cards, setCards] = useState<CardMap>({});
  const [notFound, setNotFound] = useState(false);

  const [openCard, setOpenCard] = useState<Card | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [search, setSearch] = useState("");
  const [addingList, setAddingList] = useState(false);
  const [listDraft, setListDraft] = useState("");

  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const [activeList, setActiveList] = useState<List | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const addCardTriggers = useRef(new Map<string, () => void>());
  // Snapshot taken when a drag starts, restored if the server rejects the move.
  const snapshot = useRef<{ lists: List[]; cards: CardMap } | null>(null);

  const editable = board ? canEdit(board.role) : false;

  const sensors = useSensors(
    // A small activation distance so a click still opens a card.
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const load = useCallback(async () => {
    setNotFound(false);
    try {
      const [{ board }, { lists }, { cards }] = await Promise.all([
        api<{ board: BoardDetail }>(`/api/boards/${boardId}`),
        api<{ lists: List[] }>(`/api/boards/${boardId}/lists?limit=100`),
        api<{ cards: Card[] }>(`/api/boards/${boardId}/cards?limit=100`),
      ]);
      setBoard(board);
      setLists([...lists].sort(byPosition));
      const map: CardMap = {};
      for (const list of lists) map[list.id] = [];
      for (const card of cards) (map[card.listId] ??= []).push(card);
      for (const id of Object.keys(map)) map[id]!.sort(byPosition);
      setCards(map);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 401)) {
        setNotFound(true);
      } else {
        toast.error("Could not load this board.", load);
      }
    }
  }, [boardId, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const findList = useCallback(
    (cardId: string): string | undefined =>
      Object.keys(cards).find((listId) => cards[listId]!.some((card) => card.id === cardId)),
    [cards],
  );

  // ----- keyboard shortcuts: n (new card), / (search), ? (sheet) -----
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (isTyping(event)) return;
      if (event.key === "/") {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "?") {
        setShowShortcuts(true);
      } else if (event.key === "n" && editable) {
        // Open the add-card form on the first list, or the hovered one.
        const first = lists[0];
        if (first) {
          event.preventDefault();
          addCardTriggers.current.get(first.id)?.();
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [editable, lists]);

  // ----- optimistic mutations -----
  async function addCard(listId: string, title: string) {
    const tempId = `temp-${Date.now()}`;
    const optimistic: Card = {
      id: tempId,
      listId,
      title,
      description: "",
      dueDate: null,
      labels: [],
      checklist: [],
      position: Number.MAX_SAFE_INTEGER,
    };
    setCards((prev) => ({ ...prev, [listId]: [...(prev[listId] ?? []), optimistic] }));
    try {
      const { card } = await api<{ card: Card }>(`/api/boards/${boardId}/cards`, {
        method: "POST",
        body: { listId, title },
      });
      setCards((prev) => ({
        ...prev,
        [listId]: (prev[listId] ?? []).map((c) => (c.id === tempId ? card : c)),
      }));
    } catch {
      setCards((prev) => ({
        ...prev,
        [listId]: (prev[listId] ?? []).filter((c) => c.id !== tempId),
      }));
      toast.error("Could not add that card.", () => addCard(listId, title));
    }
  }

  async function saveCard(card: Card, patch: Partial<Card>) {
    const listId = card.listId;
    const previous = cards[listId] ?? [];
    setCards((prev) => ({
      ...prev,
      [listId]: (prev[listId] ?? []).map((c) => (c.id === card.id ? { ...c, ...patch } : c)),
    }));
    try {
      const { card: saved } = await api<{ card: Card }>(
        `/api/boards/${boardId}/cards/${card.id}`,
        { method: "PATCH", body: patch },
      );
      setCards((prev) => ({
        ...prev,
        [listId]: (prev[listId] ?? []).map((c) => (c.id === card.id ? saved : c)),
      }));
    } catch {
      setCards((prev) => ({ ...prev, [listId]: previous }));
      toast.error("Could not save the card.");
    }
  }

  async function deleteCard(card: Card) {
    const listId = card.listId;
    const previous = cards[listId] ?? [];
    setCards((prev) => ({
      ...prev,
      [listId]: (prev[listId] ?? []).filter((c) => c.id !== card.id),
    }));
    setOpenCard(null);
    try {
      await api(`/api/boards/${boardId}/cards/${card.id}`, { method: "DELETE" });
    } catch {
      setCards((prev) => ({ ...prev, [listId]: previous }));
      toast.error("Could not delete the card.");
    }
  }

  async function addList(event: React.FormEvent) {
    event.preventDefault();
    const title = listDraft.trim();
    if (!title) return;
    setListDraft("");
    setAddingList(false);
    try {
      const { list } = await api<{ list: List }>(`/api/boards/${boardId}/lists`, {
        method: "POST",
        body: { title },
      });
      setLists((prev) => [...prev, list]);
      setCards((prev) => ({ ...prev, [list.id]: [] }));
    } catch {
      toast.error("Could not add that list.");
    }
  }

  async function renameList(list: List, title: string) {
    const previous = lists;
    setLists((prev) => prev.map((l) => (l.id === list.id ? { ...l, title } : l)));
    try {
      await api(`/api/boards/${boardId}/lists/${list.id}`, { method: "PATCH", body: { title } });
    } catch {
      setLists(previous);
      toast.error("Could not rename that list.");
    }
  }

  async function deleteList(list: List) {
    const previousLists = lists;
    const previousCards = cards;
    setLists((prev) => prev.filter((l) => l.id !== list.id));
    setCards((prev) => {
      const next = { ...prev };
      delete next[list.id];
      return next;
    });
    try {
      await api(`/api/boards/${boardId}/lists/${list.id}`, { method: "DELETE" });
    } catch {
      setLists(previousLists);
      setCards(previousCards);
      toast.error("Could not delete that list.");
    }
  }

  // ----- drag and drop -----
  function onDragStart(event: DragStartEvent) {
    snapshot.current = { lists, cards };
    const type = event.active.data.current?.type;
    if (type === "list") {
      setActiveList(lists.find((l) => l.id === event.active.id) ?? null);
    } else if (type === "card") {
      const listId = findList(String(event.active.id));
      const card = listId ? cards[listId]?.find((c) => c.id === event.active.id) : null;
      setActiveCard(card ?? null);
    }
  }

  function onDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over || active.data.current?.type !== "card") return;

    const fromList = findList(String(active.id));
    const overType = over.data.current?.type;
    const toList =
      overType === "card"
        ? findList(String(over.id))
        : (over.data.current?.listId as string | undefined);

    if (!fromList || !toList || fromList === toList) return;

    setCards((prev) => {
      const fromCards = prev[fromList] ?? [];
      const toCards = prev[toList] ?? [];
      const moving = fromCards.find((c) => c.id === active.id);
      if (!moving) return prev;

      const overIndex =
        overType === "card" ? toCards.findIndex((c) => c.id === over.id) : toCards.length;
      const insertAt = overIndex >= 0 ? overIndex : toCards.length;

      return {
        ...prev,
        [fromList]: fromCards.filter((c) => c.id !== active.id),
        [toList]: [
          ...toCards.slice(0, insertAt),
          { ...moving, listId: toList },
          ...toCards.slice(insertAt),
        ],
      };
    });
  }

  async function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    const type = active.data.current?.type;
    setActiveCard(null);
    setActiveList(null);
    if (!over) return restore();

    if (type === "list") {
      const oldIndex = lists.findIndex((l) => l.id === active.id);
      const newIndex = lists.findIndex((l) => l.id === over.id);
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex) return;
      const reordered = arrayMove(lists, oldIndex, newIndex);
      setLists(reordered);
      try {
        await api(`/api/boards/${boardId}/lists/${active.id}/move`, {
          method: "PATCH",
          body: { index: newIndex },
        });
      } catch {
        restore();
        toast.error("Could not move that list.");
      }
      return;
    }

    if (type === "card") {
      const listId = findList(String(active.id));
      if (!listId) return restore();
      let items = cards[listId] ?? [];
      const currentIndex = items.findIndex((c) => c.id === active.id);

      // Same-list reorder that never crossed a container.
      if (over.data.current?.type === "card") {
        const overListId = findList(String(over.id));
        if (overListId === listId) {
          const overIndex = items.findIndex((c) => c.id === over.id);
          if (currentIndex !== overIndex && overIndex !== -1) {
            items = arrayMove(items, currentIndex, overIndex);
            setCards((prev) => ({ ...prev, [listId]: items }));
          }
        }
      }

      const finalIndex = items.findIndex((c) => c.id === active.id);
      try {
        await api(`/api/boards/${boardId}/cards/${active.id}/move`, {
          method: "PATCH",
          body: { listId, index: finalIndex },
        });
      } catch {
        restore();
        toast.error("Could not move that card.");
      }
    }
  }

  function restore() {
    if (snapshot.current) {
      setLists(snapshot.current.lists);
      setCards(snapshot.current.cards);
    }
  }

  const filteredCards = useMemo(() => {
    if (!search.trim()) return cards;
    const needle = search.trim().toLowerCase();
    const next: CardMap = {};
    for (const listId of Object.keys(cards)) {
      next[listId] = cards[listId]!.filter((card) =>
        card.title.toLowerCase().includes(needle),
      );
    }
    return next;
  }, [cards, search]);

  if (notFound) {
    return (
      <>
        <AppHeader onShowShortcuts={() => setShowShortcuts(true)} />
        <main className={styles.centered}>
          <EmptyState
            art={<StackMark />}
            line="This board does not exist, or you do not have access to it."
            action={<Button onClick={() => navigate("/boards")}>Back to your boards</Button>}
          />
        </main>
      </>
    );
  }

  const center = board ? (
    <>
      <h1 className={styles.boardTitle}>{board.title}</h1>
      <input
        ref={searchRef}
        className={styles.search}
        type="search"
        placeholder="Search cards  (press /)"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        aria-label="Search cards"
      />
    </>
  ) : null;

  return (
    <>
      <AppHeader center={center} onShowShortcuts={() => setShowShortcuts(true)} />

      {board && (
        <div className={styles.toolbar}>
          <span className={styles.role} data-role={board.role}>
            {board.role}
          </span>
          <div className={styles.toolbarActions}>
            <Button size="sm" variant="ghost" onClick={() => setShowMembers(true)}>
              Members ({board.members.length})
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setShowActivity((value) => !value)}>
              Activity
            </Button>
          </div>
        </div>
      )}

      <div className={styles.layout}>
        {!board ? (
          <BoardSkeleton />
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={onDragStart}
            onDragOver={onDragOver}
            onDragEnd={onDragEnd}
          >
            <div className={styles.scroller}>
              <SortableContext
                items={lists.map((l) => l.id)}
                strategy={horizontalListSortingStrategy}
              >
                {lists.map((list) => (
                  <ListColumn
                    key={list.id}
                    list={list}
                    cards={filteredCards[list.id] ?? []}
                    editable={editable}
                    registerAddCard={(id, fn) => addCardTriggers.current.set(id, fn)}
                    onOpenCard={setOpenCard}
                    onAddCard={addCard}
                    onRenameList={renameList}
                    onDeleteList={deleteList}
                  />
                ))}
              </SortableContext>

              {editable &&
                (addingList ? (
                  <form className={styles.addList} onSubmit={addList}>
                    <input
                      className={styles.addListInput}
                      value={listDraft}
                      autoFocus
                      placeholder="List title"
                      onChange={(event) => setListDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          setAddingList(false);
                          setListDraft("");
                        }
                      }}
                      maxLength={120}
                    />
                    <div className={styles.addListActions}>
                      <Button type="submit" size="sm" disabled={!listDraft.trim()}>
                        Add list
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="subtle"
                        onClick={() => {
                          setAddingList(false);
                          setListDraft("");
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : lists.length === 0 ? (
                  <EmptyState
                    art={<StackMark />}
                    line="No lists yet. Lists are the columns a card moves through."
                    action={<Button onClick={() => setAddingList(true)}>Add the first list</Button>}
                  />
                ) : (
                  <button className={styles.addListTrigger} onClick={() => setAddingList(true)}>
                    + Add a list
                  </button>
                ))}
            </div>

            <DragOverlay>
              {activeCard ? (
                <ul className={styles.overlay}>
                  <CardTile card={activeCard} editable={false} onOpen={() => {}} />
                </ul>
              ) : activeList ? (
                <div className={styles.overlayList}>{activeList.title}</div>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}

        {showActivity && board && (
          <ActivityPanel boardId={board.id} onClose={() => setShowActivity(false)} />
        )}
      </div>

      {openCard && (
        <CardModal
          card={openCard}
          editable={editable}
          onClose={() => setOpenCard(null)}
          onSave={(patch) => saveCard(openCard, patch)}
          onDelete={() => deleteCard(openCard)}
        />
      )}

      {showMembers && board && (
        <MembersModal
          board={board}
          onClose={() => setShowMembers(false)}
          onChanged={(members: BoardMember[]) =>
            setBoard((prev) => (prev ? { ...prev, members } : prev))
          }
        />
      )}

      {showShortcuts && <ShortcutSheet onClose={() => setShowShortcuts(false)} />}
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
