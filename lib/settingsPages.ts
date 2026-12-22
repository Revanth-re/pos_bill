/** Settings that open on their own page from a card on the More page (/settings?only=<key>). */
export const SETTING_PAGES = [
  { key: "printer", label: "Printer" },
  { key: "gst", label: "GST & tax" },
  { key: "top-items", label: "Top items" },
  { key: "billing-look", label: "Billing screen look" },
  { key: "bill-format", label: "Bill format" },
  { key: "stalls", label: "Stalls" },
  { key: "kitchen", label: "Kitchen screen" },
  { key: "language", label: "Language" },
] as const;

export type SettingKey = (typeof SETTING_PAGES)[number]["key"];
