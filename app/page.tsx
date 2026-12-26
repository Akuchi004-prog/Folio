"use client";
import { useEffect, useState, useRef } from "react";
import type { Session } from "@supabase/supabase-js";
import { cloud } from "./cloudConfig";
import { CloudAccount, type AccountInfo } from "./cloudAccount";
import { LibrarySync } from "./cloudSync";
import { ShareBook, SharedReader } from "./shareUI";
import { profileEdit, syncProfile } from "./profileSync";
import {
  Library,
  Link2,
  Compass,
  Archive,
  Settings,
  Cloud,
  CloudOff,
  Plus,
  BookOpen,
  Search,
  UserRound,
  X,
  Check,
  Trash2,
  Pencil,
  History,
  ArchiveRestore,
  HardDrive,
  BookOpenCheck,
  Download,
  Upload,
} from "lucide-react";
import DOMPurify from "dompurify";
import { normalizeRestoredTasks } from "./structured";
import { ReaderAvatar, ReaderProfile, type ReadingView } from "./profile";
import { prepareRestore } from "./recovery";
import {
  backup,
  storeRestoredLibrary,
  books,
  book,
  commit,
  date,
  history,
  id,
  init,
  selectLibrary,
  libraryScope,
  preference,
  guestImportAvailable,
  copyGuestBooks,
  visiblePapers,
  paperChoices,
  paperLabel,
  type Book,
} from "./model";
import { Explore, Customize, Shelf } from "./shelf";
import { Modal, Writer } from "./writer";
import { upgradeMediaLayout } from "./flow";
const sanitizeWriting = (html: string) =>
  normalizeRestoredTasks(
    DOMPurify.sanitize(html, {
      ALLOWED_TAGS: [
        "br",
        "b",
        "i",
        "u",
        "strong",
        "em",
        "font",
        "div",
        "p",
        "span",
        "ul",
        "ol",
        "li",
        "h2",
        "h3",
        "blockquote",
        "hr",
        "input",
      ],
      ALLOWED_ATTR: [
        "size",
        "style",
        "type",
        "class",
        "checked",
        "contenteditable",
        "aria-label",
        "data-checklist",
        "data-checked",
        "data-checklist-id",
      ],
      ALLOW_DATA_ATTR: false,
    }),
  );
const activeAccountKey = "folio-cloud-active-account";
function readLastAccount(): AccountInfo | null {
  try {
    const x = JSON.parse(localStorage.getItem(activeAccountKey) || "null");
    return x &&
      typeof x.id === "string" &&
      /^[a-f0-9-]{36}$/i.test(x.id) &&
      typeof x.email === "string"
      ? x
      : null;
  } catch {
    return null;
  }
}
const accountInfo = (session: Session): AccountInfo => ({
  id: session.user.id,
  email: session.user.email || "",
});
export default function App() {
  const [route,setRoute]=useState<{token:string|null}|null>(null);
  useEffect(()=>{
    const read=()=>{const hash=window.location.hash;setRoute({token:hash.startsWith("#share=")?hash.slice(7):null})};
    read();window.addEventListener("hashchange",read);
    return()=>window.removeEventListener("hashchange",read);
  },[]);
  if(!route)return <p className="empty">Opening Folio…</p>;
  if(route.token!==null)return <SharedReader key={route.token} token={route.token}/>;
  return <Home/>;
}
function Home() {
  const [data, set] = useState<Book[]>([]),
    [view, nav] = useState("Library"),
    [modal, show] = useState(""),
    [current, pick] = useState(""),
    [draft, edit] = useState<Book>(),
    [state, status] = useState("Loading…"),
    [error, fail] = useState(""),
    [ready, cache] = useState(false),
    [paper, style] = useState("Ruled"),
    [monthly, auto] = useState(false),
    [usage, count] = useState(0),
    [name, rename] = useState("Reader"),
    [profilePhoto, setProfilePhoto] = useState(""),
    [readingView, setReadingView] = useState<ReadingView>("spread"),
    [backupBusy, setBackupBusy] = useState<"" | "export" | "restore">(""),
    [backupMessage, setBackupMessage] = useState(""),
    [backupError, setBackupError] = useState(""),
    [recoveryNotice, setRecoveryNotice] = useState(""),
    [warm, tone] = useState(false),
    [versions, list] = useState<{ time: number; data: Book }[]>([]),
    [account, setAccount] = useState<AccountInfo | null>(null),
    [session, setSession] = useState<Session | null>(null),
    [syncEnabled, setSyncEnabled] = useState(false),
    [cloudState, setCloudState] = useState("Waiting for sync"),
    [syncBusy, setSyncBusy] = useState(false),
    [guestCount, setGuestCount] = useState(0),
    [passwordRecovery, setPasswordRecovery] = useState(false);
  const scopeReady = useRef(false),
    syncRunning = useRef(false),
    recoveryMode = useRef(false);
  const viewRef = useRef(view),
    modalRef = useRef(modal),
    backupRef = useRef(backupBusy),
    syncEnabledRef = useRef(syncEnabled);
  viewRef.current = view;
  modalRef.current = modal;
  backupRef.current = backupBusy;
  syncEnabledRef.current = syncEnabled;
  const restoreFile = useRef<HTMLInputElement>(null);
  const pending = useRef(0),
    last = useRef<Record<string, number>>({}),
    started = useRef(false);
  const b = data.find((x) => x.id === current);
  function save(item: Book, checkpoint = false) {
    // Pointer events may fire several times before React renders the latest version.
    // Only chain updates from this editor, never from a different tab's snapshot.
    const base = item.version ? item.revision : undefined;
    item.version++;
    item.revision = id();
    const next = { ...item };
    if (
      checkpoint ||
      (item.sample && item.pages.some((p) => p.edited > item.opened))
    )
      next.sample = false;
    set((all) => [next, ...all.filter((x) => x.id !== item.id)]);
    status("Saving…");
    pending.current++;
    const now = Date.now(),
      snap =
        checkpoint ||
        !last.current[next.id] ||
        now - last.current[next.id] > 60000;
    if (snap) last.current[next.id] = now;
    commit(structuredClone(next), snap, base)
      .then(() => {
        if (syncEnabledRef.current) setCloudState("Waiting for sync");
      })
      .catch((e) => fail("Save failed. " + e.message))
      .finally(() => {
        if (!--pending.current) status("Saved locally");
      });
  }
  function month(all: Book[]) {
    const title = new Date().toLocaleDateString("en-GB", {
      month: "long",
      year: "numeric",
    });
    if (!all.some((b) => b.kind === "Monthly" && b.title === title))
      save({
        ...book(
          title,
          6,
          paperChoices.includes(localStorage.getItem(preference("paper")))
            ? localStorage.getItem(preference("paper"))
            : "Ruled",
        ),
        kind: "Monthly",
      });
  }
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if ("serviceWorker" in navigator)
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then(() => cache(true))
        .catch(() => cache(false));
    let deferredAuth: Session | null | undefined;
    const authListener = cloud?.auth.onAuthStateChange((event, next) => {
      if (event === "PASSWORD_RECOVERY") {
        recoveryMode.current = true;
        sessionStorage.setItem("folio-password-recovery", "yes");
        setPasswordRecovery(true);
        show("profile");
      }
      if (!scopeReady.current) {
        if (event !== "INITIAL_SESSION") deferredAuth = next;
        return;
      }
      if (next) {
        const info = accountInfo(next);
        localStorage.setItem(activeAccountKey, JSON.stringify(info));
        if (libraryScope() !== info.id) {
          scopeReady.current = false;
          set([]);
          nav("Library");
          status("Loading…");
          window.location.reload();
          return;
        }
        setSession(next);
        setAccount(info);
      } else if (event === "SIGNED_OUT") {
        localStorage.removeItem(activeAccountKey);
        if (libraryScope()) {
          scopeReady.current = false;
          set([]);
          nav("Library");
          status("Loading…");
          window.location.reload();
        } else setSession(null);
      }
    });
    async function bootstrap() {
      let authenticated: Session | null = null;
      let authUnavailable = !navigator.onLine;
      if (cloud) {
        try {
          const result = await cloud.auth.getSession();
          authenticated = result.data.session;
          if (
            result.error &&
            (result.error.name === "AuthRetryableFetchError" ||
              !navigator.onLine)
          )
            authUnavailable = true;
        } catch {
          authUnavailable = true;
        }
      }
      if (deferredAuth !== undefined) {
        authenticated = deferredAuth;
        // An explicit sign-out must never reopen the old account's cache.
        if (!authenticated) {
          authUnavailable = false;
          localStorage.removeItem(activeAccountKey);
        }
      }
      const info = authenticated
        ? accountInfo(authenticated)
        : cloud && authUnavailable
          ? readLastAccount()
          : null;
      if (authenticated && info)
        localStorage.setItem(activeAccountKey, JSON.stringify(info));
      selectLibrary(info?.id);
      setAccount(info);
      setSession(authenticated);
      if (
        authenticated &&
        sessionStorage.getItem("folio-password-recovery") === "yes"
      ) {
        recoveryMode.current = true;
        setPasswordRecovery(true);
        show("profile");
      }
      // Signing into the account makes its library sync by default on every
      // device. Preserve an explicit opt-out set on that device.
      const enabled = !!info && localStorage.getItem(preference("cloud-sync")) !== "no";
      syncEnabledRef.current = enabled;
      setSyncEnabled(enabled);
      scopeReady.current = true;
      const defaultPaper = paperChoices.includes(
        localStorage.getItem(preference("paper")),
      )
        ? localStorage.getItem(preference("paper"))
        : "Ruled";
      style(defaultPaper);
      localStorage.setItem(preference("paper"), defaultPaper);
      auto(localStorage.getItem(preference("month")) === "yes");
      rename(localStorage.getItem(preference("reader")) || "Reader");
      const picture =
        localStorage.getItem(preference("folio-profile-photo")) || "";
      if (/^data:image\/(webp|png|jpeg);base64,/.test(picture))
        setProfilePhoto(picture);
      setReadingView(
        localStorage.getItem(preference("folio-reading-view")) === "single"
          ? "single"
          : "spread",
      );
      tone(localStorage.getItem(preference("warm")) === "yes");
      try {
        const all = await init();
        if (!scopeReady.current || libraryScope() !== (info?.id || null)) return;
        set(all);
        status("Saved locally");
        if (localStorage.getItem(preference("month")) === "yes") month(all);
        if (info) setGuestCount(await guestImportAvailable());
      } catch {
        fail("Local storage unavailable. Enable IndexedDB and reload.");
      }
    }
    void bootstrap();
    return () => authListener?.data.subscription.unsubscribe();
  }, []);
  async function runSync(manual = false) {
    if (
      !cloud ||
      !account ||
      !session ||
      !syncEnabledRef.current ||
      syncRunning.current ||
      pending.current ||
      backupRef.current
    )
      return;
    if (!navigator.onLine) {
      setCloudState("Offline • changes saved on device");
      return;
    }
    if (modalRef.current && modalRef.current !== "profile" && !manual) return;
    syncRunning.current = true;
    setSyncBusy(true);
    setCloudState("Syncing…");
    try {
      const syncer = new LibrarySync(cloud, account.id, sanitizeWriting);
      // Pull only when the writer is closed; a live editing session is never replaced by a remote version.
      const mayPull = () =>
        viewRef.current !== "Writing" &&
        !pending.current &&
        !backupRef.current &&
        (!modalRef.current || modalRef.current === "profile");
      const result = await syncer.run(mayPull);
      if (result.pulled && mayPull()) {
        const latest = await books.toArray();
        if (mayPull()) set(latest);
      }
      if (result.conflicts)
        setRecoveryNotice(
          result.conflicts +
            " conflicting " +
            (result.conflicts === 1 ? "edit was" : "edits were") +
            " kept as separate books on your shelf.",
        );
      // Profile data is independent of book records; keep both in sync.
      try {
        const owner = account.id;
        const profile = await syncProfile(cloud, owner, localStorage,
          (key) => "folio-account-" + owner + ":" + key,
          () => scopeReady.current && libraryScope() === owner && syncEnabledRef.current);
        if (scopeReady.current && libraryScope() === owner) {
          rename(profile.name);
          setProfilePhoto(profile.photo);
        }
      } catch (e) {
        const message = typeof e === "object" && e && "message" in e ? String(e.message) : "Could not sync profile";
        setCloudState("Profile sync paused • " + message + "; books saved safely.");
        return;
      }
      setCloudState(
        result.pending
          ? "Sync pending • close the book to finish"
          : "Synced · " +
              new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              }),
      );
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message
          : typeof e === "object" && e && "message" in e
            ? String(e.message)
            : "Unable to contact cloud";
      setCloudState("Sync paused • " + message + "; local writing is safe.");
    } finally {
      syncRunning.current = false;
      setSyncBusy(false);
    }
  }
  useEffect(() => {
    if (!account || !session || !syncEnabled || state === "Loading…") return;
    const timer = window.setTimeout(() => void runSync(), 1800);
    return () => window.clearTimeout(timer);
  }, [account?.id, session?.user.id, syncEnabled, data, view, modal, state, name, profilePhoto]);
  useEffect(() => {
    if (!account || !session || !syncEnabled) return;
    const tick = () => void runSync();
    const offline = () => setCloudState("Offline • changes saved on device");
    window.addEventListener("online", tick);
    window.addEventListener("focus", tick);
    window.addEventListener("offline", offline);
    const interval = window.setInterval(tick, 35000);
    return () => {
      window.removeEventListener("online", tick);
      window.removeEventListener("focus", tick);
      window.removeEventListener("offline", offline);
      window.clearInterval(interval);
    };
  }, [account?.id, session?.user.id, syncEnabled]);
  useEffect(() => {
    if (!cloud || !account || session) return;
    const reconnect = async () => {
      try {
        const { data } = await cloud.auth.getSession();
        if (data.session?.user.id === account.id) setSession(data.session);
        else setCloudState("Sign in again to resume cloud sync.");
      } catch {
        setCloudState("Offline • changes saved on device");
      }
    };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [account?.id, session]);
  function enableCloud(value: boolean) {
    localStorage.setItem(preference("cloud-sync"), value ? "yes" : "no");
    syncEnabledRef.current = value;
    setSyncEnabled(value);
    setCloudState(value ? "Waiting for sync" : "Cloud sync is off");
  }
  async function importGuest() {
    if (syncRunning.current || pending.current || backupBusy) return;
    syncRunning.current = true;
    setSyncBusy(true);
    try {
      const n = await copyGuestBooks();
      setGuestCount(await guestImportAvailable());
      set(await books.toArray());
      if (n)
        setRecoveryNotice(
          n +
            " device-only " +
            (n === 1 ? "book copied" : "books copied") +
            " into your account. The originals are still on your device.",
        );
    } catch (e) {
      setCloudState(
        e instanceof Error
          ? e.message
          : "Import failed. Your original books were not changed.",
      );
    } finally {
      syncRunning.current = false;
      setSyncBusy(false);
    }
  }
  async function signOut() {
    if (syncRunning.current || pending.current || backupBusy) return;
    if (
      syncEnabled &&
      !cloudState.startsWith("Synced") &&
      !confirm(
        "Some changes may not be synced yet. They will stay in this account's local library on this device. Sign out anyway?",
      )
    )
      return;
    if (cloud && session) {
      const result = await cloud.auth.signOut({ scope: "local" });
      if (result.error) {
        setCloudState("Could not sign out: " + result.error.message);
        return;
      }
    }
    localStorage.removeItem(activeAccountKey);
    sessionStorage.removeItem("folio-password-recovery");
    window.location.reload();
  }
  function open(item: Book, i = item.last) {
    pick(item.id);
    show("");
    const next = { ...structuredClone(item), last: i, opened: Date.now() };
    const upgraded = upgradeMediaLayout(next);
    save(next, upgraded);
    nav("Writing");
  }
  function customize(x: Book) {
    edit(x);
    show("edit");
  }
  function menu(x: Book) {
    edit(x);
    show("menu");
  }
  function settings() {
    navigator.storage?.estimate().then((e) => count(e.usage || 0));
    setBackupMessage("");
    setBackupError("");
    show("settings");
  }
  function updateProfilePhoto(value: string) {
    try {
      profileEdit(localStorage, preference, "photo", value, !!account);
      if (account && syncEnabled) setCloudState("Waiting for sync");
      setProfilePhoto(value);
    } catch {
      throw Error(
        "Could not save your profile photo. Device storage may be full.",
      );
    }
  }
  async function exportLibrary() {
    if (backupBusy) return;
    setBackupBusy("export");
    setBackupError("");
    setBackupMessage("");
    try {
      await backup(data);
      setBackupMessage(
        "Backup prepared for download. Keep the JSON file somewhere safe.",
      );
    } catch (e) {
      setBackupError(
        e instanceof Error ? e.message : "Could not export your library.",
      );
    } finally {
      setBackupBusy("");
    }
  }
  async function recover(item: Book) {
    edit(item);
    list(await history.where("bookId").equals(item.id).reverse().toArray());
    show("history");
  }
  async function restore(file: File) {
    if (backupBusy) return;
    setBackupBusy("restore");
    setBackupError("");
    setBackupMessage("");
    try {
      const bundle = JSON.parse(await file.text());
      const staged = prepareRestore(bundle, sanitizeWriting);
      if (!staged.copies.length) {
        setBackupMessage("This backup contains no books.");
        return;
      }
      await storeRestoredLibrary(staged.copies, staged.media);
      set((all) => [...staged.copies, ...all]);
      nav("Library");
      show("");
      setRecoveryNotice(
        `Recovered ${staged.copies.length} ${staged.copies.length === 1 ? "book" : "books"} as new copies. Your existing books are untouched.`,
      );
    } catch {
      setBackupError(
        "Unable to restore this backup. It may be incomplete, invalid or too large for available storage. No existing books were changed.",
      );
    } finally {
      setBackupBusy("");
    }
  }
  const indicator = (
    <div
      className="status"
      title={ready ? "Offline shell ready" : "Offline shell not confirmed"}
    >
      <HardDrive size={17} />
      {error ? "Save failed" : state}
    </div>
  );
  function change(s: string) {
    if (draft) {
      save({ ...draft, status: s }, true);
      show("");
    }
  }
  return (
    <div className={warm ? "warm" : ""}>
      {error && (
        <div className="error">
          {error} <button onClick={() => backup(data)}>Export backup</button>
        </div>
      )}
      {view === "Writing" && b ? (
        <Writer
          key={b.id}
          b={b}
          save={save}
          exit={() =>
            nav(
              b.status === "Archived" || b.status === "Deleted"
                ? "Archive"
                : "Library",
            )
          }
          versions={() => recover(b)}
          status={indicator}
          preferredView={readingView}
        />
      ) : (
        <>
          <header className="top">
            <div className="bar">
              <button className="logo" onClick={() => nav("Library")}>
                <BookOpen size={34} strokeWidth={1.65} />
                Folio
              </button>
              <nav>
                {["Library", "Explore", "Archive"].map((v, i) => (
                  <button
                    key={v}
                    aria-pressed={view === v}
                    onClick={() => nav(v)}
                  >
                    {[<Library />, <Compass />, <Archive />][i]}
                    {v}
                  </button>
                ))}
              </nav>
              <div className="actions">
                <button title="Search writing" onClick={() => nav("Explore")}>
                  <Search />
                </button>
                <button title="Settings" onClick={settings}>
                  <Settings />
                </button>
                <button
                  className="avatar"
                  title="Profile"
                  aria-label="Profile"
                  onClick={() => show("profile")}
                >
                  <ReaderAvatar name={name} photo={profilePhoto} />
                </button>
              </div>
            </div>
          </header>
          {recoveryNotice && (
            <div className="recovery-notice" role="status">
              <Check size={19} />
              <span>{recoveryNotice}</span>
              <button
                title="Dismiss recovery notice"
                onClick={() => setRecoveryNotice("")}
              >
                <X size={18} />
              </button>
            </div>
          )}
          {state === "Loading…" ? (
            <p className="empty">{state}</p>
          ) : view === "Explore" ? (
            <Explore data={data} open={open} />
          ) : (
            <Shelf
              key={view}
              view={view}
              data={data}
              open={open}
              menu={menu}
              edit={customize}
              paper={paper}
            />
          )}
          <div className="bottom">
            {indicator}
            {!account && <span className="cloud-status-inline"><CloudOff size={16} /> Device-only library</span>}
            {account && (
              <button
                className="cloud-status-inline"
                onClick={() => show("profile")}
                title={cloudState}
              >
                {syncEnabled ? <Cloud size={16} /> : <CloudOff size={16} />}{" "}
                {syncEnabled ? "Account • " + cloudState : "Account • sync off"}
              </button>
            )}
          </div>
        </>
      )}
      {modal && (
        <Modal close={() => show("")}>
          {modal === "edit" && draft && (
            <Customize
              initial={draft}
              save={(item) => {
                if (data.some((existing) => existing.id === item.id)) {
                  // Changing the book default affects future pages, not existing customized pages.
                  save(item, true);
                  show("");
                } else open(item);
              }}
            />
          )}
          {modal === "menu" && draft && (
            <>
              <h2>{draft.title}</h2>
              <p>{draft.description}</p>
              <p>
                Created {date(draft.created)} ·{" "}
                {draft.opened ? "Opened " + date(draft.opened) : "Unopened"} ·{" "}
                {draft.kind}
              </p>
              <div className="options">
                <button onClick={() => open(draft)}>
                  <BookOpen />
                  Open book
                </button>
                <button onClick={() => customize(draft)}>
                  <Pencil />
                  Edit book & cover
                </button>
                <button onClick={() => recover(draft)}>
                  <History />
                  Version history
                </button>
                {account && session && draft.status !== "Deleted" && (
                  <button onClick={() => show("share")}><Link2/> Share book</button>
                )}
                {["Archived", "Deleted"].includes(draft.status) ? (
                  <button onClick={() => change("Active")}>
                    <ArchiveRestore />
                    Restore book
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() =>
                        change(
                          draft.status === "Active" ? "Completed" : "Active",
                        )
                      }
                    >
                      <BookOpenCheck />
                      {draft.status === "Active"
                        ? "Mark completed"
                        : "Reopen as active"}
                    </button>
                    <button onClick={() => change("Archived")}>
                      <Archive />
                      Archive
                    </button>
                  </>
                )}
                {draft.status !== "Deleted" && (
                  <button
                    onClick={() => {
                      if (confirm("Move this book to Archive → Deleted?"))
                        change("Deleted");
                    }}
                  >
                    <Trash2 />
                    Delete book
                  </button>
                )}
              </div>
            </>
          )}
          {modal === "share" && draft && account && session && (
            <ShareBook book={draft} accountId={account.id} onClose={()=>show("")}/>
          )}
          {modal === "history" && draft && (
            <>
              <h2>Version history</h2>
              <p>Restore a snapshot as a separate book.</p>
              <div className="options">
                {versions.map(({ time, data }, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      save({
                        ...data,
                        title: data.title + " (copy)",
                        id: id(),
                        version: 0,
                        status: "Active",
                        sample: false,
                      });
                      nav("Library");
                      show("");
                    }}
                  >
                    <History />
                    {new Date(time).toLocaleString()} · {data.pages.length}{" "}
                    pages
                  </button>
                ))}
                {!versions.length && <p>No snapshots yet</p>}
              </div>
            </>
          )}
          {modal === "profile" && (
            <ReaderProfile
              name={name}
              photo={profilePhoto}
              signedIn={!!account}
              readingView={readingView}
              onName={(value) => {
                profileEdit(localStorage, preference, "name", value, !!account);
                rename(value);
                if (account && syncEnabled) setCloudState("Waiting for sync");
              }}
              onPhoto={updateProfilePhoto}
              onView={(value) => {
                setReadingView(value);
                localStorage.setItem(preference("folio-reading-view"), value);
              }}
              cloudPanel={
                <CloudAccount
                  account={account}
                  session={session}
                  enabled={syncEnabled}
                  onEnabled={enableCloud}
                  onSync={() => void runSync(true)}
                  state={cloudState}
                  guestCount={guestCount}
                  onImport={() => void importGuest()}
                  onExit={() => void signOut()}
                  busy={syncBusy || !!backupBusy}
                  recovery={passwordRecovery}
                  onRecovered={() => {
                    setPasswordRecovery(false);
                    recoveryMode.current = false;
                    sessionStorage.removeItem("folio-password-recovery");
                  }}
                />
              }
              close={() => show("")}
            />
          )}
          {modal === "settings" && (
            <>
              <h2>Settings</h2>
              <h3 className="settings-section-title">Appearance & library</h3>
              <label>
                Default paper
                <select
                  value={paper}
                  onChange={(e) => {
                    style(e.target.value);
                    localStorage.setItem(preference("paper"), e.target.value);
                  }}
                >
                  {visiblePapers(paper).map((t) => (
                    <option key={t} value={t}>
                      {paperLabel(t)}
                    </option>
                  ))}
                </select>
              </label>
              <div className="options">
                <label>
                  <input
                    type="checkbox"
                    checked={warm}
                    onChange={() => {
                      tone(!warm);
                      localStorage.setItem(
                        preference("warm"),
                        warm ? "no" : "yes",
                      );
                    }}
                  />
                  Deeper sepia background
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={monthly}
                    onChange={() => {
                      auto(!monthly);
                      localStorage.setItem(
                        preference("month"),
                        monthly ? "no" : "yes",
                      );
                      if (!monthly) month(data);
                    }}
                  />
                  Start a book each month on launch
                </label>
                <h3 className="settings-section-title">Backup & recovery</h3>
                <button onClick={exportLibrary} disabled={!!backupBusy}>
                  <Download />
                  {backupBusy === "export"
                    ? "Preparing backup…"
                    : "Export library backup"}
                </button>
                <button
                  onClick={() => restoreFile.current?.click()}
                  disabled={!!backupBusy}
                >
                  <Upload />
                  {backupBusy === "restore"
                    ? "Recovering books…"
                    : "Restore backup as copies"}
                </button>
                <input
                  ref={restoreFile}
                  hidden
                  type="file"
                  aria-label="Choose library backup"
                  accept=".json,application/json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void restore(file);
                  }}
                />
                <p className="backup-explainer">
                  Includes books, pages, checklists, drawings, pictures and
                  covers. Restoring creates new active copies without
                  overwriting your library.
                </p>
                {backupMessage && (
                  <p className="backup-feedback" role="status">
                    {backupMessage}
                  </p>
                )}
                {backupError && (
                  <p className="backup-feedback backup-error" role="alert">
                    {backupError}
                  </p>
                )}
                {data.some((b) => b.sample && b.version === 0) && (
                  <button
                    onClick={() => {
                      if (confirm("Move untouched starter books to Deleted?"))
                        data
                          .filter((b) => b.sample && !b.version)
                          .forEach((b) =>
                            save({ ...b, status: "Deleted" }, true),
                          );
                    }}
                  >
                    <Trash2 />
                    Clear untouched starter books
                  </button>
                )}
              </div>
              <p>
                {(usage / 1048576).toFixed(1)} MB used ·{" "}
                {ready ? "Offline shell ready" : "Offline cache not confirmed"}
              </p>
              <p>
                {account
                  ? "Account books are stored locally so they work offline. Sign out before handing this browser to someone else. Cloud copies are private to your account when sync is enabled."
                  : "Device-only books stay in this browser profile. Anyone using it can read them."}{" "}
                Export a backup before clearing site data. Book sharing is not
                enabled.
              </p>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
