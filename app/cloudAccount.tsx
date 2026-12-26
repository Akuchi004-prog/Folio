import React, { useState } from "react";
import {
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { cloud } from "./cloudConfig";
import type { Session } from "@supabase/supabase-js";

export type AccountInfo = { id: string; email: string };

export function CloudAccount({
  account,
  session,
  enabled,
  onEnabled,
  state,
  onSync,
  guestCount,
  onImport,
  onExit,
  busy,
  recovery = false,
  onRecovered,
}: {
  account: AccountInfo | null;
  session: Session | null;
  enabled: boolean;
  onEnabled: (b: boolean) => void;
  state: string;
  onSync: () => void;
  guestCount: number;
  onImport: () => void;
  onExit: () => void;
  busy: boolean;
  recovery?: boolean;
  onRecovered?: () => void;
}) {
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [working, setWorking] = useState(false),
    [message, setMessage] = useState(""),
    [failure, setFailure] = useState(false),
    [reauth, setReauth] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloud || working) return;
    setWorking(true);
    setMessage("");
    setFailure(false);
    try {
      if (recovery) {
        const { error } = await cloud.auth.updateUser({ password });
        if (error) throw error;
        setPassword("");
        setMessage("Password updated.");
        onRecovered?.();
        return;
      }
      if (mode === "reset") {
        const { error } = await cloud.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        });
        if (error) throw error;
        setMessage(
          "If an account exists, check your email for the password reset link.",
        );
      } else if (mode === "signup") {
        const { data, error } = await cloud.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        setMessage(
          data.session
            ? "Account ready. Opening your private library…"
            : "Check your email to confirm your account, then sign in.",
        );
      } else {
        const { error } = await cloud.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        setMessage("Opening your private library…");
      }
      setPassword("");
    } catch (err) {
      setFailure(true);
      setMessage(
        err instanceof Error
          ? err.message
          : "Unable to connect. Please try again.",
      );
    } finally {
      setWorking(false);
    }
  };
  function select(next: typeof mode) {
    setMode(next);
    setPassword("");
    setMessage("");
    setFailure(false);
  }
  return (
    <section className="cloud-account">
      <h3>
        <Cloud size={20} /> Your cloud library
      </h3>
      {!cloud ? (
        <p className="cloud-description">
          Cloud setup is not configured. Your books remain on this device.
        </p>
      ) : account && !recovery && (session || !reauth) ? (
        <>
          <p className="cloud-email">
            <ShieldCheck size={17} />
            {account.email || "Signed-in reader"}
          </p>
          <p className="cloud-description">
            {session
              ? "Your synced books, display name and profile photo are private to your account."
              : "You are working with your previously saved account library offline."}
          </p>
          <label className="cloud-toggle">
            <input
              type="checkbox"
              checked={enabled}
              disabled={busy || !session}
              onChange={(e) => onEnabled(e.target.checked)}
            />{" "}
            Sync books and profile across devices
          </label>
          <p className="cloud-sync-status" role="status">
            {enabled ? <Cloud size={16} /> : <CloudOff size={16} />}{" "}
            {enabled ? state : "Cloud sync is off"}
          </p>
          <div className="cloud-commands">
            <button
              type="button"
              className="profile-action"
              disabled={!enabled || busy || !session}
              onClick={onSync}
            >
              <RefreshCw size={16} /> Sync now
            </button>
            <button
              type="button"
              className="profile-action"
              disabled={busy}
              onClick={onExit}
            >
              <LogOut size={16} /> Sign out
            </button>
          </div>
          {guestCount > 0 && (
            <div className="guest-import">
              <p>
                {guestCount} personal {guestCount === 1 ? "book" : "books"} in
                your device-only library. Copy them into this account? Your
                original books remain on this device.
                {enabled ? " The copies will be synced to your account." : ""}
              </p>
              <button
                type="button"
                disabled={busy}
                className="profile-action"
                onClick={onImport}
              >
                Copy device-only books
              </button>
            </div>
          )}
        </>
      ) : (
        <form className="cloud-auth-form" onSubmit={submit}>
          <p className="cloud-description">
            {recovery
              ? "Choose a new account password."
              : "Sign in to sync your private account library across devices. You can turn sync off anytime; Folio also works without an account."}
          </p>
          {!recovery && (
            <div className="cloud-auth-switch">
              <button
                type="button"
                aria-pressed={mode === "signin"}
                onClick={() => select("signin")}
              >
                Sign in
              </button>
              <button
                type="button"
                aria-pressed={mode === "signup"}
                onClick={() => select("signup")}
              >
                Create account
              </button>
            </div>
          )}
          {!recovery && (
            <label>
              Email address
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>
          )}
          {(mode !== "reset" || recovery) && (
            <label>
              {recovery ? "New password" : "Password"}
              <input
                type="password"
                required
                minLength={mode === "signin" && !recovery ? undefined : 8}
                autoComplete={
                  mode === "signin" && !recovery
                    ? "current-password"
                    : "new-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          )}
          <button className="primary w-full" disabled={working} type="submit">
            <LogIn size={17} />
            {working
              ? "Connecting…"
              : recovery
                ? "Save new password"
                : mode === "signup"
                  ? "Create account"
                  : mode === "reset"
                    ? "Send reset email"
                    : "Sign in"}
          </button>
          {!recovery && (
            <button
              type="button"
              className="cloud-small"
              onClick={() => select(mode === "reset" ? "signin" : "reset")}
            >
              {mode === "reset" ? "Back to sign in" : "Forgot your password?"}
            </button>
          )}
          {account && reauth && !recovery && (
            <button
              type="button"
              className="cloud-small"
              onClick={() => setReauth(false)}
            >
              Keep writing offline
            </button>
          )}
          {message && (
            <p
              role={failure ? "alert" : "status"}
              className={failure ? "cover-error" : "cloud-description"}
            >
              {message}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
