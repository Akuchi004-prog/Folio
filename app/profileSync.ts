import type { SupabaseClient } from "@supabase/supabase-js";
import { id } from "./model.ts";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const nameKey = "reader", photoKey = "folio-profile-photo";
const dirtyName = "profile-dirty-name", dirtyPhoto = "profile-dirty-photo";
const photoIdKey = "profile-cloud-photo-id";
const displayField = "folio_display_name";
const avatarField = "folio_avatar_id";
const avatarPattern = /^avatar-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const validImage = /^data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/=]+)$/;
const validTypes = ["image/webp", "image/png", "image/jpeg"];
const normalizeName = (name: string) => name.trim().slice(0, 60) || "Reader";

export function profileEdit(storage: Store, key: (k: string) => string, field: "name" | "photo", value: string, account: boolean) {
  storage.setItem(key(field === "name" ? nameKey : photoKey), value);
  if (account) storage.setItem(key(field === "name" ? dirtyName : dirtyPhoto), "yes");
}
function decodePhoto(value: string) {
  const m = validImage.exec(value);
  if (!m || value.length > 2_000_000) throw Error("Invalid profile photo.");
  const raw = atob(m[2]);
  return new Blob([Uint8Array.from(raw, c => c.charCodeAt(0))], {type:"image/" + m[1]});
}
async function encodePhoto(blob: Blob) {
  if (!validTypes.includes(blob.type) || blob.size > 1_500_000)
    throw Error("Invalid cloud profile photo.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return "data:" + blob.type + ";base64," + btoa(raw);
}

/** Auth metadata stores only the private display name and a validated opaque
 * avatar ID. The image itself is in the existing owner-only bucket. Metadata
 * never grants access; the authenticated account and storage RLS do.
 * Persist each dirty field independently so offline edits survive a reload.
 */
export async function syncProfile(
  client: SupabaseClient, owner: string, storage: Store,
  key: (k: string) => string, isCurrent: () => boolean,
) {
  const check = () => {
    if (!isCurrent()) throw Error("Account changed. Reopen Folio.");
  };
  const read = (k: string) => storage.getItem(key(k));
  const put = (k: string, value: string) => storage.setItem(key(k), value);
  const remove = (k: string) => storage.removeItem(key(k));
  const localName = read(nameKey) ?? "Reader";
  const localPhoto = read(photoKey) || "";
  const nameChanged = read(dirtyName) === "yes";
  const photoChanged = read(dirtyPhoto) === "yes";
  check();
  const {data, error} = await client.auth.getUser();
  if (error) throw error;
  check();
  if (data.user?.id !== owner) throw Error("Account changed. Reopen Folio.");
  const meta = data.user.user_metadata || {};
  const remoteName = typeof meta[displayField] === "string" ? normalizeName(meta[displayField]) : undefined;
  const remotePhoto = typeof meta[avatarField] === "string" &&
    (meta[avatarField] === "" || avatarPattern.test(meta[avatarField])) ? meta[avatarField] as string : undefined;
  const patch: Record<string, string> = {};
  // Migrate a previously customized local profile only if that cloud field has
  // never been set. Once set, a clean device follows the saved profile.
  const pushName = nameChanged || (remoteName === undefined && normalizeName(localName) !== "Reader");
  const pushPhoto = photoChanged || (remotePhoto === undefined && !!localPhoto);
  if (pushName && normalizeName(localName) !== remoteName)
    patch[displayField] = normalizeName(localName);
  if (pushPhoto) {
    if (!localPhoto) patch[avatarField] = "";
    else if (read(photoIdKey) && read(photoIdKey) === remotePhoto && !photoChanged) {
      // Already cached, no duplicate upload required.
    } else {
      const avatar = "avatar-" + id();
      check();
      const blob = decodePhoto(localPhoto);
      const result = await client.storage.from("folio-media").upload(owner + "/" + avatar, blob, {contentType:blob.type,upsert:false});
      if (result.error) throw result.error;
      check();
      patch[avatarField] = avatar;
    }
  }
  if (Object.keys(patch).length) {
    // Check the session just before changing user metadata, in addition to
    // the account scope guard for local writes and owner-prefixed storage.
    const {data: current, error: currentError} = await client.auth.getUser();
    if (currentError) throw currentError;
    check();
    if (current.user?.id !== owner) throw Error("Account changed. Reopen Folio.");
    const updated = await client.auth.updateUser({data:patch});
    if (updated.error) throw updated.error;
    check();
    if (updated.data.user?.id !== owner) throw Error("Account changed. Reopen Folio.");
  }
  // Don't overwrite an edit that happened while a network request was pending.
  const nameUnchanged = (read(nameKey) ?? "Reader") === localName && (read(dirtyName) === "yes") === nameChanged;
  if (nameUnchanged) {
    const next = pushName ? normalizeName(localName) : remoteName;
    if (next !== undefined) put(nameKey, next);
    if (nameChanged) remove(dirtyName);
  }
  const photoUnchanged = () => (read(photoKey) || "") === localPhoto && (read(dirtyPhoto) === "yes") === photoChanged;
  if (photoUnchanged()) {
    const nextId = pushPhoto ? (patch[avatarField] ?? remotePhoto) : remotePhoto;
    if (nextId !== undefined) {
      if (!nextId) {
        put(photoKey, "");
        remove(photoIdKey);
      } else if (pushPhoto) put(photoIdKey, nextId);
      else if (read(photoIdKey) !== nextId || !localPhoto) {
        const {data: blob, error: readError} = await client.storage.from("folio-media").download(owner + "/" + nextId);
        if (readError || !blob) throw readError || Error("Cloud profile photo is unavailable.");
        const image = await encodePhoto(blob);
        check();
        if (!photoUnchanged()) return { name: read(nameKey) || "Reader", photo: read(photoKey) || "" };
        put(photoKey, image);
        put(photoIdKey, nextId);
      }
    }
    if (photoChanged) remove(dirtyPhoto);
  }
  check();
  return { name: read(nameKey) || "Reader", photo: read(photoKey) || "" };
}
