import { SITE } from "@/lib/marketing/site";

/**
 * Billo data privacy policy shown in the app (More > Privacy & data policy) and in the
 * downloadable PDF. Change POLICY_VERSION when the text changes > shops see "accept again".
 * Only write what is true about how Billo works today.
 */
export const POLICY_VERSION = "1.0";
export const POLICY_EFFECTIVE = "1 January 2027";

export interface PolicySection {
  title: string;
  text: string;
}

export const POLICY_SECTIONS: PolicySection[] = [
  {
    title: "What we store",
    text: "Your shop details (name, address, GSTIN if added), your login details (name, mobile number, email if added), and the data you enter in Billo: items and prices, bills and payments, customers and udhaari, staff logins, expenses and settings.",
  },
  {
    title: "Why we use it",
    text: "Only to run Billo for your shop: billing, printing, reports, backup of your data on our servers, and support when you ask for help.",
  },
  {
    title: "We never sell your data",
    text: "Your shop data and your customers' names and numbers are never sold, and never shared with advertisers. Customer details you add belong to your shop; we only keep them for you.",
  },
  {
    title: "Where it is stored and how it is kept safe",
    text: "Data is kept in a secure cloud database (India, Mumbai region) and is always sent over encrypted connections (HTTPS). Passwords are stored encrypted and nobody, including Billo, can read them. Inside your shop, staff see only what their role allows.",
  },
  {
    title: "Who at Billo can see it",
    text: "A small number of Billo team members can view shop accounts (shop details, staff logins, items, bills and sales totals) only to set up your shop, solve problems you report, and keep the service running.",
  },
  {
    title: "Website and app statistics",
    text: "We count visits and use of features (pages opened, device type, how long printing takes) to improve Billo. These numbers never include your bill details or your customers' data.",
  },
  {
    title: "Your rights",
    text: "You can download your reports any time from the app. You can delete your shop and all its data from Profile > Delete account, or ask us to do it. You can change your mobile number and password from Profile.",
  },
  {
    title: "Changes to this policy",
    text: "If this policy changes, Billo will show the new version in the app and ask you to accept it again.",
  },
  {
    title: "Contact",
    text: `Billo, ${SITE.url.replace(/^https?:\/\//, "")}. Phone / WhatsApp: ${SITE.phone}. Email: ${SITE.email}.`,
  },
];

export const ackText = (name: string, shop: string) =>
  `I, ${name || "the owner"}, of ${shop || "this shop"}, have read and accept the Billo data privacy policy (version ${POLICY_VERSION}).`;
