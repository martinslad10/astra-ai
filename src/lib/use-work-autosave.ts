'use client';

import { useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "./supabase-browser";

type Snapshot<T> = { payload: T; updatedAt: string };
const timers = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Keeps the latest workspace draft in this browser and, when signed in,
 * syncs it to the user's private Supabase work_items row.
 * The restore callback receives the newest available local/cloud snapshot.
 */
export function useWorkAutosave<T>(
  module: string,
  value: T,
  restore: (snapshot: T) => void,
  enabled = true,
) {
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState("Načítám pracovní prostor…");
  const restoreRef = useRef(restore);
  const skipFirstSave = useRef(true);
  const serialized = JSON.stringify(value);
  const storageKey = "chatsladai-work-v1:" + module;

  useEffect(() => { restoreRef.current = restore; }, [restore]);

  useEffect(() => {
    if (!enabled) { setHydrated(true); return; }
    let active = true;
    async function load() {
      let local: Snapshot<T> | null = null;
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) local = JSON.parse(raw) as Snapshot<T>;
      } catch { /* Ignore damaged local snapshots. */ }

      let cloud: Snapshot<T> | null = null;
      const client = getSupabaseBrowserClient();
      if (client) {
        try {
          const { data: sessionData } = await client.auth.getSession();
          const user = sessionData.session?.user;
          if (user) {
            const { data, error } = await client.from("work_items")
              .select("payload,updated_at").eq("user_id", user.id).eq("module", module).maybeSingle();
            if (error) throw error;
            if (data) cloud = { payload: data.payload as T, updatedAt: data.updated_at };
          }
        } catch (error) {
          if (active) setStatus("Cloudové načtení se nezdařilo; lokální záloha zůstává dostupná.");
        }
      }
      if (!active) return;
      const chosen = cloud && (!local || cloud.updatedAt > local.updatedAt) ? cloud : local;
      if (chosen) restoreRef.current(chosen.payload);
      setStatus(chosen ? "Pracovní prostor obnoven." : "Automatické ukládání je připravené.");
      setHydrated(true);
    }
    void load();
    return () => { active = false; };
  }, [enabled, module, storageKey]);

  useEffect(() => {
    if (!enabled || !hydrated) return;
    if (skipFirstSave.current) { skipFirstSave.current = false; return; }
    const snapshot: Snapshot<T> = { payload: JSON.parse(serialized) as T, updatedAt: new Date().toISOString() };
    try { localStorage.setItem(storageKey, JSON.stringify(snapshot)); } catch { /* Browser quota/private mode. */ }
    const oldTimer = timers.get(module);
    if (oldTimer) clearTimeout(oldTimer);
    const timer = setTimeout(async () => {
      const client = getSupabaseBrowserClient();
      if (!client) { setStatus("Uloženo lokálně. Pro cloud se přihlas."); return; }
      try {
        const { data: sessionData, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        const user = sessionData.session?.user;
        if (!user) { setStatus("Uloženo lokálně. Pro cloud se přihlas."); return; }
        const { error } = await client.from("work_items").upsert({
          user_id: user.id, module, payload: snapshot.payload, updated_at: snapshot.updatedAt,
        }, { onConflict: "user_id,module" });
        if (error) throw error;
        setStatus("Automaticky uloženo do cloudu.");
      } catch {
        setStatus("Lokální záloha je uložená; cloudové uložení se nezdařilo.");
      }
    }, 800);
    timers.set(module, timer);
    return () => { clearTimeout(timer); if (timers.get(module) === timer) timers.delete(module); };
  }, [enabled, hydrated, module, serialized, storageKey]);

  return { hydrated, status };
}
