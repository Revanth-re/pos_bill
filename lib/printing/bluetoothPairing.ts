"use client";

import { toast } from "@/stores/toastStore";
import { resumePrintingAfterConnect } from "./billFormat";

/**
 * Bluetooth thermal-printer connection manager (Web Bluetooth / BLE).
 *
 * - First time: our own clean "Connect printer" screen → browser device picker
 *   (filtered to printers) → connect → remembered on this device.
 * - After that: reconnects silently (no picker) and prints raw ESC/POS bytes
 *   straight to the printer. No print dialog, no PDF.
 *
 * Note: the device picker itself is drawn by the browser and cannot be styled
 * by any website — we keep it short by filtering to printer-like devices.
 */

export interface PairedBluetoothDevice {
  id: string;
  name: string;
}

export type PrinterStatus = "unsupported" | "bluetooth-off" | "not-paired" | "disconnected" | "connecting" | "connected";

/* Minimal Web Bluetooth typings (lib.dom doesn't ship them). */
interface BTCharacteristic {
  uuid?: string;
  properties: { write: boolean; writeWithoutResponse: boolean };
  writeValueWithoutResponse?: (v: BufferSource) => Promise<void>;
  writeValueWithResponse?: (v: BufferSource) => Promise<void>;
  writeValue: (v: BufferSource) => Promise<void>;
}
interface BTService {
  uuid?: string;
  getCharacteristics: () => Promise<BTCharacteristic[]>;
}
interface BTServer {
  connected: boolean;
  connect: () => Promise<BTServer>;
  disconnect?: () => void;
  getPrimaryServices: () => Promise<BTService[]>;
}
interface BTDevice extends EventTarget {
  id: string;
  name?: string;
  gatt?: BTServer;
  watchAdvertisements?: (opts?: { signal?: AbortSignal }) => Promise<void>;
}
interface BTNavigator {
  bluetooth: {
    getAvailability?: () => Promise<boolean>;
    getDevices?: () => Promise<BTDevice[]>;
    requestDevice: (opts: unknown) => Promise<BTDevice>;
  };
}

// Service UUIDs used by common BLE thermal printers (Xprinter, GOOJPRT, MTP, Rongta, PeriPeri/80Printer, Epson TM-P…).
const PRINTER_SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000ae30-0000-1000-8000-00805f9b34fb",
  "0000fff0-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb",
  "0000fee0-0000-1000-8000-00805f9b34fb",
  "0000af30-0000-1000-8000-00805f9b34fb",
];

// Known print-data characteristic UUIDs per printer service (avoids writing bills to config/OTA/GAP characteristics).
const PREFERRED_WRITE_CHARS: Record<string, string> = {
  "000018f0-0000-1000-8000-00805f9b34fb": "00002af1-0000-1000-8000-00805f9b34fb",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2": "bef8d6c9-9c21-4c9e-b632-bd58c100999f",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455": "49535343-8841-43f4-a8d4-ecbe34729bb3",
  "0000ff00-0000-1000-8000-00805f9b34fb": "0000ff02-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb": "0000ffe1-0000-1000-8000-00805f9b34fb",
  "0000ae30-0000-1000-8000-00805f9b34fb": "0000ae01-0000-1000-8000-00805f9b34fb",
  "0000fff0-0000-1000-8000-00805f9b34fb": "0000fff2-0000-1000-8000-00805f9b34fb",
  "0000fee7-0000-1000-8000-00805f9b34fb": "0000fec7-0000-1000-8000-00805f9b34fb",
  "0000fee0-0000-1000-8000-00805f9b34fb": "0000fee1-0000-1000-8000-00805f9b34fb",
};

const IGNORED_SERVICES = new Set([
  "00001800-0000-1000-8000-00805f9b34fb", // Generic Access
  "00001801-0000-1000-8000-00805f9b34fb", // Generic Attribute
  "0000180a-0000-1000-8000-00805f9b34fb", // Device Information
  "0000180f-0000-1000-8000-00805f9b34fb", // Battery Service
]);
const PRINTER_NAME_PREFIXES = ["Printer", "PRINTER", "BlueTooth", "Bluetooth", "BT", "MPT", "MTP", "PT-", "RPP", "XP-", "POS", "GOOJPRT", "Inner", "TM-", "PL", "MP", "HM-", "QS", "AT", "Thermal", "58", "80"];

const STORAGE_KEY = "pos-bt-printer";
const CLIENT_ID_KEY = "billo-printer-client-id";
const LOCKED_MSG = "You can't connect — this printer is currently in use.";

let device: BTDevice | null = null;
let writer: BTCharacteristic | null = null;
let status: PrinterStatus = "not-paired";
let cachedBlockedNames: string[] = [];
const listeners = new Set<(s: PrinterStatus, name: string | null) => void>();

function getClientId(): string {
  try {
    let id = localStorage.getItem(CLIENT_ID_KEY);
    if (!id) {
      id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem(CLIENT_ID_KEY, id);
    }
    return id;
  } catch {
    return "billo-client";
  }
}

/** Pre-fetches printer names owned/locked by other shops or devices so the Chrome picker can hide them without delaying tap. */
function refreshBlockedPrinters() {
  if (typeof fetch === "undefined") return;
  const cid = encodeURIComponent(getClientId());
  fetch(`/api/printers/lock?clientId=${cid}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((b: { blockedNames?: string[] } | null) => {
      if (Array.isArray(b?.blockedNames)) cachedBlockedNames = b.blockedNames;
    })
    .catch(() => {});
}

async function verifyPrinterLock(deviceName: string, deviceId?: string): Promise<boolean> {
  try {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 1200) : null;
    const res = await fetch("/api/printers/lock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "claim", deviceName, deviceId, clientId: getClientId() }),
      signal: controller?.signal,
    }).finally(() => {
      if (timer) clearTimeout(timer);
    });
    if (res.status === 409) return false;
    const body = (await res.json().catch(() => null)) as { allowed?: boolean } | null;
    return body?.allowed !== false;
  } catch {
    return true; // offline / timeout: never block the shop from printing
  }
}

function sendLockSignal(action: "lock" | "release" | "claim", deviceName?: string | null, deviceId?: string) {
  if (!deviceName || typeof fetch === "undefined") return;
  fetch("/api/printers/lock", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, deviceName, deviceId, clientId: getClientId() }),
    keepalive: true,
  }).catch(() => {});
}

function nav(): BTNavigator | null {
  return typeof navigator !== "undefined" && "bluetooth" in navigator ? (navigator as unknown as BTNavigator) : null;
}

/** iPhone / iPad (Safari, Chrome and every other iOS browser) — Apple blocks Web Bluetooth there. */
export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (ua.includes("Mac") && "ontouchend" in document);
}

/** Bluefy — free iPhone browser that supports Web Bluetooth, so Billo can print from iPhone. */
export const BLUEFY_URL = "https://apps.apple.com/app/id1492822055";

export function isBluetoothSupported(): boolean {
  return nav() !== null;
}

function setStatus(s: PrinterStatus) {
  status = s;
  const name = getSavedPrinter()?.name ?? null;
  listeners.forEach((fn) => fn(s, name));
}

export function onPrinterStatus(fn: (s: PrinterStatus, name: string | null) => void): () => void {
  listeners.add(fn);
  fn(status, getSavedPrinter()?.name ?? null);
  return () => listeners.delete(fn);
}

export function getSavedPrinter(): PairedBluetoothDevice | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PairedBluetoothDevice) : null;
  } catch {
    return null;
  }
}

function savePrinter(info: PairedBluetoothDevice | null) {
  try {
    if (info) localStorage.setItem(STORAGE_KEY, JSON.stringify(info));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage blocked — printer just won't be remembered */
  }
}

/** Works out the current state without showing any browser UI. */
export async function refreshPrinterStatus(): Promise<PrinterStatus> {
  const n = nav();
  if (!n) {
    setStatus("unsupported");
    return status;
  }
  refreshBlockedPrinters();
  if (n.bluetooth.getAvailability && !(await n.bluetooth.getAvailability().catch(() => true))) {
    setStatus("bluetooth-off");
    return status;
  }
  if (device?.gatt?.connected && writer) {
    setStatus("connected");
    return status;
  }
  setStatus(getSavedPrinter() ? "disconnected" : "not-paired");
  return status;
}

function isWritable(ch: BTCharacteristic) {
  return Boolean(ch.properties.writeWithoutResponse || ch.properties.write);
}

function pickWritableChar(chars: BTCharacteristic[], preferredUuid?: string): BTCharacteristic | undefined {
  if (preferredUuid) {
    const exact = chars.find((ch) => ch.uuid?.toLowerCase() === preferredUuid && isWritable(ch));
    if (exact) return exact;
  }
  return chars.find((ch) => ch.properties.writeWithoutResponse) ?? chars.find((ch) => ch.properties.write);
}

async function findWritable(server: BTServer): Promise<BTCharacteristic> {
  const services = await server.getPrimaryServices();
  const byUuid = new Map<string, BTService>();
  for (const svc of services) {
    const id = svc.uuid?.toLowerCase();
    if (id) byUuid.set(id, svc);
  }

  let fallbackKnown: BTCharacteristic | undefined;
  for (const svcUuid of PRINTER_SERVICES) {
    const svc = byUuid.get(svcUuid);
    if (!svc) continue;
    const chars = await svc.getCharacteristics().catch(() => [] as BTCharacteristic[]);
    const preferredUuid = PREFERRED_WRITE_CHARS[svcUuid];
    if (preferredUuid) {
      const exact = chars.find((ch) => ch.uuid?.toLowerCase() === preferredUuid && isWritable(ch));
      if (exact) return exact;
    }
    if (!fallbackKnown) fallbackKnown = pickWritableChar(chars);
  }
  if (fallbackKnown) return fallbackKnown;

  for (const svc of services) {
    const id = svc.uuid?.toLowerCase() ?? "";
    if (IGNORED_SERVICES.has(id)) continue;
    const chars = await svc.getCharacteristics().catch(() => [] as BTCharacteristic[]);
    const c = pickWritableChar(chars);
    if (c) return c;
  }
  throw new Error("This device doesn't look like a printer. Choose your thermal printer.");
}

async function connectTo(d: BTDevice): Promise<void> {
  setStatus("connecting");
  if (!d.gatt) throw new Error("This device can't be used as a printer.");
  try {
    const server = d.gatt.connected ? d.gatt : await withTimeout(d.gatt.connect(), 5000);
    writer = await withTimeout(findWritable(server), 5000);
  } catch (e) {
    try {
      d.gatt.disconnect?.();
    } catch {
      /* ignore */
    }
    writer = null;
    throw e;
  }
  if (device !== d) {
    d.addEventListener("gattserverdisconnected", () => {
      writer = null;
      setStatus(getSavedPrinter() ? "disconnected" : "not-paired");
      scheduleAutoReconnect();
    });
  }
  device = d;
  const printerName = d.name || "Thermal printer";
  savePrinter({ id: d.id, name: printerName });
  setStatus("connected");
  sendLockSignal("claim", printerName, d.id);
}

/** Reconnect to the remembered printer without opening the picker. Returns false if a picker is needed. */
let reconnecting: Promise<boolean> | null = null;
/** Reconnect the remembered printer. Concurrent calls share one attempt. */
export function reconnectSavedPrinter(): Promise<boolean> {
  if (device?.gatt?.connected && writer) return Promise.resolve(true);
  if (!reconnecting) reconnecting = doReconnect().finally(() => (reconnecting = null));
  return reconnecting;
}

async function doReconnect(): Promise<boolean> {
  const n = nav();
  const saved = getSavedPrinter();
  refreshBlockedPrinters();
  if (!n || !saved) return false;
  if (device?.gatt?.connected && writer) return true;
  try {
    let d: BTDevice | undefined = device && device.id === saved.id ? device : undefined;
    if (!d && n.bluetooth.getDevices) {
      d = (await n.bluetooth.getDevices()).find((x) => x.id === saved.id);
    }
    if (!d) return false;
    await connectTo(d);
    return true;
  } catch {
    await refreshPrinterStatus();
    return false;
  }
}

/**
 * Printer dropped the link (went to sleep, phone screen off, out of range…).
 * Try to get it back on our own a few times so the next bill prints instantly.
 */
let autoTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleAutoReconnect(attempt = 0) {
  if (autoTimer || attempt > 3 || !getSavedPrinter()) return;
  const delays = [800, 2500, 6000, 15000];
  autoTimer = setTimeout(async () => {
    autoTimer = null;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return; // BillingScreen reconnects when the app comes back
    if (!(await reconnectSavedPrinter())) scheduleAutoReconnect(attempt + 1);
  }, delays[attempt]);
}

async function requestPrinterDevice(bluetooth: BTNavigator["bluetooth"], showAll: boolean): Promise<BTDevice> {
  if (showAll) {
    return bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: PRINTER_SERVICES });
  }
  const baseOpts = {
    filters: [
      ...PRINTER_SERVICES.map((s) => ({ services: [s] })),
      ...PRINTER_NAME_PREFIXES.map((p) => ({ namePrefix: p })),
    ],
    optionalServices: PRINTER_SERVICES,
  };
  if (cachedBlockedNames.length === 0) {
    return bluetooth.requestDevice(baseOpts);
  }
  try {
    return await bluetooth.requestDevice({
      ...baseOpts,
      exclusionFilters: cachedBlockedNames.map((name) => ({ name })),
    });
  } catch (e) {
    // Older browsers that don't support exclusionFilters throw TypeError; fall back to standard filter + post-pick check.
    if (e instanceof TypeError) return bluetooth.requestDevice(baseOpts);
    throw e;
  }
}

/**
 * Opens the browser's device picker (must be called from a tap/click).
 * `showAll` lists every nearby device in case the printer uses an unusual name.
 */
export async function choosePrinter(showAll = false): Promise<PairedBluetoothDevice> {
  const n = nav();
  if (!n) throw new Error("Bluetooth printing needs Google Chrome on Android, Windows, Mac or ChromeOS.");
  try {
    const d = await requestPrinterDevice(n.bluetooth, showAll);
    if (d.name && !(await verifyPrinterLock(d.name, d.id))) {
      try {
        d.gatt?.disconnect?.();
      } catch {
        /* ignore */
      }
      refreshBlockedPrinters();
      toast.error(LOCKED_MSG);
      throw new Error(LOCKED_MSG);
    }
    await connectTo(d);
    // Was on "Save only"? A printer is here now, so bills print again.
    resumePrintingAfterConnect();
    return getSavedPrinter()!;
  } catch (e) {
    await refreshPrinterStatus();
    throw e;
  }
}

export function forgetPrinter() {
  savePrinter(null);
  device = null;
  writer = null;
  setStatus(isBluetoothSupported() ? "not-paired" : "unsupported");
}

/** Rejects if a Bluetooth write hangs (Android otherwise waits ~30 s on a dead link). */
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("PRINTER_TIMEOUT")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** Drop a half-dead connection so the next attempt starts clean. */
function resetConnection() {
  try {
    device?.gatt?.disconnect?.();
  } catch {
    /* ignore */
  }
  writer = null;
}

/* ---------- Fast printing (ON by default, per phone + printer) ----------
 * Normal: 20-byte Bluetooth packets — works on every printer, but a Tamil / Telugu bill
 * (sent as a picture) took 10-20 s. Fast: 180-byte packets — about 8x quicker, so most
 * bills print in 1-2 s. Fast is now ON for everyone. If a printer refuses big packets,
 * Billo remembers that printer as "slow" and uses Normal for it only (other printers
 * stay fast). The owner can still switch it off in Settings.
 */
const FAST_KEY = "billo-print-fast"; // "0" = owner turned it off; anything else = on
const SLOW_PREFIX = "billo-print-slow:"; // printers that failed with big packets
function printerKey(): string | null {
  const id = device?.id ?? getSavedPrinter()?.id ?? null;
  return id ? SLOW_PREFIX + id : null;
}
export function getFastPrint(): boolean {
  try {
    if (localStorage.getItem(FAST_KEY) === "0") return false;
    const k = printerKey();
    return !(k && localStorage.getItem(k) === "1");
  } catch {
    return false;
  }
}
export function setFastPrint(on: boolean) {
  try {
    const k = printerKey();
    if (on) {
      localStorage.setItem(FAST_KEY, "1");
      if (k) localStorage.removeItem(k);
    } else localStorage.setItem(FAST_KEY, "0");
  } catch {
    /* ignore */
  }
}
/** This printer didn't take big packets: use Normal for it from now on. */
function markPrinterSlow() {
  try {
    const k = printerKey();
    if (k) localStorage.setItem(k, "1");
    else localStorage.setItem(FAST_KEY, "0");
  } catch {
    /* ignore */
  }
}

/* ---------- Picture printing (per phone + printer) ----------
 * Some cheap mini / "2in1" printers have no built-in letters: English text comes out blank and
 * only the divider lines print. Picture printing draws every line as a picture instead.
 * Default: ON for printers named "2in1" (known to need it), OFF for the rest. The owner can switch it.
 */
const PICTURE_PREFIX = "billo-print-picture:"; // "1" on, "0" off
function printerName(): string {
  return device?.name ?? getSavedPrinter()?.name ?? "";
}
export function getPicturePrint(): boolean {
  try {
    const id = device?.id ?? getSavedPrinter()?.id ?? "any";
    const v = localStorage.getItem(PICTURE_PREFIX + id);
    if (v === "1") return true;
    if (v === "0") return false;
    return /2\s*in\s*1/i.test(printerName());
  } catch {
    return false;
  }
}
export function setPicturePrint(on: boolean) {
  try {
    const id = device?.id ?? getSavedPrinter()?.id ?? "any";
    localStorage.setItem(PICTURE_PREFIX + id, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

async function sendBytes(bytes: Uint8Array): Promise<void> {
  if (!(device?.gatt?.connected && writer)) {
    const ok = await withTimeout(reconnectSavedPrinter(), 5500).catch(() => false);
    if (!ok) throw new Error("Printer not connected. Switch it on and keep it near the phone.");
  }
  const w = writer!;
  const fast = getFastPrint();
  // Normal: 20 bytes is the guaranteed BLE ATT payload (MTU 23 - 3), 5 packets (100B) per burst.
  // Fast: 180 bytes fits the common 185 MTU that Android negotiates with most printer modules.
  const CHUNK = fast ? 180 : 20;
  const totalChunks = Math.ceil(bytes.length / CHUNK);
  try {
    for (let idx = 0; idx < totalChunks; idx++) {
      const part = bytes.slice(idx * CHUNK, (idx + 1) * CHUNK);
      if (w.properties.writeWithoutResponse && w.writeValueWithoutResponse) {
        await withTimeout(w.writeValueWithoutResponse(part), 2500);
        if (fast) {
          // ~720 bytes per burst, a longer breath every ~7 KB so the printer's buffer never overflows.
          if (idx % 40 === 39) await new Promise((r) => setTimeout(r, 40));
          else if (idx % 4 === 3) await new Promise((r) => setTimeout(r, 8));
        } else if (idx % 100 === 99) await new Promise((r) => setTimeout(r, 45));
        else if (idx % 5 === 4) await new Promise((r) => setTimeout(r, 10));
      } else if (w.writeValueWithResponse) {
        await withTimeout(w.writeValueWithResponse(part), 2500);
      } else {
        await withTimeout(w.writeValue(part), 2500);
      }
    }
  } catch (e) {
    // This printer didn't take big packets → Normal for this printer; writeToPrinter retries once.
    if (fast) markPrinterSlow();
    throw e;
  }
}

/**
 * Sends raw bytes to the printer in small BLE-sized chunks.
 * - One bill at a time (a queue) — two bills never mix their bytes, even on fast taps.
 * - If the link is stuck, we drop it, reconnect and send the bill once more (no 30 s wait).
 */
let printQueue: Promise<unknown> = Promise.resolve();
/** Tells Billo support about failed or slow prints (never blocks printing; ignored offline). */
function reportPrint(ok: boolean, ms: number, retried: boolean, error?: string) {
  if (ok && ms < 8000 && !retried) return;
  try {
    const body = JSON.stringify({ ok, ms: Math.round(ms), retried, error: error?.slice(0, 200), deviceName: device?.name ?? getSavedPrinter()?.name ?? null, bytes: lastBytes, fast: getFastPrint() });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/track/print", new Blob([body], { type: "application/json" }));
    else fetch("/api/track/print", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {
    /* ignore */
  }
}
let lastBytes = 0;

export function writeToPrinter(bytes: Uint8Array): Promise<void> {
  const job = printQueue.then(async () => {
    const t0 = performance.now();
    lastBytes = bytes.length;
    const saved = getSavedPrinter();
    const lockName = device?.name ?? saved?.name;
    const lockId = device?.id ?? saved?.id;
    sendLockSignal("lock", lockName, lockId);
    try {
      await sendBytes(bytes);
      reportPrint(true, performance.now() - t0, false);
    } catch (e) {
      resetConnection();
      await new Promise((r) => setTimeout(r, 150));
      try {
        await sendBytes(bytes);
        reportPrint(true, performance.now() - t0, true, e instanceof Error ? e.message : String(e));
      } catch {
        resetConnection();
        await refreshPrinterStatus();
        reportPrint(false, performance.now() - t0, true, e instanceof Error ? e.message : String(e));
        throw e instanceof Error && e.message !== "PRINTER_TIMEOUT"
          ? e
          : new Error("Printer is not responding. Switch it off and on, then tap Print again.");
      }
    } finally {
      sendLockSignal("release", lockName, lockId);
    }
  });
  printQueue = job.catch(() => undefined);
  return job;
}

/**
 * Kept for Settings: pick + connect a printer and also store it on the
 * business's default printer record.
 */
export async function pairBluetoothPrinter(): Promise<PairedBluetoothDevice> {
  const info = await choosePrinter();
  await fetch("/api/printers/default", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "THERMAL_58MM", bluetoothDeviceId: info.id, bluetoothDeviceName: info.name }),
  }).catch(() => undefined);
  return info;
}
