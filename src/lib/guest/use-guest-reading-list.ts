"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { Paper } from "@/lib/scholarly/types";
import { createGuestStore, type GuestItem } from "./reading-list";

const EMPTY_ITEMS: GuestItem[] = [];
let browserStore: ReturnType<typeof createGuestStore> | undefined;

function getBrowserStore() {
  if (!browserStore && typeof window !== "undefined") {
    browserStore = createGuestStore(window.localStorage);
  }
  return browserStore;
}

const subscribe = (callback: () => void) => getBrowserStore()?.subscribe(callback) ?? (() => undefined);
const getSnapshot = () => getBrowserStore()?.list() ?? EMPTY_ITEMS;
const getServerSnapshot = () => EMPTY_ITEMS;
const subscribeReady = () => () => undefined;
const getReadySnapshot = () => typeof window !== "undefined";
const getServerReadySnapshot = () => false;

export function useGuestReadingList() {
  const items = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const ready = useSyncExternalStore(subscribeReady, getReadySnapshot, getServerReadySnapshot);
  useEffect(() => {
    getBrowserStore();
  }, []);

  return {
    items,
    has: (key: string) => getBrowserStore()?.has(key) ?? false,
    add: (paper: Paper) => getBrowserStore()?.add(paper) ?? { ok: false as const, reason: "unavailable" as const },
    remove: (key: string) => getBrowserStore()?.remove(key),
    clear: () => getBrowserStore()?.clear(),
    ready,
  };
}
