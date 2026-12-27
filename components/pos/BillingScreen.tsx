"use client";

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { ChefHat, PauseCircle, ChevronUp, Plus, ChevronLeft, Star, Check, MessageCircle, Image as ImageIcon, LayoutGrid, Printer } from "lucide-react";
import { PrinterNudgeButton } from "@/components/printing/ConnectPrinterPrompt";
import { loadPosView, savePosView, type PosView } from "@/lib/pos/tileLook";
import { ShareBillSheet } from "@/components/pos/ShareBillSheet";
import { PosActionsProvider } from "./posActions";
import { ItemSheet, SizePicker, OtherAmountSheet, type OtherItem } from "./QuickSheets";
import { FirstBillChoice, firstChoiceDone } from "./FirstBillChoice";
import { getCachedSoldOut, loadSoldOut, setSoldOut as saveSoldOut } from "@/lib/pos/soldOut";
import { getOpenItem } from "@/lib/pos/quickBill";
import { useStalls } from "@/lib/stalls/client";
import { PayButton } from "./PayButton";
import { CategoryTabs, TOP_TAB } from "./CategoryTabs";
import { TopItemsGrid } from "./TopItemsGrid";
import { getCachedTopItems, hasTopItems, loadTopItems, type TopItems } from "@/lib/pos/topItems";
import { getCachedGridLook, loadGridLook, type GridLook } from "@/lib/pos/gridLook";
import { ProductGrid } from "./ProductGrid";
import { ProductSearch } from "./ProductSearch";
import { CartPanel } from "./CartPanel";
import { PaymentSheet } from "./PaymentSheet";
import { HeldBillsSheet } from "./HeldBillsSheet";
import { TableSheet } from "./TableSheet";
import { ReceiptModal } from "./ReceiptModal";
import { ConnectionStatus } from "./ConnectionStatus";
import { useCartStore, cartItemsPayload, type CartProduct } from "@/stores/cartStore";
import { useCatalogStore } from "@/stores/catalogStore";
import { formatINR } from "@/lib/utils";
import { submitBill } from "@/lib/billing/submitBill";
import { cartTotals, loadTaxSettings } from "@/lib/billing/clientTotals";
import type { BillTotals } from "@/lib/billing/calculateTotals";
import { nextOfflineToken, recordServerToken } from "@/lib/offline/localToken";
import type { CheckoutSuccess } from "./PaymentSheet";
import { toast, useToastStore } from "@/stores/toastStore";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { ReceiptData } from "@/lib/printing/types";
import { reconnectSavedPrinter } from "@/lib/printing/bluetoothPairing";
import { AddProductsNudge } from "@/components/dashboard/AddProductsNudge";
import { loadBillFormat, getCachedBillFormat } from "@/lib/printing/billFormat";
import { Spinner } from "@/components/ui/Spinner";
import { useTr } from "@/lib/i18n/useTr";

interface Props {
  businessName: string;
  cashierName: string;
  /** Kitchen screen on → "Send to Kitchen" (eat first, pay later). Off → billing exactly as before. */
  kitchenEnabled?: boolean;
}

/** Picked customer's mobile (for WhatsApp bills). */
function customerPhoneFor(customerId: string | null | undefined): string | undefined {
  if (!customerId) return undefined;
  return useCatalogStore.getState().customers.find((c) => c.id === customerId)?.phone ?? undefined;
}

export function BillingScreen({ businessName, cashierName, kitchenEnabled = false }: Props) {
  const tr = useTr();
  const products = useCatalogStore((s) => s.products);
  const categories = useCatalogStore((s) => s.categories);
  // Stalls: stall tabs before the categories, a stall tag on each tile, and the split on the cart bar.
  const stallsCfg = useStalls();
  const stallsOn = stallsCfg.enabled && stallsCfg.stalls.length > 0;
  /** A product's stall: its own (Add / Edit product), else its category's. */
  const stallIdOf = useCallback(
    (p: CartProduct): string | null => p.stallId ?? (p.categoryId ? stallsCfg.categoryStall[p.categoryId] ?? null : null),
    [stallsCfg]
  );
  const visibleCategories = useMemo(() => {
    if (products.length === 0) return [];
    const used = new Set(products.map((p) => p.categoryId).filter((id): id is string => Boolean(id)));
    return categories.filter((c) => used.has(c.id));
  }, [categories, products]);
  const tabs = useMemo(
    () => (stallsOn ? [...stallsCfg.stalls.map((s) => ({ id: "stall:" + s.id, name: s.name, color: s.color })), ...visibleCategories] : visibleCategories),
    [stallsOn, stallsCfg, visibleCategories]
  );
  // Photo view (pictures, 6 per screen) or compact view (12 per screen); saved on this device.
  const [posView, setPosView] = useState<PosView>("photo");
  useEffect(() => {
    const t = window.setTimeout(() => setPosView(loadPosView()), 0);
    return () => window.clearTimeout(t);
  }, []);
  // "Save only" shop just connected a printer → tell them bills print again.
  useEffect(() => {
    const on = () => toast.success(tr("Printer connected. Bills will print automatically now."));
    window.addEventListener("billo:printing-on", on);
    return () => window.removeEventListener("billo:printing-on", on);
  }, [tr]);
  const changeView = (v: PosView) => {
    setPosView(v);
    savePosView(v);
  };
  const loadingProducts = useCatalogStore((s) => s.loadingProducts);
  const ensurePosCatalog = useCatalogStore((s) => s.ensurePosCatalog);
  const seedPosCatalog = useCatalogStore((s) => s.seedPosCatalog);

  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  // One-time tip (once per phone, ever): Sold out / options open with a long-press.
  // The "shown" note survives logout and outlet switch (ONE_TIME_KEYS in lib/auth/deviceData).
  useEffect(() => {
    if (products.length === 0 || useCartStore.getState().lines.length > 0) return;
    try {
      if (localStorage.getItem("billo-longpress-tip")) return;
    } catch {
      return;
    }
    const tipText = tr("Tip: press and hold an item for Sold out and more options");
    // Mark it "shown" only when it really shows (if the screen re-renders first, it isn't lost).
    const t = window.setTimeout(() => {
      try {
        if (localStorage.getItem("billo-longpress-tip")) return;
        localStorage.setItem("billo-longpress-tip", "1");
      } catch {
        return;
      }
      toast.info(tipText);
    }, 1200);
    // Close the tip as soon as the first item goes into the bill, so it never covers the cart bar.
    const unsub = useCartStore.subscribe((st) => {
      if (st.lines.length === 0) return;
      const ts = useToastStore.getState();
      ts.toasts.filter((x) => x.message === tipText).forEach((x) => ts.dismiss(x.id));
      unsub();
    });
    return () => {
      window.clearTimeout(t);
      unsub();
    };
  }, [products.length, tr]);
  // Owner-picked top items (cached for instant display, refreshed in the background).
  const [topItems, setTopItems] = useState<TopItems | null>(null);
  // Grid view tile look (shop setting) — cached on the phone, refreshed from the server.
  const [gridLook, setGridLook] = useState<GridLook>("letters");
  useEffect(() => {
    const t = window.setTimeout(() => setGridLook(getCachedGridLook()), 0);
    void loadGridLook().then(setGridLook);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    const cached = getCachedTopItems();
    setTopItems(cached);
    if (hasTopItems(cached)) setActiveCategory(TOP_TAB);
    void loadTopItems().then((fresh) => {
      setTopItems(fresh);
      setActiveCategory((cur) => (hasTopItems(fresh) ? (cur === null ? TOP_TAB : cur) : cur === TOP_TAB ? null : cur));
    });
  }, []);
  const [query, setQuery] = useState("");
  const [cartOpenMobile, setCartOpenMobile] = useState(false);
  // Blocks a second Hold while one is still saving (the double/triple-save bug).
  const holdingRef = useRef(false);
  const quickLock = useRef(false);
  // How many bills are parked (shown on the top-right "Held" button).
  const [heldCount, setHeldCount] = useState(0);
  const refreshHeldCount = () => {
    fetch("/api/held-bills", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setHeldCount(Array.isArray(d.heldBills) ? d.heldBills.length : 0))
      .catch(() => {});
  };
  useEffect(() => {
    refreshHeldCount();
  }, []);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [kitchenBusy, setKitchenBusy] = useState(false);
  const kitchenLock = useRef(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const [receipt, setReceipt] = useState<{ data: ReceiptData; offline: boolean } | null>(null);
  // "Save only" bills (no printer): a small bar with "Send on WhatsApp".
  const [savedBar, setSavedBar] = useState<ReceiptData | null>(null);
  const [shareBill, setShareBill] = useState<ReceiptData | null>(null);
  const savedTimer = useRef<number | undefined>(undefined);
  const showSaved = (data: ReceiptData) => {
    window.clearTimeout(savedTimer.current);
    setSavedBar(data);
    savedTimer.current = window.setTimeout(() => setSavedBar(null), 6000);
  };
  // The "Bill saved" bar sits where the cart bar lives — the first item of the next bill brings the cart bar back.
  useEffect(() => {
    if (!savedBar) return;
    return useCartStore.subscribe((st) => {
      if (st.lines.length > 0) {
        window.clearTimeout(savedTimer.current);
        setSavedBar(null);
      }
    });
  }, [savedBar]);
  /** The shop's very first bill: ask once "Save only or Connect printer?" (bill is already saved). */
  const [firstChoice, setFirstChoice] = useState<{ data: ReceiptData; offline: boolean } | null>(null);
  const isFirstBill = (inv: unknown) => Boolean((inv as { firstBill?: boolean } | undefined)?.firstBill) && !firstChoiceDone();
  const [quickPrinting, setQuickPrinting] = useState(false);
  // Fast billing extras
  const [soldOutIds, setSoldOutIds] = useState<string[]>([]);
  const [itemSheet, setItemSheet] = useState<CartProduct | null>(null);
  const [sizeSheet, setSizeSheet] = useState<{ group: string; members: CartProduct[] } | null>(null);
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherBusy, setOtherBusy] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSoldOutIds(getCachedSoldOut().ids);
    }, 0);
    const refresh = () => void loadSoldOut().then((s) => setSoldOutIds(s.ids));
    refresh();
    // Other cashiers' "sold out" taps: every 3 min while Billo is on screen (was every 1 min, even
    // in the background), plus right away when the cashier comes back to Billo.
    const id = window.setInterval(() => document.visibilityState === "visible" && refresh(), 180_000);
    const onShow = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, []);
  const soldOutSet = useMemo(() => new Set(soldOutIds), [soldOutIds]);
  const posActions = useMemo(
    () => ({
      soldOut: soldOutSet,
      openItem: (p: CartProduct) => setItemSheet(p),
      pickSize: (group: string, members: CartProduct[]) => setSizeSheet({ group, members }),
      stallOf: (p: CartProduct) => (stallsOn ? stallsCfg.stalls.find((s) => s.id === stallIdOf(p)) ?? null : null),
      view: posView,
      gridLook,
    }),
    [soldOutSet, stallsOn, stallsCfg, stallIdOf, posView, gridLook]
  );
  async function addOther({ amount, name, stallId }: OtherItem) {
    setOtherBusy(true);
    try {
      const item = await getOpenItem();
      useCartStore.getState().addOpenAmount(item, amount, { name, stallId });
      setOtherOpen(false);
    } catch (e) {
      toast.error(tr((e as Error).message));
    } finally {
      setOtherBusy(false);
    }
  }
  const [hydrated, setHydrated] = useState(false);
  const t = useT();

  const lines = useCartStore((s) => s.lines);
  const cartBillDiscount = useCartStore((s) => s.billDiscount);
  const orderType = useCartStore((s) => s.orderType);
  const addProduct = useCartStore((s) => s.addProduct);

  useEffect(() => {
    if (useCatalogStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return useCatalogStore.persist.onFinishHydration(() => setHydrated(true));
  }, []);

  // Keep the Bluetooth printer connected while billing, so "Print" doesn't wait for a reconnect.
  useEffect(() => {
    void reconnectSavedPrinter();
    const id = window.setInterval(() => void reconnectSavedPrinter(), 20_000);
    const onVis = () => document.visibilityState === "visible" && void reconnectSavedPrinter();
    document.addEventListener("visibilitychange", onVis);
    void loadBillFormat(); // cache the latest bill format before the first print
    void loadTaxSettings(); // cache GST settings so totals are exact even offline
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    void ensurePosCatalog();
  }, [hydrated, ensurePosCatalog]);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Top items: with stalls, each stall has its own fast-selling list (switch with the chips above the cards).
  const [topStall, setTopStall] = useState<string | null>(null);
  useEffect(() => {
    try {
      const v = localStorage.getItem("billo-top-stall");
      if (v !== null) window.setTimeout(() => setTopStall(v), 0);
    } catch {
      /* ignore */
    }
  }, []);
  const pickTopStall = (id: string) => {
    setTopStall(id);
    try {
      localStorage.setItem("billo-top-stall", id);
    } catch {
      /* ignore */
    }
  };
  /** Lists to choose from on the Top tab: "" = whole shop, else a stall id. Only lists that have items. */
  const topLists = useMemo(() => {
    if (!topItems) return [];
    const lists: { id: string; name: string; color: string | null; ids: string[] }[] = [];
    if (topItems.productIds.length) lists.push({ id: "", name: tr("All"), color: null, ids: topItems.productIds });
    if (stallsOn) for (const st of stallsCfg.stalls) {
      const ids = topItems.byStall?.[st.id] ?? [];
      if (ids.length) lists.push({ id: st.id, name: st.name, color: st.color, ids });
    }
    return lists;
  }, [topItems, stallsOn, stallsCfg, tr]);
  const currentTop = topLists.find((l) => l.id === topStall) ?? topLists.find((l) => l.id !== "") ?? topLists[0] ?? null;

  const topProducts = useMemo(() => {
    if (!topItems || !currentTop) return [];
    return currentTop.ids
      .map((id) => productsById.get(id))
      .filter((p): p is CartProduct => !!p)
      .slice(0, topItems.count);
  }, [productsById, topItems, currentTop]);

  const stallSplit = useMemo(() => {
    if (!stallsOn) return [];
    const m = new Map<string, { name: string; amount: number }>();
    for (const l of lines) {
      const sid = stallIdOf(l.product) ?? "";
      const st = stallsCfg.stalls.find((s) => s.id === sid);
      const key = st?.id ?? "";
      const x = m.get(key) ?? { name: st?.name ?? tr("Other"), amount: 0 };
      x.amount += l.product.sellingPrice * l.quantity;
      m.set(key, x);
    }
    return [...m.values()];
  }, [lines, stallsOn, stallsCfg, tr, stallIdOf]);

  const filtered = useMemo(() => {
    let list = products;
    if (activeCategory?.startsWith("stall:")) {
      const sid = activeCategory.slice(6);
      list = list.filter((p) => stallIdOf(p) === sid);
    } else if (activeCategory && activeCategory !== TOP_TAB) {
      list = list.filter((p) => p.categoryId === activeCategory);
    }
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q));
    }
    return list;
  }, [products, activeCategory, query, stallIdOf]);

  async function handleSearch(q: string) {
    setQuery(q);
    if (!q) {
      void ensurePosCatalog({ force: true });
      return;
    }
    // Offline: the list is already filtered on the phone from the saved products.
    const res = await fetch(`/api/products?q=${encodeURIComponent(q)}`).catch(() => null);
    if (res?.ok) {
      const body = await res.json();
      const mapped: CartProduct[] = body.products.map(
        (p: {
          id: string;
          name: string;
          sellingPrice: number;
          gstPercent: number;
          unit: string;
          currentStock: number;
          trackInventory: boolean;
          imageUrl: string | null;
          categoryId?: string | null;
          alias?: string | null;
          sizeGroup?: string | null;
          sizeLabel?: string | null;
          stallId?: string | null;
        }) => ({
          id: p.id,
          name: p.name,
          sellingPrice: Number(p.sellingPrice),
          gstPercent: Number(p.gstPercent),
          unit: p.unit,
          currentStock: Number(p.currentStock),
          trackInventory: p.trackInventory,
          categoryId: p.categoryId ?? null,
          alias: p.alias ?? null,
          imageUrl: p.imageUrl,
          sizeGroup: p.sizeGroup ?? null,
          sizeLabel: p.sizeLabel ?? null,
          stallId: p.stallId ?? null,
        })
      );
      // Merge search hits into the persisted catalog so images/names stick around.
      const map = new Map(products.map((p) => [p.id, p]));
      for (const p of mapped) map.set(p.id, p);
      seedPosCatalog(Array.from(map.values()), categories);
    }
  }

  function handleBarcodeEnter(code: string) {
    const match =
      products.find((p) => p.id === code) ??
      products.find((p) => p.name.toLowerCase() === code.toLowerCase());
    if (match) addProduct(match);
  }

  /**
   * Printed bill data. Online: the server's invoice. Offline: totals worked out on the phone
   * (same maths as the server), a temporary bill number and the next token on this phone.
   */
  function buildReceiptData(
    invoice: unknown,
    offline?: { clientId?: string; totals?: BillTotals; payments?: { method: string; amount: number }[] }
  ): ReceiptData {
    const inv = invoice as
      | {
          invoiceNumber?: string;
          grandTotal?: number;
          subtotal?: number;
          discountTotal?: number;
          cgstTotal?: number;
          sgstTotal?: number;
          igstTotal?: number;
          tokenNumber?: number;
          payments?: { method: string; amount: number }[];
          id?: string;
        }
      | undefined;
    const local = offline?.totals ?? cartTotals(lines, useCartStore.getState().billDiscount);
    if (inv?.tokenNumber) recordServerToken(inv.tokenNumber);

    return {
      businessName,
      invoiceNumber: inv?.invoiceNumber ?? `OFF-${(offline?.clientId ?? "").slice(0, 6).toUpperCase() || "PENDING"}`,
      // Table bill (eat first, pay later): served at the table, so no token on the bill.
      tokenNumber: useCartStore.getState().table ? undefined : inv ? inv.tokenNumber : nextOfflineToken(),
      copyLabel: inv ? undefined : "OFFLINE",
      createdAt: new Date().toLocaleString("en-IN"),
      cashierName,
      orderType,
      lines: lines.map((l) => ({
        name: l.product.name,
        localName: l.product.alias ?? null,
        qty: l.quantity,
        unitPrice: l.product.sellingPrice,
        total: l.product.sellingPrice * l.quantity,
      })),
      subtotal: Number(inv?.subtotal ?? local.subtotal),
      discountTotal: Number(inv?.discountTotal ?? local.discountTotal),
      cgstTotal: Number(inv?.cgstTotal ?? local.cgstTotal),
      sgstTotal: Number(inv?.sgstTotal ?? local.sgstTotal),
      igstTotal: Number(inv?.igstTotal ?? local.igstTotal),
      grandTotal: Number(inv?.grandTotal ?? local.grandTotal),
      payments: (inv?.payments ?? offline?.payments ?? []).map((p) => ({ method: p.method, amount: Number(p.amount) })),
      invoiceId: inv?.id,
      customerPhone: useCartStore.getState().customerPhone ?? customerPhoneFor(useCartStore.getState().customerId),
    };
  }

  function handleCheckoutSuccess({ invoice, offline, creditOnly, clientId, totals, payments }: CheckoutSuccess) {
    setPaymentOpen(false);
    setCartOpenMobile(false);
    // Don't toast "completed" yet — that only happens after a successful print
    // in ReceiptModal. Offline still needs a heads-up that the sale was queued.
    if (offline) toast.info(t("toast.savedOffline"));
    // Full-credit bills don't print — the amount just goes on the customer's credit khata.
    const serverPayments = ((invoice as { payments?: { method: string; amount: number }[] } | undefined)?.payments ?? []).filter(
      (p) => Number(p.amount) > 0
    );
    const isUdhaari = creditOnly || (serverPayments.length > 0 && serverPayments.every((p) => p.method === "CREDIT"));
    if (isUdhaari) {
      const total = Number((invoice as { grandTotal?: number } | undefined)?.grandTotal ?? totals?.grandTotal ?? cartTotals(lines, useCartStore.getState().billDiscount).grandTotal);
      toast.success(tr("{amount} added to the customer's credit", { amount: formatINR(total) }));
      void useCatalogStore.getState().ensureCustomers({ force: true });
      const credit = buildReceiptData(invoice, offline ? { clientId, totals, payments } : undefined);
      useCartStore.getState().clear();
      refreshHeldCount(); // a paid held / open bill leaves the Held list
      showSaved(credit); // can still send this bill on WhatsApp
      return;
    }
    const data = buildReceiptData(invoice, offline ? { clientId, totals, payments } : undefined);
    if (!offline && isFirstBill(invoice)) {
      useCartStore.getState().clear();
      refreshHeldCount(); // a paid held / open bill leaves the Held list
      setFirstChoice({ data, offline });
      return;
    }
    if (getCachedBillFormat().printMode === "never") {
      useCartStore.getState().clear();
      refreshHeldCount(); // a paid held / open bill leaves the Held list
      showSaved(data);
      return;
    }
    setReceipt({ data, offline });
  }


  /**
   * One-tap bill: saves with the whole amount on Cash or UPI, then prints (or just saves —
   * "Save" button, or Settings → Bill format → After payment: Don't print).
   */
  async function handleQuickPrint(print = true, method: "CASH" | "UPI" = "CASH") {
    if (getCachedBillFormat().printMode === "never") print = false;
    if (quickLock.current) return; // 2nd/3rd tap on slow internet → ignored (only ONE bill)
    const {
      lines: cartLines,
      orderType: cartOrderType,
      billDiscount,
      heldBillId,
      customerId,
    } = useCartStore.getState();
    if (cartLines.length === 0) return;

    quickLock.current = true;
    setQuickPrinting(true);
    // Exact total incl. GST + bill discount — the server checks payments match it.
    const totals = cartTotals(cartLines, billDiscount);
    const payments = [{ method, amount: totals.grandTotal }];
    const result = await submitBill({
      orderType: cartOrderType,
      items: cartItemsPayload(cartLines),
      billDiscount,
      customerId,
      payments,
      heldBillId,
    }).finally(() => {
      quickLock.current = false;
    });
    setQuickPrinting(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }

    setCartOpenMobile(false);
    if (result.offline) toast.info(t("toast.savedOffline"));
    const data = buildReceiptData(result.invoice, result.offline ? { clientId: result.clientId, totals, payments } : undefined);
    useCartStore.getState().clear();
    refreshHeldCount(); // a paid held / open bill leaves the Held list
    if (!result.offline && isFirstBill(result.invoice)) {
      setFirstChoice({ data, offline: false });
      return;
    }
    if (!print) {
      // Saved without printing — reprint any time from Bills.
      showSaved(data);
      return;
    }
    setReceipt({ data, offline: result.offline });
  }

  // Same maths as the saved bill: item discounts + BILL discount + GST settings.
  const estimatedTotal = cartTotals(lines, cartBillDiscount).grandTotal;
  const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const showBootSpinner = products.length === 0 && (loadingProducts || !hydrated);

  return (
    <div className="flex h-[calc(100dvh-7rem-env(safe-area-inset-bottom))] flex-col md:h-screen">
      <div className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <ProductSearch onSearch={handleSearch} onBarcodeEnter={handleBarcodeEnter} />
        </div>
        <ConnectionStatus />
        <PrinterNudgeButton />
        {lines.length > 0 ? (
          // Cart has items → one tap parks this bill.
          <button
            type="button"
            onClick={() => holdCurrentBill()}
            className="no-select touch-target flex shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3 text-sm font-extrabold text-brand-deep shadow-sm active:scale-95"
            aria-label={tr("Hold this bill")}
          >
            <PauseCircle className="h-4 w-4" />
            Hold
          </button>
        ) : (
          // Empty cart → see / resume held bills.
          <button
            type="button"
            onClick={() => setHeldOpen(true)}
            className="no-select touch-target flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-sm font-bold text-ink-soft transition-colors hover:border-brand/40"
            aria-label={tr("Held bills: {n}", { n: heldCount })}
          >
            <PauseCircle className="h-4 w-4" />
            {t("pos.held")}
            {heldCount > 0 && <span className="rounded-full bg-brand px-1.5 text-xs font-bold text-white tabular">{heldCount}</span>}
          </button>
        )}
        {/* + = add any amount that's not on the menu ("Other") */}
        <button
          type="button"
          onClick={() => setOtherOpen(true)}
          className="no-select touch-target flex shrink-0 items-center justify-center rounded-xl bg-brand text-white shadow-sm active:scale-95"
          style={{ width: 44 }}
          aria-label={tr("Add item (not on menu)")}
          title={tr("Add item (not on menu)")}
        >
          <Plus className="h-6 w-6" strokeWidth={2.75} />
        </button>
      </div>

      <div className={`flex flex-1 overflow-hidden ${lines.length > 0 ? "pb-24 md:pb-0" : ""}`}>
        {/* --pos-chrome = everything above/below the tiles on a phone, so exactly 3 rows (6 items) fit */}
        <div className="flex-1 overflow-y-auto px-3 pb-3 lg:px-4 lg:pb-4" style={{ ["--pos-chrome" as string]: lines.length > 0 ? "25.5rem" : "19rem" }}>
          <div className="sticky top-0 z-10 -mx-3 mb-3 bg-paper/95 px-3 pt-3 pb-1 backdrop-blur lg:-mx-4 lg:px-4">
            <div className="flex items-start gap-2">
              {/* Soft fade at the right edge so a chip under the view switch looks "scroll for more", not cut off. */}
              <div className="min-w-0 flex-1" style={{ WebkitMaskImage: "linear-gradient(90deg,#000 calc(100% - 22px),transparent)", maskImage: "linear-gradient(90deg,#000 calc(100% - 22px),transparent)" }}>
                <CategoryTabs
                  categories={tabs}
                  activeId={activeCategory}
                  onSelect={setActiveCategory}
                  showTop={topProducts.length > 0}
                />
              </div>
              {products.length > 0 && <ViewSwitch view={posView} onChange={changeView} />}
            </div>
          </div>
          {showBootSpinner ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : products.length === 0 ? (
            // Brand-new shop: nothing to bill yet → point straight to the Add Product form.
            <div className="mx-auto max-w-xl py-6">
              <AddProductsNudge compact />
            </div>
          ) : (
            <PosActionsProvider value={posActions}>
              {activeCategory === TOP_TAB && !query && topProducts.length > 0 ? (
                <>
                  {topLists.length > 1 && (
                    <div className="no-scrollbar -mx-1 mb-2.5 flex gap-2 overflow-x-auto px-1" role="tablist" aria-label={tr("Top items of")}>
                      {topLists.map((l) => {
                        const on = l.id === currentTop?.id;
                        return (
                          <button
                            key={l.id || "all"}
                            type="button"
                            role="tab"
                            aria-selected={on}
                            onClick={() => pickTopStall(l.id)}
                            className="no-select flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border-2 px-3.5 text-sm font-extrabold active:scale-95"
                            style={on ? { background: l.color ?? "var(--color-brand)", borderColor: l.color ?? "var(--color-brand)", color: "#fff" } : { borderColor: "var(--color-border)", background: "var(--color-surface)", color: "var(--color-ink)" }}
                          >
                            {l.color ? <span className="h-2.5 w-2.5 rounded-full" style={{ background: on ? "#fff" : l.color }} /> : <Star className="h-3.5 w-3.5" aria-hidden />}
                            {l.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <TopItemsGrid key={currentTop?.id ?? ""} products={topProducts} />
                </>
              ) : (
                <ProductGrid products={filtered} />
              )}
            </PosActionsProvider>
          )}
        </div>

        <div className="hidden md:block md:w-80 lg:w-96 border-l border-border shrink-0">
<CartPanel
              onPay={(m) => handleQuickPrint(true, m)}
              onSaveOnly={() => handleQuickPrint(false)}
              onCheckout={() => setPaymentOpen(true)}
              onHold={() => holdCurrentBill()}
              onKitchen={kitchenEnabled ? () => void sendToKitchen() : undefined}
              printing={quickPrinting || kitchenBusy}
            />
        </div>
      </div>

      {/* Floating cart bar — above the bottom nav, under the thumb: cart summary + one-tap Cash / UPI */}
      {/* Hidden while a sheet is open (sizes, item, table, held…) so it never sits on top of it. */}
      {lines.length > 0 && !sizeSheet && !itemSheet && !otherOpen && !tableOpen && !heldOpen && !paymentOpen && !cartOpenMobile && (
        <div
          className="no-select toast-enter md:hidden fixed left-3 right-3 z-40 flex items-stretch gap-1.5 rounded-2xl bg-brand-dark p-1.5 text-white shadow-lg"
          // Sits above the round Billing button (which rises 24px over the bar), so they never touch.
          style={{ bottom: "calc(5.4rem + env(safe-area-inset-bottom))" }}
        >
          <button
            onClick={() => setCartOpenMobile(true)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-xl px-2 text-left active:bg-white/5"
            aria-label={tr("View cart")}
          >
            <span className="flex h-8 min-w-8 items-center justify-center rounded-lg bg-white/10 px-1.5 text-sm font-bold tabular">{itemCount}</span>
            <span className="min-w-0">
              <span className={`block font-extrabold leading-tight tabular text-accent ${kitchenEnabled ? "text-base" : "text-lg"}`}>{kitchenEnabled ? formatINR(estimatedTotal).replace(/\.00$/, "") : formatINR(estimatedTotal)}</span>
              {stallsOn && stallSplit.length > 1 ? (
                <span className="block truncate text-[10.5px] leading-tight text-white/80">
                  {stallSplit.map((x) => `${x.name} ${formatINR(x.amount).replace(/\.00$/, "")}`).join(" · ")}
                </span>
              ) : (
                <span className="flex items-center gap-0.5 text-[11px] text-white/70">{tr("View cart")} <ChevronUp className="h-3 w-3" /></span>
              )}
            </span>
          </button>
          {kitchenEnabled && (
            <button
              type="button"
              onClick={() => void sendToKitchen()}
              disabled={kitchenBusy || quickPrinting}
              className="flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl text-sm font-extrabold active:scale-95 disabled:opacity-60"
              style={{ width: 64, minHeight: 56, background: "var(--brand-soft)", color: "var(--brand-deep)" }}
              aria-label={tr("Send to Kitchen")}
            >
              <ChefHat className="h-5 w-5" />
              {tr("Kitchen")}
            </button>
          )}
          <PayButton method="CASH" busy={quickPrinting} onPay={(m) => handleQuickPrint(true, m)} />
          <PayButton method="UPI" busy={quickPrinting} onPay={(m) => handleQuickPrint(true, m)} />
        </div>
      )}

      {cartOpenMobile && (
        <div className="fixed inset-0 z-40 flex flex-col bg-surface md:hidden">
          <div className="flex h-14 items-center justify-between border-b border-border px-2 pt-[env(safe-area-inset-top)]">
            <button
              onClick={() => setCartOpenMobile(false)}
              className="no-select touch-target flex items-center gap-1 rounded-xl px-2 text-sm font-bold text-brand hover:bg-brand-soft/60"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={3} aria-hidden />
              Menu
            </button>
            <span className="pr-3 text-base font-bold text-ink">Current bill</span>
          </div>
          <div className="flex-1 overflow-hidden">
<CartPanel
              onPay={(m) => handleQuickPrint(true, m)}
              onSaveOnly={() => handleQuickPrint(false)}
              onCheckout={() => setPaymentOpen(true)}
              onHold={() => holdCurrentBill()}
              onKitchen={kitchenEnabled ? () => void sendToKitchen() : undefined}
              printing={quickPrinting || kitchenBusy}
            />
          </div>
        </div>
      )}

      {itemSheet && (
        <ItemSheet
          product={itemSheet}
          soldOut={soldOutSet.has(itemSheet.id)}
          onToggleSoldOut={(out) => {
            const id = itemSheet.id;
            setSoldOutIds((ids) => (out ? [...new Set([...ids, id])] : ids.filter((x) => x !== id)));
            if (out) useCartStore.getState().setLineQuantity(id, 0);
            void saveSoldOut(id, out).then((s) => setSoldOutIds(s.ids));
            toast.success(out ? tr("{name} marked sold out for today", { name: itemSheet.name }) : tr("{name} is available again", { name: itemSheet.name }));
          }}
          onClose={() => setItemSheet(null)}
        />
      )}
      {sizeSheet && <SizePicker group={sizeSheet.group} members={sizeSheet.members} soldOut={soldOutSet} onClose={() => setSizeSheet(null)} />}
      {otherOpen && (
        <OtherAmountSheet
          busy={otherBusy}
          onAdd={(it) => void addOther(it)}
          onClose={() => setOtherOpen(false)}
          stalls={stallsOn ? stallsCfg.stalls : []}
          defaultStall={activeCategory?.startsWith("stall:") ? activeCategory.slice(6) : null}
        />
      )}
      <PaymentSheet
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        onSuccess={handleCheckoutSuccess}
        onHold={() => {
          setPaymentOpen(false);
          void holdCurrentBill();
        }}
      />
      {tableOpen && (
        <TableSheet
          busy={kitchenBusy}
          onPick={(t) => void sendToKitchen(t)}
          onOpenExisting={(id) => void addToOpenBill(id)}
          onClose={() => setTableOpen(false)}
        />
      )}
      <HeldBillsSheet
        open={heldOpen}
        onClose={() => {
          setHeldOpen(false);
          refreshHeldCount();
        }}
        productsById={productsById}
      />
      {firstChoice && (
        <FirstBillChoice
          total={firstChoice.data.grandTotal}
          token={firstChoice.data.tokenNumber}
          onSaveOnly={() => {
            showSaved(firstChoice.data);
            setFirstChoice(null);
          }}
          onConnect={() => {
            // Print mode is now "Print bill": the receipt opens, connects to the printer and prints this bill.
            setReceipt(firstChoice);
            setFirstChoice(null);
          }}
        />
      )}
      <ReceiptModal
        key={receipt?.data.invoiceNumber ?? "closed"}
        open={!!receipt}
        onClose={() => setReceipt(null)}
        receipt={receipt?.data ?? null}
        offline={receipt?.offline ?? false}
      />
      {savedBar && (
        <div
          role="status"
          className="toast-enter fixed z-[45] rounded-2xl bg-brand-dark text-white shadow-lg md:bottom-5!"
          // Same place and size as the cart bar (no printer shops only), so nothing covers the search box or items.
          style={{ left: 12, right: 12, bottom: "calc(5.4rem + env(safe-area-inset-bottom))", maxWidth: 460, margin: "0 auto", display: "flex", alignItems: "center", gap: 8, padding: 6, minHeight: 68 }}
        >
          <span className="flex shrink-0 items-center justify-center rounded-full" style={{ width: 34, height: 34, marginLeft: 4, background: "#1DA851" }}>
            <Check className="h-5 w-5" strokeWidth={3} />
          </span>
          <span style={{ flex: 1, minWidth: 0, lineHeight: 1.2 }}>
            <span className="block font-extrabold" style={{ fontSize: 15 }}>{tr("Bill saved")}</span>
            <span className="block truncate tabular text-white/75" style={{ fontSize: 12 }}>
              {[savedBar.tokenNumber ? tr("Token {n}", { n: savedBar.tokenNumber }) : null, formatINR(savedBar.grandTotal).replace(/\.00$/, "")].filter(Boolean).join(" · ")}
            </span>
          </span>
          <button
            onClick={() => { window.clearTimeout(savedTimer.current); setReceipt({ data: savedBar, offline: !savedBar.invoiceId }); setSavedBar(null); }}
            aria-label={tr("Print this bill")}
            title={tr("Print this bill")}
            className="text-white active:scale-95"
            style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 52, width: 50, borderRadius: 12, background: "rgba(255,255,255,.12)", flexShrink: 0 }}
          >
            <Printer className="h-5 w-5" />
          </button>
          <button
            onClick={() => { window.clearTimeout(savedTimer.current); setShareBill(savedBar); setSavedBar(null); }}
            className="font-extrabold text-white active:scale-95"
            style={{ display: "flex", alignItems: "center", gap: 6, height: 52, padding: "0 14px", borderRadius: 12, background: "#1DA851", flexShrink: 0, fontSize: 14 }}
          >
            <MessageCircle className="h-5 w-5" /> {tr("WhatsApp")}
          </button>
        </div>
      )}
      {shareBill && <ShareBillSheet receipt={shareBill} onClose={() => setShareBill(null)} />}
    </div>
  );

  /**
   * Send to Kitchen (eat first, pay later — only when the kitchen screen is on).
   * New bill → pick a table, all items go to the kitchen, the bill waits in Held as an open bill.
   * Open bill → only the items added since the last send go to the kitchen.
   */
  async function sendToKitchen(table?: string, override?: { heldBillId: string; items: ReturnType<typeof cartItemsPayload>; base?: Record<string, unknown> }) {
    const st = useCartStore.getState();
    if (st.lines.length === 0 || kitchenLock.current) return;
    if (!override && !st.table && !table) {
      setTableOpen(true);
      return;
    }
    kitchenLock.current = true;
    setKitchenBusy(true);
    const payload = {
      orderType: "DINE_IN" as const,
      billDiscount: st.billDiscount ?? undefined,
      customerId: st.customerId ?? undefined,
      customerName: st.customerName ?? undefined,
      customerPhone: st.customerPhone ?? undefined,
      ...(override?.base ?? {}),
      items: override?.items ?? cartItemsPayload(st.lines),
      heldBillId: override?.heldBillId ?? st.heldBillId,
      table: st.table ?? table,
    };
    try {
      const res = await fetch("/api/kitchen/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }).catch(() => null);
      const d = await res?.json().catch(() => null);
      if (!res?.ok) {
        toast.error(d?.error ?? tr("Could not send to kitchen. Check internet and try again."));
        return;
      }
      // Items were merged into another open bill → the bill they came from is not needed any more.
      if (override && st.heldBillId && st.heldBillId !== override.heldBillId) {
        void fetch(`/api/held-bills/${st.heldBillId}`, { method: "DELETE" }).catch(() => {});
      }
      const where = /^\d+$/.test(d.table) ? tr("Table {n}", { n: d.table }) : d.table;
      useCartStore.getState().clear();
      setTableOpen(false);
      setCartOpenMobile(false);
      if (d.sent > 0) toast.success(tr("Sent to kitchen · {table} · pay after eating (Held)", { table: where }));
      else toast.info(tr("Saved · nothing new for the kitchen · {table}", { table: where }));
      refreshHeldCount();
    } finally {
      kitchenLock.current = false;
      setKitchenBusy(false);
    }
  }

  /** Table already eating: add this cart to its open bill (same items are added up) and send the new items. */
  async function addToOpenBill(id: string) {
    const d = await fetch("/api/held-bills", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const bill = d?.heldBills?.find((b: { id: string }) => b.id === id);
    if (!bill) {
      toast.error(tr("Could not open that bill. Try again."));
      return;
    }
    type Item = ReturnType<typeof cartItemsPayload>[number];
    const merged: Item[] = (bill.cartJson.items as Item[]).map((i) => ({ ...i }));
    for (const it of cartItemsPayload(useCartStore.getState().lines)) {
      const same = !it.price && merged.find((m) => !m.price && m.productId === it.productId && !m.discount && !it.discount);
      if (same) same.quantity += it.quantity;
      else merged.push(it);
    }
    const c = bill.cartJson;
    await sendToKitchen(undefined, {
      heldBillId: id,
      items: merged,
      base: { billDiscount: c.billDiscount ?? undefined, customerId: c.customerId ?? undefined, customerName: c.customerName ?? undefined, customerPhone: c.customerPhone ?? undefined },
    });
  }

  /**
   * Hold = instant: the cart clears and "Bill held" shows at once, the save happens in the background.
   * One hold at a time (extra taps are ignored) + a hold id the server de-duplicates → never 2–3 copies.
   * If saving fails, the cart comes back so nothing is lost.
   */
  async function holdCurrentBill() {
    if (holdingRef.current) return;
    const { lines, orderType, billDiscount, customerId, customerName, customerPhone, heldBillId, clear } = useCartStore.getState();
    if (lines.length === 0) return;
    holdingRef.current = true;
    const snapshot = useCartStore.getState();
    const payload = {
      clientHoldId: (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`),
      orderType,
      billDiscount: billDiscount ?? undefined,
      customerId: customerId ?? undefined,
      customerName: customerName ?? undefined,
      customerPhone: customerPhone ?? undefined,
      items: cartItemsPayload(lines),
    };
    // A resumed held bill is saved back into the SAME held bill (no second copy).
    const url = heldBillId ? `/api/held-bills/${heldBillId}` : "/api/held-bills";
    const method = heldBillId ? "PUT" : "POST";
    clear();
    setCartOpenMobile(false);
    toast.info(snapshot.customerName ? tr("Bill held for {name} · open it from Held", { name: snapshot.customerName }) : tr("Bill held · open it from Held"));
    try {
      let res: Response | null = null;
      for (let attempt = 0; attempt < 3 && !res?.ok; attempt++) {
        if (attempt) await new Promise((r) => setTimeout(r, 800 * attempt));
        res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }).catch(() => null);
        if (res && res.status >= 400 && res.status < 500) break; // bad request: retrying won't help
      }
      if (!res?.ok) throw new Error("hold failed");
      refreshHeldCount();
    } catch {
      // Put the cart back so the order isn't lost.
      useCartStore.setState({
        lines: snapshot.lines,
        orderType: snapshot.orderType,
        billDiscount: snapshot.billDiscount,
        customerId: snapshot.customerId,
        customerName: snapshot.customerName,
        customerPhone: snapshot.customerPhone,
        heldBillId: snapshot.heldBillId,
      });
      toast.error("Couldn't hold the bill — check internet and try again.");
    } finally {
      holdingRef.current = false;
    }
  }

}


/** Photo view ↔ compact view (two small icon buttons next to the category tabs). */
function ViewSwitch({ view, onChange }: { view: PosView; onChange: (v: PosView) => void }) {
  const tr = useTr();
  const btn = (v: PosView, label: string, Icon: typeof ImageIcon) => {
    const on = view === v;
    return (
      <button
        type="button"
        onClick={() => onChange(v)}
        aria-label={label}
        aria-pressed={on}
        title={label}
        style={{ width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center", background: on ? "var(--color-brand)" : "var(--color-surface)", color: on ? "#fff" : "var(--color-brand)" }}
      >
        <Icon style={{ width: 18, height: 18 }} />
      </button>
    );
  };
  return (
    <div className="shadow-sm" style={{ display: "flex", border: "1.5px solid var(--color-brand)", borderRadius: 12, overflow: "hidden", flexShrink: 0 }} role="group" aria-label={tr("Tile view")}>
      {btn("photo", tr("Photo view"), ImageIcon)}
      {btn("compact", tr("Compact view"), LayoutGrid)}
    </div>
  );
}
