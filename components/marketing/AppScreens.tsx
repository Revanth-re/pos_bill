/**
 * "See Billo in action" — real app screens (demo data) in phone frames.
 * Descriptive file names + alt text so they can show up in Google Images.
 */
const SCREENS = [
  {
    src: "/screens/billo-billing-screen.webp",
    title: "Billing screen",
    text: "Tap photo buttons, − / + to change quantity, print bill in one tap.",
    alt: "Billo restaurant billing app – billing screen with food photos, cart and print bill button",
  },
  {
    src: "/screens/billo-bill-print-preview.webp",
    title: "Bill + token print",
    text: "Big token number for the kitchen, prints on a Bluetooth thermal printer.",
    alt: "Billo bill print preview – 58mm thermal receipt with token number",
  },
  {
    src: "/screens/billo-sales-dashboard.webp",
    title: "Today's sales",
    text: "Sales, orders, Cash / UPI split and best sellers — on your phone.",
    alt: "Billo sales dashboard – today's sales, orders, average bill and cash UPI split",
  },
  {
    src: "/screens/billo-products-menu.webp",
    title: "Your menu",
    text: "Add items with photos and prices in seconds. Edit any time.",
    alt: "Billo products page – restaurant menu items with photos and prices",
  },
];

export function AppScreens() {
  return (
    <div className="-mx-4 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-4 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0">
      {SCREENS.map((s) => (
        <figure key={s.src} className="w-[68%] shrink-0 snap-center sm:w-[42%] md:w-auto">
          <div className="rounded-[2rem] border-[6px] border-[#0c1f20] bg-[#0c1f20] shadow-xl">
            <img
              src={s.src}
              alt={s.alt}
              width={540}
              height={1169}
              loading="lazy"
              decoding="async"
              className="block h-auto w-full rounded-[1.6rem]"
            />
          </div>
          <figcaption className="mt-4 text-center">
            <p className="text-base font-bold text-ink">{s.title}</p>
            <p className="mt-1 text-sm text-muted">{s.text}</p>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
