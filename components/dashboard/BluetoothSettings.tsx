"use client";

import { useEffect, useState } from "react";
import { Bluetooth, BluetoothConnected, Image as ImageIcon, Printer, Zap, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { isBluetoothSupported, isIOS, BLUEFY_URL, pairBluetoothPrinter, getFastPrint, setFastPrint, getPicturePrint, setPicturePrint, reconnectSavedPrinter, choosePrinter, type PairedBluetoothDevice } from "@/lib/printing/bluetoothPairing";
import { getPrinterAdapter } from "@/lib/printing/getPrinterAdapter";
import { getCachedBillFormat, loadBillFormat } from "@/lib/printing/billFormat";
import { SAMPLE_RECEIPT } from "@/components/pos/ReceiptPreview";
import { Toggle } from "@/components/ui/Toggle";
import { toast } from "@/stores/toastStore";
import { useT } from "@/lib/i18n/LanguageProvider";
import { useTr } from "@/lib/i18n/useTr";

export function BluetoothSettings({
  initialDeviceId,
  initialDeviceName,
}: {
  initialDeviceId: string | null;
  initialDeviceName: string | null;
}) {
  const tr = useTr();
  const t = useT();
  const [device, setDevice] = useState<PairedBluetoothDevice | null>(
    initialDeviceId && initialDeviceName ? { id: initialDeviceId, name: initialDeviceName } : null
  );
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const supported = isBluetoothSupported();

  // Fast printing is saved on THIS phone (each phone + printer pair can behave differently).
  const [fast, setFast] = useState(false);
  const [picture, setPicture] = useState(false);
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      setFast(getFastPrint());
      setPicture(getPicturePrint());
    }, 0);
    return () => window.clearTimeout(t);
  }, [device]);
  function togglePicture(on: boolean) {
    setPicturePrint(on);
    setPicture(on);
  }
  function toggleFast(on: boolean) {
    setFastPrint(on);
    setFast(on);
  }
  async function testBill() {
    setTesting(true);
    try {
      await loadBillFormat(); // print in the shop's own format and language
      if (!(await reconnectSavedPrinter())) await choosePrinter();
      const t0 = performance.now();
      const f = getCachedBillFormat();
      await getPrinterAdapter(f.paper === "80" ? "THERMAL_80MM" : "THERMAL_58MM").print({ ...SAMPLE_RECEIPT, copyLabel: "TEST PRINT" });
      const secs = ((performance.now() - t0) / 1000).toFixed(1);
      setFast(getFastPrint()); // turns itself off if the printer refused big packets
      toast.success(tr("Test bill printed in {s} seconds", { s: secs }));
    } catch (e) {
      setFast(getFastPrint());
      const err = e as { name?: string; message?: string };
      if (err.name !== "NotFoundError") toast.error(tr(err.message || "Couldn't print."));
    } finally {
      setTesting(false);
    }
  }

  async function handlePair() {
    setError(null);
    setConnecting(true);
    try {
      const info = await pairBluetoothPrinter();
      setDevice(info);
    } catch (e) {
      const err = e as { name?: string; message?: string };
      if (err.name !== "NotFoundError") {
        setError(tr(err.message || "Could not open the Bluetooth device picker."));
      }
    } finally {
      setConnecting(false);
    }
  }

  async function handleForget() {
    setDevice(null);
    await fetch("/api/printers/default", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bluetoothDeviceId: null, bluetoothDeviceName: null, type: "BROWSER" }),
    });
  }

  if (!supported && isIOS()) {
    return (
      <div className="rounded-xl border border-border bg-paper p-4">
        <p className="text-sm font-semibold text-ink">{tr("On iPhone, use the Bluefy app to print")}</p>
        <p className="mt-1 text-sm text-muted">
          {tr("Apple blocks Bluetooth printers in Safari and Chrome on iPhone. Install the free Bluefy app, open getbillo.in in it and log in — then connect your printer here.")}
        </p>
        <a href={BLUEFY_URL} target="_blank" rel="noopener" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white">
          {tr("Get Bluefy (free)")}
        </a>
      </div>
    );
  }

  if (!supported) {
    return (
      <div className="border border-border bg-paper p-4">
        <p className="text-sm font-semibold text-ink">{t("printer.notSupported")}</p>
        <p className="mt-1 text-sm text-muted">{t("printer.notSupportedHint")}</p>
      </div>
    );
  }

  return (
    <div>
      {device ? (
        <div className="flex items-center justify-between border border-success bg-success-soft p-3 rounded-xl">
          <div className="flex items-center gap-2">
            <BluetoothConnected className="h-5 w-5 text-success shrink-0" />
            <div>
              <p className="text-sm font-bold text-ink">{device.name}</p>
              <p className="text-sm text-muted">{t("settings.pairedDevice")}</p>
            </div>
          </div>
          <button
            onClick={handleForget}
            className="touch-target flex items-center gap-1 px-2 text-sm font-semibold text-danger"
          >
            <X className="h-4 w-4" /> {t("settings.forget")}
          </button>
        </div>
      ) : (
        <Button variant="secondary" onClick={handlePair} disabled={connecting}>
          <span className="inline-flex items-center gap-2">
            <Bluetooth className="h-4 w-4" />
            {connecting ? t("printer.openingPicker") : t("settings.pairDevice")}
          </span>
        </Button>
      )}
      {error && <p className="mt-2 text-sm font-medium text-danger">{error}</p>}

      {device && (
        <div className="mt-3 rounded-xl border border-border bg-surface p-3">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <Zap className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink">{tr("Fast printing")}</p>
              <p className="text-sm text-muted">
                {tr("Prints bills up to 5x faster (best for Tamil, Telugu, Hindi bills). Turn it on and print a test bill. If the bill comes out broken or with strange marks, turn it off.")}
              </p>
            </div>
            <Toggle checked={fast} onChange={toggleFast} label={tr("Fast printing")} />
          </div>
          <div className="mt-3 flex items-start gap-3 border-t border-border pt-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <ImageIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink">{tr("Picture printing")}</p>
              <p className="text-sm text-muted">
                {tr("Turn this on if your bill prints only dotted lines or comes out blank. Needed for some mini / 2in1 printers.")}
              </p>
            </div>
            <Toggle checked={picture} onChange={togglePicture} label={tr("Picture printing")} />
          </div>
          <Button variant="secondary" className="mt-3 w-full" onClick={testBill} disabled={testing}>
            <span className="inline-flex items-center gap-2">
              <Printer className="h-4 w-4" />
              {testing ? tr("Printing…") : tr("Print a test bill")}
            </span>
          </Button>
        </div>
      )}
    </div>
  );
}
