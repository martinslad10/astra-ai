'use client';

import { getSupabaseBrowserClient } from "./supabase-browser";

export async function savePrivateWorkFile(file: Blob, fileName: string): Promise<string> {
  const client = getSupabaseBrowserClient();
  if (!client) throw new Error("Cloudové úložiště není nakonfigurované.");
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  const user = sessionData.session?.user;
  if (!user) throw new Error("Pro uložení souboru do cloudu se přihlas.");
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 100) || "soubor";
  const path = user.id + "/" + crypto.randomUUID() + "-" + safeName;
  const { error } = await client.storage.from("chatsladai-work").upload(path, file, {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function getPrivateWorkFileUrl(path: string): Promise<string> {
  const client = getSupabaseBrowserClient();
  if (!client) throw new Error("Cloudové úložiště není nakonfigurované.");
  const { data, error } = await client.storage.from("chatsladai-work").createSignedUrl(path, 60 * 60);
  if (error || !data?.signedUrl) throw error || new Error("Soubor se nepodařilo otevřít.");
  return data.signedUrl;
}

export async function savePrivateWorkDataUrl(dataUrl: string, fileName: string): Promise<string> {
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
  if (!match) throw new Error("Příloha nemá platný obrazový formát.");
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return savePrivateWorkFile(new Blob([bytes], { type: match[1] }), fileName);
}
