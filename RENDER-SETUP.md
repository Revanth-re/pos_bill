# Move Billo to Render (free) — step by step

Billo runs the same on Render. Database (Supabase), logins, bills, Razorpay, the Play Store app — nothing changes.
Only the "computer" that runs Billo changes: Vercel → Render.

## 1. Put the latest Billo code on GitHub (10 min)
1. Unzip `billo-unified-app.zip`.
2. Copy everything into your `pos_bill` GitHub folder (the one Vercel used), replacing the old files.
   Do NOT copy or commit any `.env` file.
3. Commit and push to GitHub as you normally do.
   The new files `render.yaml` and `app/api/ping/route.ts` must be in the repo.

## 2. Create the Render service (15 min, no card)
1. Go to **render.com** → **Get Started** → sign up **with GitHub**.
2. Click **New +** → **Blueprint** → choose the **pos_bill** repo → **Connect**.
3. Render reads `render.yaml` and asks for the secret values.
   Open **Vercel → pos-bill → Settings → Environment Variables** in another tab and copy each value across
   (DATABASE_URL, AUTH_SECRET, RESEND_API_KEY, EMAIL_FROM, ADMIN_EMAILS, ALERT_EMAIL, CRON_SECRET,
   RAZORPAY_*, CLOUDINARY_*, NEXT_PUBLIC_*, TWA_SHA256). Skip any that are empty in Vercel.
   If Vercel has a variable that isn't in the list, add it too (Render → service → Environment).
   Do NOT add NEXTAUTH_URL or AUTH_URL.
4. Click **Apply**. The first build takes ~5–10 minutes. Wait until it says **Live**.
5. Open the Render link (looks like `https://billo-xxxx.onrender.com`) → log in → make one test bill.

## 3. If the build fails with "out of memory" / "JavaScript heap"
Render's free server is small. Send Claude the last lines of the build log — there are fixes
(build on GitHub instead, or a smaller build mode).

## 4. Point getbillo.in to Render (10 min + waiting)
1. Render → your **billo** service → **Settings** → **Custom Domains** → add `getbillo.in`, then `www.getbillo.in`.
2. Render shows the DNS records to use (an **A** record for `getbillo.in`, a **CNAME** for `www`).
3. Go where your domain's DNS is managed (Vercel → Domains, or GoDaddy / Hostinger / Namecheap — wherever you bought it):
   - delete the old `getbillo.in` A / ALIAS record and the `www` CNAME that point to Vercel,
   - add the records Render showed you.
4. Wait 5–60 minutes. Render turns on HTTPS by itself (it shows **Verified** + **Certificate issued**).
5. Open **https://getbillo.in** → log in → make a bill. Done — shops are back.

## 5. Keep it awake + daily jobs (5 min, free)
Render's free server sleeps after 15 minutes with no visitors and takes ~1 minute to wake up.
A free pinger keeps it awake (this also keeps the Supabase database active):
1. Go to **cron-job.org** → sign up free → **Create cronjob**.
2. Job 1 — keep awake: URL `https://getbillo.in/api/health`, every **10 minutes**.
3. Job 2 — subscriptions (only if paid plans are on): URL `https://getbillo.in/api/cron/subscriptions`,
   every day at **06:05**, under **Advanced → Headers** add
   `Authorization` = `Bearer <your CRON_SECRET>`.

## Good to know
- One free Render service running 24/7 uses ~744 of the 750 free hours a month — so keep only ONE free service there.
- Render can restart a free server at any time; it comes back by itself in about a minute.
- When shops start paying, upgrade the service to Render **Starter** (no sleep, more power) or move back to Vercel Pro.
- Leave the Vercel project as it is (paused) until getbillo.in works on Render — then you can delete it.
