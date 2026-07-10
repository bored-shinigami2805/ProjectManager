import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { AppHeader } from "../components/AppHeader";
import { Button } from "../components/Button";
import { Field } from "../components/Field";
import { Modal } from "../components/Modal";
import { ShortcutSheet } from "../components/ShortcutSheet";
import { useToast } from "../components/Toast";
import { api, ApiError } from "../lib/api";
import styles from "./SettingsPage.module.css";

export function SettingsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [shortcuts, setShortcuts] = useState(false);

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api("/api/users/me/password", {
        method: "PATCH",
        body: { currentPassword, newPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      toast.info("Password changed. Other sessions were signed out.");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not change your password.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await api("/api/users/me", { method: "DELETE", body: { password: deletePassword } });
      await logout();
      navigate("/register", { replace: true });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete your account.");
      setBusy(false);
    }
  }

  return (
    <>
      <AppHeader onShowShortcuts={() => setShortcuts(true)} />
      <main className={styles.main}>
        <h1 className={styles.title}>Account settings</h1>
        <p className={styles.subtitle}>
          Signed in as <strong>{user?.email}</strong>.
        </p>

        <section className={styles.card}>
          <h2 className={styles.sectionTitle}>Change password</h2>
          <form className={styles.form} onSubmit={changePassword}>
            <Field
              label="Current password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
            <Field
              label="New password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              hint="At least 12 characters, and not a commonly used password."
              required
            />
            <div className={styles.actions}>
              <Button type="submit" disabled={busy || !currentPassword || !newPassword}>
                Update password
              </Button>
            </div>
          </form>
        </section>

        <section className={`${styles.card} ${styles.danger}`}>
          <h2 className={styles.sectionTitle}>Delete account</h2>
          <p className={styles.dangerCopy}>
            This permanently deletes your account and every board you own, including their lists and
            cards. Boards you were only a member of are not affected.
          </p>
          <div className={styles.actions}>
            <Button variant="danger" onClick={() => setConfirmingDelete(true)}>
              Delete my account
            </Button>
          </div>
        </section>
      </main>

      {confirmingDelete && (
        <Modal title="Delete account" onClose={() => setConfirmingDelete(false)}>
          <form className={styles.form} onSubmit={deleteAccount}>
            <p className={styles.dangerCopy}>
              Enter your password to confirm. This cannot be undone.
            </p>
            <Field
              label="Password"
              type="password"
              autoComplete="current-password"
              value={deletePassword}
              onChange={(event) => setDeletePassword(event.target.value)}
              required
              autoFocus
            />
            <div className={styles.actions}>
              <Button type="button" variant="ghost" onClick={() => setConfirmingDelete(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" disabled={busy || !deletePassword}>
                Permanently delete
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {shortcuts && <ShortcutSheet onClose={() => setShortcuts(false)} />}
    </>
  );
}
