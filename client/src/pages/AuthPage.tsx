import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { Button } from "../components/Button";
import { Field } from "../components/Field";
import { ApiError } from "../lib/api";
import styles from "./AuthPage.module.css";

type Mode = "login" | "register";

export function AuthPage({ mode }: { mode: Mode }) {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isRegister = mode === "register";

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isRegister) {
        await register(email, name, password);
      } else {
        await login(email, password);
      }
      navigate("/boards", { replace: true });
    } catch (err) {
      // The server returns a single generic message for credential failures on
      // purpose; show exactly what it said and nothing inferred.
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.wrap}>
      <form className={styles.card} onSubmit={onSubmit} noValidate>
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true" />
          <span className={styles.wordmark}>Kanbo</span>
        </div>
        <h1 className={styles.heading}>{isRegister ? "Create your account" : "Welcome back"}</h1>

        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}

        <Field
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        {isRegister && (
          <Field
            label="Name"
            autoComplete="name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        )}
        <Field
          label="Password"
          type="password"
          autoComplete={isRegister ? "new-password" : "current-password"}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          hint={isRegister ? "At least 12 characters, and not a commonly used password." : undefined}
        />

        <Button type="submit" disabled={busy}>
          {busy ? "One moment..." : isRegister ? "Create account" : "Sign in"}
        </Button>

        <p className={styles.switch}>
          {isRegister ? "Already have an account? " : "New here? "}
          <a
            href={isRegister ? "/login" : "/register"}
            onClick={(event) => {
              event.preventDefault();
              navigate(isRegister ? "/login" : "/register");
              setError(null);
            }}
          >
            {isRegister ? "Sign in" : "Create one"}
          </a>
        </p>
      </form>
    </div>
  );
}
