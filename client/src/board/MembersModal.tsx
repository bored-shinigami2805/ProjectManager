import { useState } from "react";
import { Modal } from "../components/Modal";
import { Button } from "../components/Button";
import { Field } from "../components/Field";
import { useToast } from "../components/Toast";
import { api, ApiError } from "../lib/api";
import type { BoardDetail, BoardMember, Role } from "../lib/types";
import styles from "./MembersModal.module.css";

interface Props {
  board: BoardDetail;
  onClose: () => void;
  onChanged: (members: BoardMember[]) => void;
}

export function MembersModal({ board, onClose, onChanged }: Props) {
  const toast = useToast();
  const [members, setMembers] = useState<BoardMember[]>(board.members);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Exclude<Role, "owner">>("editor");
  const [busy, setBusy] = useState(false);

  const isOwner = board.role === "owner";

  function commit(next: BoardMember[]) {
    setMembers(next);
    onChanged(next);
  }

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const { member } = await api<{ member: { userId: string; role: Role; name: string } }>(
        `/api/boards/${board.id}/members`,
        { method: "POST", body: { email: email.trim(), role } },
      );
      commit([...members, { ...member, email: email.trim() }]);
      setEmail("");
      toast.info(`${member.name} was added.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not add that member.");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(userId: string, nextRole: Exclude<Role, "owner">) {
    const previous = members;
    commit(members.map((m) => (m.userId === userId ? { ...m, role: nextRole } : m)));
    try {
      await api(`/api/boards/${board.id}/members/${userId}`, {
        method: "PATCH",
        body: { role: nextRole },
      });
    } catch {
      commit(previous);
      toast.error("Could not change that role.");
    }
  }

  async function remove(userId: string) {
    const previous = members;
    commit(members.filter((m) => m.userId !== userId));
    try {
      await api(`/api/boards/${board.id}/members/${userId}`, { method: "DELETE" });
    } catch {
      commit(previous);
      toast.error("Could not remove that member.");
    }
  }

  return (
    <Modal title="Board members" onClose={onClose}>
      <ul className={styles.list}>
        {members.map((member) => {
          const owner = member.userId === board.ownerId;
          return (
            <li key={member.userId} className={styles.row}>
              <div className={styles.who}>
                <span className={styles.name}>{member.name}</span>
                <span className={styles.email}>{member.email}</span>
              </div>
              {owner ? (
                <span className={styles.ownerTag}>owner</span>
              ) : isOwner ? (
                <div className={styles.controls}>
                  <select
                    className={styles.select}
                    value={member.role}
                    onChange={(event) =>
                      changeRole(member.userId, event.target.value as Exclude<Role, "owner">)
                    }
                  >
                    <option value="editor">editor</option>
                    <option value="viewer">viewer</option>
                  </select>
                  <button
                    className={styles.remove}
                    aria-label={`Remove ${member.name}`}
                    onClick={() => remove(member.userId)}
                  >
                    &times;
                  </button>
                </div>
              ) : (
                <span className={styles.roleTag}>{member.role}</span>
              )}
            </li>
          );
        })}
      </ul>

      {isOwner && (
        <form className={styles.add} onSubmit={add}>
          <Field
            label="Invite by email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="teammate@example.com"
            required
          />
          <div className={styles.addRow}>
            <select
              className={styles.select}
              value={role}
              onChange={(event) => setRole(event.target.value as Exclude<Role, "owner">)}
              aria-label="Role"
            >
              <option value="editor">editor</option>
              <option value="viewer">viewer</option>
            </select>
            <Button type="submit" disabled={busy || !email.trim()}>
              Add member
            </Button>
          </div>
          <p className={styles.note}>
            They must already have a Kanbo account. We do not reveal whether an email is registered.
          </p>
        </form>
      )}
    </Modal>
  );
}
