import { useRef, useState } from "react";
import { Camera, UserRound, X, BookOpen, LockKeyhole } from "lucide-react";
export type ReadingView = "spread" | "single";
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (
    words.length
      ? words
          .slice(0, 2)
          .map((word) => Array.from(word)[0])
          .join("")
      : "R"
  ).toUpperCase();
}
export function ReaderAvatar({ name, photo }: { name: string; photo: string }) {
  return photo ? (
    <img className="reader-avatar-photo" src={photo} alt="" />
  ) : (
    <span>{initials(name)}</span>
  );
}
async function avatarImage(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw Error("Choose a JPG, PNG or WebP picture.");
  if (file.size > 20 * 1024 * 1024)
    throw Error("Choose an image smaller than 20 MB.");
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height),
    x = (bitmap.width - side) / 2,
    y = (bitmap.height - side) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas.getContext("2d")!.drawImage(bitmap, x, y, side, side, 0, 0, 256, 256);
  bitmap.close();
  return canvas.toDataURL("image/webp", 0.85);
}
export function ReaderProfile({
  name,
  photo,
  readingView,
  onName,
  onPhoto,
  onView,
  close,
  cloudPanel,
  signedIn = false,
}: {
  name: string;
  photo: string;
  readingView: ReadingView;
  onName: (v: string) => void;
  onPhoto: (v: string) => void;
  onView: (v: ReadingView) => void;
  close: () => void;
  cloudPanel?: React.ReactNode;
  signedIn?: boolean;
}) {
  const file = useRef<HTMLInputElement>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function choose(f: File) {
    setBusy(true);
    setError("");
    try {
      onPhoto(await avatarImage(f));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save the picture.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="reader-profile">
      <h2>Your profile</h2>
      <div className="reader-identity">
        <div className="reader-profile-avatar">
          <ReaderAvatar name={name} photo={photo} />
        </div>
        <div>
          <h3>{name.trim() || "Reader"}</h3>
          <p>
            <UserRound size={15} /> {signedIn ? "Account library" : "Device-only library"}
          </p>
          <div className="profile-photo-actions">
            <button
              type="button"
              className="profile-action"
              disabled={busy}
              onClick={() => file.current?.click()}
            >
              <Camera size={16} />
              {busy ? "Saving…" : photo ? "Change photo" : "Add photo"}
            </button>
            {photo && (
              <button
                type="button"
                className="profile-remove"
                onClick={() => {
                  try {
                    onPhoto("");
                  } catch {
                    setError("Could not remove the picture.");
                  }
                }}
              >
                <X size={15} /> Remove
              </button>
            )}
          </div>
        </div>
      </div>
      <input
        ref={file}
        hidden
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Profile picture"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void choose(f);
        }}
      />
      {error && (
        <p role="alert" className="cover-error">
          {error}
        </p>
      )}
      <label>
        Display name
        <input
          maxLength={60}
          value={name}
          placeholder="Reader"
          onChange={(e) => onName(e.target.value)}
        />
      </label>
      <div className="reader-preference">
        <h3>
          <BookOpen size={19} /> Your writing space
        </h3>
        <label>
          Default book view
          <select
            value={readingView}
            onChange={(e) => onView(e.target.value as ReadingView)}
          >
            <option value="spread">Two-page spread</option>
            <option value="single">Single-page focus</option>
          </select>
        </label>
        <p>You can still switch views while writing.</p>
      </div>
      {cloudPanel || (
        <div className="local-profile-note">
          <LockKeyhole size={17} />
          <p>Stored on this device. No account or sign-in is required.</p>
        </div>
      )}
      <button
        className="primary w-full mt-4"
        type="button"
        onClick={close}
        disabled={busy}
      >
        Done
      </button>
    </div>
  );
}
