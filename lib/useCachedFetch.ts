"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { onLocationMoved } from "./geolocation";

/**
 * Felles klient-cache for data som hentes fra /api/* («stale-while-revalidate»):
 *
 * - Siste svar lagres i localStorage, så siden viser forrige data umiddelbart
 *   når den åpnes på nytt (f.eks. når iOS har kastet web-appen ut av minnet),
 *   og oppdaterer i bakgrunnen.
 * - Komponenter som bruker samme nøkkel deler ett kall og én polling-timer.
 * - Når siden kommer tilbake i forgrunnen, hentes utdaterte nøkler på nytt.
 */

export interface CacheState<T> {
  data: T | null;
  /** Feilen fra siste mislykkede kall (null etter et vellykket kall). */
  error: unknown;
  /** Tidspunkt (ms) for siste vellykkede kall, også fra localStorage. */
  updatedAt: number | null;
}

interface Entry {
  state: CacheState<unknown>;
  fetcher: (() => Promise<unknown>) | null;
  inflight: Promise<void> | null;
  listeners: Set<() => void>;
  /** Hvor lenge data regnes som ferskt; minste intervall blant brukerne. */
  intervals: Map<symbol, number>;
  timer: ReturnType<typeof setInterval> | null;
}

const STORAGE_PREFIX = "cache:v1:";
const EMPTY: CacheState<never> = { data: null, error: null, updatedAt: null };
const entries = new Map<string, Entry>();
/** Nøkler som avhenger av posisjon og hentes på nytt når vi flytter oss. */
const locationKeys = new Set<string>();

function readStorage(key: string, maxStale: number): CacheState<unknown> | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data: unknown; at: number };
    if (Date.now() - parsed.at > maxStale) return null;
    return { data: parsed.data, error: null, updatedAt: parsed.at };
  } catch {
    return null;
  }
}

function writeStorage(key: string, data: unknown, at: number) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify({ data, at }));
  } catch {
    /* privat modus / full lagring — cachen er bare en bonus */
  }
}

function getEntry(key: string, maxStale: number): Entry {
  let entry = entries.get(key);
  if (!entry) {
    entry = {
      state: (typeof window !== "undefined" && readStorage(key, maxStale)) || EMPTY,
      fetcher: null,
      inflight: null,
      listeners: new Set(),
      intervals: new Map(),
      timer: null,
    };
    entries.set(key, entry);
  }
  return entry;
}

function setState(entry: Entry, state: CacheState<unknown>) {
  entry.state = state;
  for (const listener of entry.listeners) listener();
}

function freshFor(entry: Entry): number {
  return Math.min(...entry.intervals.values());
}

function isStale(entry: Entry): boolean {
  const { updatedAt } = entry.state;
  return updatedAt === null || Date.now() - updatedAt >= freshFor(entry);
}

/**
 * Henter nøkkelen på nytt nå (samtidige kall deler samme forespørsel).
 * Med `afterInflight` hentes det én gang til etter et pågående kall — for når
 * forutsetningene har endret seg underveis (f.eks. ny posisjon).
 */
export function revalidate(key: string, afterInflight = false): Promise<void> {
  const entry = entries.get(key);
  if (!entry?.fetcher) return Promise.resolve();
  if (entry.inflight) {
    return afterInflight ? entry.inflight.then(() => revalidate(key)) : entry.inflight;
  }
  entry.inflight = entry
    .fetcher()
    .then(
      (data) => {
        const at = Date.now();
        setState(entry, { data, error: null, updatedAt: at });
        writeStorage(key, data, at);
      },
      (error: unknown) => setState(entry, { ...entry.state, error }),
    )
    .finally(() => {
      entry.inflight = null;
    });
  return entry.inflight;
}

/** Endrer cachet data lokalt, f.eks. for optimistiske oppdateringer. */
export function mutate<T>(key: string, update: (prev: T | null) => T | null) {
  const entry = entries.get(key);
  if (!entry) return;
  const data = update(entry.state.data as T | null);
  setState(entry, { ...entry.state, data });
  if (data !== null) writeStorage(key, data, entry.state.updatedAt ?? Date.now());
}

function restartTimer(key: string, entry: Entry) {
  if (entry.timer) clearInterval(entry.timer);
  entry.timer = null;
  if (entry.intervals.size === 0) return;
  entry.timer = setInterval(() => {
    if (document.visibilityState === "visible") revalidate(key);
  }, freshFor(entry));
}

if (typeof window !== "undefined") {
  const onVisible = () => {
    if (document.visibilityState !== "visible") return;
    for (const [key, entry] of entries) {
      if (entry.intervals.size > 0 && isStale(entry)) revalidate(key);
    }
  };
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("pageshow", onVisible);
  window.addEventListener("online", onVisible);
  onLocationMoved(() => {
    for (const key of locationKeys) revalidate(key, true);
  });
}

export function useCachedFetch<T>(
  /** Unik nøkkel for dataene; null = ikke hent noe. */
  key: string | null,
  fetcher: () => Promise<T>,
  options: {
    /** Polling-intervall, og hvor lenge data regnes som ferskt (ms). */
    interval: number;
    /** Eldre data fra localStorage enn dette vises ikke (ms). */
    maxStale?: number;
    /** Hent på nytt når posisjonen endrer seg merkbart (se getCoordsFast). */
    locationDependent?: boolean;
  },
): CacheState<T> & { refresh: () => Promise<void> } {
  const { interval, maxStale = Infinity, locationDependent = false } = options;
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!key) return () => {};
      const entry = getEntry(key, maxStale);
      entry.listeners.add(onChange);
      return () => {
        entry.listeners.delete(onChange);
      };
    },
    [key, maxStale],
  );
  const state = useSyncExternalStore(
    subscribe,
    () => (key ? getEntry(key, maxStale).state : EMPTY),
    () => EMPTY,
  ) as CacheState<T>;

  useEffect(() => {
    if (!key) return;
    const entry = getEntry(key, maxStale);
    const id = Symbol();
    entry.fetcher = () => fetcherRef.current();
    entry.intervals.set(id, interval);
    if (locationDependent) locationKeys.add(key);
    restartTimer(key, entry);
    if (isStale(entry)) revalidate(key);
    return () => {
      entry.intervals.delete(id);
      restartTimer(key, entry);
    };
  }, [key, interval, maxStale, locationDependent]);

  const refresh = useCallback(() => (key ? revalidate(key) : Promise.resolve()), [key]);
  return { ...state, refresh };
}

/** Henter JSON og kaster ved feilstatus — standard-fetcher for useCachedFetch. */
export async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} svarte ${res.status}`);
  return (await res.json()) as T;
}

/** Feil fra et SmartThings-endepunkt; `connectUrl` er satt når kontoen må kobles til. */
export class SmartThingsError extends Error {
  constructor(public connectUrl: string | null) {
    super("SmartThings utilgjengelig");
  }
}

/** Som fetchJson, men plukker ut connectUrl fra SmartThings-endepunktenes feilsvar. */
export async function fetchSmartThings<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const json = (await res.json().catch(() => null)) as { connectUrl?: string } | null;
    throw new SmartThingsError(json?.connectUrl ?? null);
  }
  return (await res.json()) as T;
}
