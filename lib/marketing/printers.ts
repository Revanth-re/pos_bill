/**
 * Printers and thermal paper rolls verified with Billo (Amazon Associates, store ID: getbillo1206-21).
 *
 * Rules:
 * - Only entries with `tested: true` and `amazonWebUrl` appear on the site.
 * - Use exact links pasted by the owner (never build or edit Amazon URLs by hand; replace with SiteStripe links for tracking).
 * - Keep `flipkartUrl` empty until Flipkart Associates approval.
 * - No prices anywhere on our pages.
 */
export type PrinterInfo = {
  slug: string; // url: /printers/<slug>
  name: string; // "Printer A 58mm Bluetooth" (real model name once tested)
  size: "58mm" | "80mm";
  portable: boolean;
  kind?: "printer" | "paper";
  bestFor: string; // "Tea stalls, 1 counter"
  photo?: string; // "/printers/<slug>.jpg"
  tested: boolean; // true only after WE verified it with Billo
  testedOn?: string; // "2026-12-10"
  checks: { label: string; ok: boolean }[];
  amazonWebUrl?: string; // Website Amazon / SiteStripe link
  amazonAppUrl?: string; // App tracking link (used when ?src=app)
  flipkartUrl?: string; // leave empty until Flipkart approval
};

export const PRINTERS: PrinterInfo[] = [
  {
    slug: "periperi-80mm-bluetooth",
    name: "PeriPeri 80mm Desk Bluetooth Thermal Printer",
    size: "80mm",
    portable: false,
    kind: "printer",
    bestFor: "Restaurants and busy counters (wider 3-inch bill)",
    photo: "/printers/periperi-80mm.png",
    tested: true,
    checks: [{ label: "Verified working fine with Billo — ready to order", ok: true }],
    amazonWebUrl:
      "https://www.amazon.in/PeriPeri-Desk-Advanced-Comapitible-Bluetooth/dp/B0D73XBRL2/ref=pd_rhf_ee_s_pd_sbs_rvi_d_sccl_1_10/521-6554340-5446324?pd_rd_w=TYVEr&content-id=amzn1.sym.d87e576e-72e2-47a3-9826-c2f9f9b687f7&pf_rd_p=d87e576e-72e2-47a3-9826-c2f9f9b687f7&pf_rd_r=BYAY26YQXZ2VCENJ7N16&pd_rd_wg=Jxmqn&pd_rd_r=1fd8864a-6ddc-44b8-b814-0c634b1ae983&pd_rd_i=B0D73XBRL2&psc=1",
  },
  {
    slug: "atpos-58mm-bluetooth",
    name: "ATPOS 58mm Bluetooth Thermal Printer",
    size: "58mm",
    portable: false,
    kind: "printer",
    bestFor: "Small counters, tea stalls, tiffin centres",
    photo: "/printers/atpos-58mm.png",
    tested: true,
    checks: [{ label: "Verified working fine with Billo — ready to order", ok: true }],
    amazonWebUrl:
      "https://www.amazon.in/ATPOS-Bluetooth-Compatible-Wireless-Printing/dp/B07KXTLZ85?ref_=pd_ci_mcx_mh_pe_v1_hw1_im_hxwPPE_sspa_dk_det_cav_p_19_0&pd_rd_i=B07KXTLZ85&pd_rd_w=XaK9n&content-id=amzn1.sym.6206487b-ddd4-4533-af66-2b85ee12f7b5%3Aamzn1.symc.70414431-cb84-4353-b3a2-572da1d4b405&pf_rd_p=6206487b-ddd4-4533-af66-2b85ee12f7b5&pf_rd_r=J1GQB1XCHK7WMV9ZY3HQ&pd_rd_wg=RXqr7&pd_rd_r=7eeae547-a2e1-4979-8816-0739720d33f1",
  },
  {
    slug: "atpos-at402-80mm",
    name: "ATPOS AT-402 80mm Bluetooth Thermal Printer",
    size: "80mm",
    portable: false,
    kind: "printer",
    bestFor: "Restaurants & busy counters (80mm auto-cutter, USB + Bluetooth)",
    photo: "/printers/atpos-at402-80mm.png",
    tested: true,
    checks: [
      { label: "80mm ESC/POS with built-in auto cutter", ok: true },
      { label: "Supports Android, iOS & Windows (Bluetooth + USB)", ok: true },
    ],
    amazonWebUrl:
      "https://www.amazon.in/AT-402-Thermal-Receipt-Printer-Bluetooth/dp/B0F26NP7Y1/ref=pd_ci_mcx_mh_mcx_views_0_image?pd_rd_w=mnfBj&content-id=amzn1.sym.e8c4e9fa-b01e-4fcd-baf4-e39b1f74d04d%3Aamzn1.symc.30e3dbb4-8dd8-4bad-b7a1-a45bcdbc49b8&pf_rd_p=e8c4e9fa-b01e-4fcd-baf4-e39b1f74d04d&pf_rd_r=1RVBHMA3W3PXJ1WZCXZ8&pd_rd_wg=Zng9H&pd_rd_r=5086a76b-8457-4806-b2b5-cf396766aeaa&pd_rd_i=B09JZS1VZW&th=1",
  },
  {
    slug: "hoin-58mm",
    name: "HOIN 58mm Thermal Receipt Printer",
    size: "58mm",
    portable: false,
    kind: "printer",
    bestFor: "Tea stalls, tiffin centres, small counters",
    photo: "/printers/hoin-58mm.png",
    tested: true,
    checks: [{ label: "Verified working fine with Billo — ready to order", ok: true }],
    amazonWebUrl:
      "https://www.amazon.in/HOIN-Original-Certified-Mobiles-No-Bluetooth/dp/B0784ZKQ5Z?ref_=pd_ci_mcx_mh_pe_v1_hw1_im_hxwPPE_sspa_dk_det_cav_p_22_0&pd_rd_i=B0784ZKQ5Z&pd_rd_w=XaK9n&content-id=amzn1.sym.6206487b-ddd4-4533-af66-2b85ee12f7b5%3Aamzn1.symc.70414431-cb84-4353-b3a2-572da1d4b405&pf_rd_p=6206487b-ddd4-4533-af66-2b85ee12f7b5&pf_rd_r=J1GQB1XCHK7WMV9ZY3HQ&pd_rd_wg=RXqr7&pd_rd_r=7eeae547-a2e1-4979-8816-0739720d33f1",
  },
  {
    slug: "fronix-58mm-mobile",
    name: "Fronix 58mm Inkless Mobile Restaurant Printer",
    size: "58mm",
    portable: true,
    kind: "printer",
    bestFor: "Compact & portable counter billing",
    tested: true,
    checks: [{ label: "Verified working fine with Billo — ready to order", ok: true }],
    amazonWebUrl:
      "https://www.amazon.in/Fronix-inkless-Printer-Mobile-Restaurant/dp/B0FGY426FW/ref=sr_1_7?crid=2YO0URTUS2JDP&dib=eyJ2IjoiMSJ9.6Hga0W2b_wVWoRjPY2WmuWr_qQHYDaO5vta20ZHSA5fjBzec5xJyMKWiuycf2HFrlI1cqxYxVucx_AuWgRK_rOJORTXZ2NApMgJu3V_jQ7tDBsvxtMincFuxMJWAPwKJm8RsgLaM2ay8xMDufKHRFpHmr25RA_8hyYamUYZvTCWqLOUKCV9yU-KpIX-FgasUSXY4nebvcR7vXFRux_VhbDmwvPyFF8KBJD-HBZ9z3LjwG7ZmvsNVcdI3RTxNWxkLVwB5eIX9wXJuLsFSMSMXiWTniGBToM4CLsqQCMQqF3E.O9zMuOINk1OQd658g5ZU6N10jn2PL4E3PAdJREozPSc&dib_tag=se&keywords=thermal+printers+58mm+under+1800&qid=1797086145&sprefix=thermal+printers+58mm+under+180%2Caps%2C356&sr=8-7",
  },
  {
    slug: "recano-80mm-rolls",
    name: "RECANO 80mm (3-inch) Thermal Paper Rolls",
    size: "80mm",
    portable: false,
    kind: "paper",
    bestFor: "3-inch (80mm) desk thermal printers",
    photo: "/printers/recano-80mm-rolls.png",
    tested: true,
    checks: [{ label: "Verified working fine with Billo 80mm printers", ok: true }],
    amazonWebUrl:
      "https://www.amazon.in/RECANO-Premium-Thermal-Receipt-Paper/dp/B0HLG1Y4CV/ref=sr_1_20?crid=14OHMZUHAHWBF&dib=eyJ2IjoiMSJ9.v4P4wxYZi8szhtceqAM0UTE757FJ2HbrG5E_042mg8VR0Dehcyj23gb7ojNdiZstjE6GiZzD5NQ8V00B7E3Dog2obo10s30YofRjZeVc0KGNO2EJcLcPPCnlefAcE-xHG8jDd7kOi2cTX1UzHSNVMefCpwVIbT89AhhFewxQUBYM1QQYNk7VgmJj5GSpsa1l-O8xYJz2uzYThmFiWy8vAnA4ZE6kEBVN93GwWYi_VkSwaOXhvLhlBGqzm-KWN7A5PQ87JBpWHAghevJvaqJadkwierxchMq-Xted6V30sDk.gJHS7IlhBBVB_VWSBPDD82WD0q6wLKxSm7aYuuxn-uA&dib_tag=se&keywords=bill+rolls+3+inch&qid=1797086417&sprefix=3+inch+rolls+%2Caps%2C410&sr=8-20",
  },
  {
    slug: "true-ally-58mm-rolls",
    name: "True Ally 58mm (2-inch) Thermal Paper Rolls",
    size: "58mm",
    portable: false,
    kind: "paper",
    bestFor: "2-inch (58mm) Bluetooth thermal printers",
    photo: "/printers/thermal-58mm-rolls.png",
    tested: true,
    checks: [{ label: "Verified working fine with Billo 58mm printers", ok: true }],
    amazonWebUrl:
      "https://www.amazon.in/True-Ally-Thermal-Billing-Machine-TA-POS5715/dp/B08W22B59Z/ref=sr_1_8?crid=37V0J6AUEZ9HG&dib=eyJ2IjoiMSJ9.8Bu2Zr7DVXHSN0U8TVsZCyo6ajgxlGH7FEhR9ACSIZxFwtrnjHrOubz6cUncb-X6uJF5RFTsXQExrslAjJkmgAPza8DINp62IBoMbRJAugEwMHrNNwZjm-rmoO04FtgkdFiEyK7c0C1xk31KpeFDdCJuFrcM3Nlaf5PRfQ0M4J2Iq_mEq4Tu4AuCpFwperr4GydlNmRUaHYeHhZ7qEkMTuq1zWmHIHmBHmH7p5y3b0tY72KRcHn6_fXN7HlmO19pT8y2g9QGeq2N9A7A_eCa72TniGBToM4CLsqQCMQqF3E.Ag6xpRiDhmBPc6-aVieKc76MJRAg8DlAmuExdTrzEpg&dib_tag=se&keywords=thermal+printer+2inch+rolls&qid=1797086345&sprefix=thermal+printer+2inch+rol%2Caps%2C393&sr=8-8",
  },
];

export const visiblePrinters = () => PRINTERS.filter((p) => p.tested && Boolean(p.amazonWebUrl));
export const findPrinter = (slug: string) => visiblePrinters().find((p) => p.slug === slug);
export const amazonHref = (p: PrinterInfo, src: "web" | "app") =>
  (src === "app" ? (p.amazonAppUrl ?? p.amazonWebUrl) : p.amazonWebUrl) ?? "";

export const AMAZON_DISCLOSURE =
  "As an Amazon Associate, Billo earns from qualifying purchases. Your price stays the same.";
