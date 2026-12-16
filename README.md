# MetaWings CRM

MetaWings team ka internal CRM: sales calling (Keshav), clients / payments / kaam / kharcha (Arjun) aur admin dashboard (Manish).
Frontend plain HTML/CSS/JS hai (koi build nahi), backend Google Sheet ke andar Apps Script hai.

**Live app:** https://manish101209.github.io/MetaWingsData/ (GitHub Pages — `main` branch par push hote hi ~1 minute mein live).

**Data kahan save hota hai:** usi Google Sheet mein jiske andar `Code.gs` (Apps Script) laga hai. Uska link 2 jagah milta hai:
- `setup()` chalane par Execution log ki pehli line.
- App mein Admin (Manish) login → Dashboard ke upar **"Google Sheet"** button.

```
index.html              App shell (login, nav, bottom-sheet dialogs)
assets/app.css          Poora design (mobile-first, desktop par sidebar)
assets/app.js           Saara frontend logic
assets/config.js        Apps Script ka URL — sirf yahi file badalni padti hai
apps-script/Code.gs     Backend: Google Sheet ke Apps Script editor mein paste karna hai
dev/server.js           Local testing server (asli Code.gs ko fake Sheet par chalata hai)
manifest.webmanifest    Phone par "Add to Home screen" ke liye
```

---

## Deploy kaise karein (order zaroori hai: pehle backend, phir frontend)

### 1. Backend (Apps Script)

1. Wahi Google Sheet kholein jisme abhi CRM ka data hai → **Extensions → Apps Script**.
   Sheet yaad nahi? https://script.google.com/home par purana CRM project kholein. Agar woh kisi Sheet ke andar bana hai to Sheet wahan se khul jayegi. Agar project alag (standalone) hai, to `Code.gs` mein `CONFIG.SPREADSHEET_ID` mein Sheet ka ID dalein (Sheet URL mein `/d/` ke baad wala hissa).
2. Purane `Code.gs` ka **backup** le lein (copy karke kahin save kar lein).
3. Purana code hata kar `apps-script/Code.gs` ka poora content paste karein → Save.
4. Upar function dropdown se **`setup`** chunein → **Run** (pehli baar permission maangega, Allow karein).
   `setup()` ye karta hai, data delete nahi karta:
   - Sheets dhoondhta hai (purane naam bhi chalenge, jaise `Call_Logs`, `Active_Clients`, `Office_Expenses`) aur jo column missing hai woh end mein jod deta hai.
   - Har purani row ko ID deta hai, clients ko unki lead se phone number ke basis par jodta hai, khaali status bharta hai.
   - Agar `Team` sheet nahi hai to bana deta hai (Manish / Keshav / Arjun) aur **random 6-digit PIN** daal deta hai. PIN **Execution log** aur `Team` sheet dono mein dikhenge. Agar purane PIN purane code mein likhe the (Sheet mein nahi), to woh ab kaam nahi karenge — team ko ye naye PIN dein.
   - Purani Sheet mein role `KESHAV` / `ARJUN` likha hai to bhi chalega (SALES / OPS maana jayega).
5. **Deploy → Manage deployments → (purani deployment) Edit ✏️ → Version: New version → Deploy.**
   Isse URL wahi rehta hai. "New deployment" banayenge to URL badal jayega aur `assets/config.js` update karna padega.

### 2. Team aur PIN

`Team` sheet ke columns: `Name | PIN | Role | Active`

| Role | Kya dikhta / kar sakta hai |
|---|---|
| `ADMIN` | Sab kuch: dashboard, leads, clients, kharcha, delete, CSV export |
| `SALES` | Sirf leads + call queue + call history. Paisa / clients nahi dikhte |
| `OPS` | Clients, payments, kaam ke updates, kharcha. Leads ki list nahi dikhti |

- PIN 6 digit ya usse lamba rakhein (4 digit ka PIN minutes mein guess ho sakta hai).
- Kisi ko hatana ho to `Active` mein `No` likh dein — uska login turant band ho jata hai (chal raha session bhi).
- PIN sheet mein text ki tarah rakhein (`'012345`) taaki aage ka 0 na kate. Code waise bhi 0 wala case sambhal leta hai.

### 3. Frontend

- `assets/config.js` mein `API_URL` wahi Apps Script `/exec` URL hona chahiye.
- Frontend GitHub Pages par hai: `main` branch par push = live. Koi build step nahi hai.
- Deploy ke baad har phone par ek baar app band karke dobara kholein (ya refresh) taaki naya code aa jaye.

> Naya backend purane `index.html` ke saath **kaam nahi karega** (login ka tareeka badal gaya hai). Isliye dono ek hi din, backend pehle, deploy karein.

---

## Local par test karna

Node.js chahiye (koi `npm install` nahi). Repo folder mein teen tarah se chala sakte hain:

| Command | Kya hota hai |
|---|---|
| `node dev/server.js --fresh` | **Sab saaf.** Khaali CRM, koi lead / client / payment nahi. Sirf 3 team members. Shuru se testing ke liye yahi chalayein |
| `node dev/server.js --seed` | Sab saaf karke demo data (22 fake leads, 5 clients, payments, kharcha). Bhara hua dashboard dekhne ke liye |
| `node dev/server.js` | Jo data pichli baar tha wahi chalega (aapki testing beech mein band ho gayi thi to) |

Phir browser mein `http://localhost:8787` kholein. Local PIN:

| Naam | PIN | Role |
|---|---|---|
| Manish | 111111 | ADMIN |
| Keshav | 222222 | SALES |
| Arjun | 333333 | OPS |

Ye PIN sirf local testing ke liye hain, asli Sheet mein inka koi matlab nahi. Local data `dev/.data.json` mein save hota hai (git mein nahi jata). Server band karne ke liye terminal mein `Ctrl + C`.

### Shuru se testing (step by step)

`--fresh` se chalayein, phir ek hi lead ko shuru se end tak le jaayein. User badalne ke liye upar right mein logout (→) dabayein.

1. **Keshav (222222)** — neeche **Nayi lead** → business ka naam, apna ya koi test 10-digit number → save. Lead turant "Aaj ki calls" mein aa jayegi.
2. Wahi number dobara daal kar ek aur lead banane ki koshish karein → "Ye number pehle se hai" warning aani chahiye.
3. Lead par **Result** → "Call nahi utha / Busy" → save. Lead kal ki date par chali jayegi, aaj ki list se hat jayegi.
4. **Leads** tab → filter **Sab** → lead kholein → **Result** → **Deal done** → package, monthly fee, start date → "Deal done — Ops ko bhejo".
5. **Arjun (333333)** — "Aaj ka kaam" mein ye client **Naye handover** mein dikhega → **Setup** → kaam ka tareeka chunein (On-site chunenge to visit date aur location bhi poochega) → save. Setup button hat jayega.
6. Client par **Payment** → fee se kam amount daalein → "Baaki" mein bacha hua amount dikhega. Phir zyada amount daal kar dekhein → overpay warning aayegi, save karne par "Advance" dikhega.
7. Client par **Kaam** → aaj ka update likhein. Phir **Kharcha** tab → ek kharcha add karein.
8. **Manish (111111)** — Dashboard: collection, kharcha, net, dues, calls, deals sab upar ke steps se match hone chahiye. Period (Aaj / 7 din / Is mahine) badal kar dekhein.
9. Keshav se login karke dekhein ki payment / kharcha nahi dikhta, aur Arjun ko leads ki list nahi dikhti.
10. **Deal cancel ho jaye to:** Keshav se ek aur lead par Deal done karein → Arjun ke client card par **"Deal nahi hua? Keshav ko wapas bhejo"** dabayein (ye Setup / Edit form aur client detail ke neeche bhi hai) → reason likhein → bhejein. Client Arjun ki list se hat jayega. Keshav ki "Aaj ki calls" mein lead **"Ops ne wapas bheja"** aur reason ke saath aa jayegi, aur wo deal Keshav ke Deals count se hat jayegi.

Kuch galat lage to `--fresh` se dobara shuru kar sakte hain.

---

## Purane CRM mein kya galat tha, aur ab kya hai

### Security

| Pehle | Ab |
|---|---|
| Add / edit / payment wali API bina PIN ke chal jati thi — koi bhi URL jaanne wala data likh sakta tha | Har request ke saath login token, server par role check |
| Login ke baad sabko sara data (payments, kharcha) browser mein milta tha, bas chhupaya jata tha | Server role ke hisaab se sirf utna hi data bhejta hai |
| 4-digit PIN, galat PIN ki koi limit nahi | 10 galat try ke baad 15 minute lock, 6-digit random PIN |
| Lead / client ka naam seedha HTML mein (`innerHTML`) — naam mein script daal kar app tod sakte the | Sab text escape hota hai |
| Maps link mein `javascript:` bhi chal jata tha | Sirf `https://` link |
| Sheet mein `=` se shuru hone wala naam formula ban jata tha; `12-12` jaisa note date ban jata tha | Text hamesha text ki tarah save |
| `user-scalable=no` — zoom band tha | Zoom chalu (accessibility) |

### Logic ki galtiyan

- Call ka result dropdown pichli value yaad rakhta tha → galti se "Deal Done" lag jata tha. Ab har baar result chunna zaroori hai.
- Agla follow-up default "aaj" ka tha, isliye lead dobara aaj hi queue mein aa jati thi. Ab default "kal" hai, aur ek tap wale chips: Aaj / Kal / 2 din / 3 din / 1 hafta.
- Ek lead par do baar "Deal Done" → do client ban jaate the. Ab dusri baar mana ho jata hai.
- Dates ko string ki tarah compare kiya jata tha aur timezone se ek din aage-peeche ho jata tha. Ab sab IST (Asia/Kolkata) mein.
- Phone sirf length se check hota tha. Ab `+91`, space, 0 hata kar 10-digit Indian mobile (6-9 se shuru) check, aur duplicate number par warning.
- Conversion = deals ÷ total calls tha (galat). Ab deals ÷ jin leads ko call kiya.
- Dashboard par kuch numbers "is mahine" ke the aur kuch "ab tak ke" — ek saath dikhte the. Ab sab ek period filter (Aaj / Hafta / Mahina / Pichla mahina / Sab / Custom) se.
- "Is hafte" mein 8 din gine jaate the. Theek kiya.
- Ads ke paise (client ka ad budget) profit mein jud jaate the. Ab ad wallet alag dikhta hai, revenue mein nahi.
- Monthly package (₹5k / ₹10k / ₹50k per month) ko one-time deal ki tarah treat kiya jata tha, isliye dues galat aate the. Ab monthly billing: start date se jitne mahine shuru hue × fee = billed, minus paid = baaki (zyada diya to "Advance").
- Lists bina order ke thi. Ab queue: overdue pehle, phir aaj ke, interested > naye > busy.
- Charts mein 0 wale din par bhi chhota bar dikhta tha (gumraah karta tha). Ab 0 = koi bar nahi, hover / tap par exact number.
- Tailwind v4 ki classes v3 CDN ke saath likhi thi — kai style lag hi nahi rahe the. Ab apna CSS, koi CDN Tailwind nahi.

### Jo pehle tha hi nahi, ab hai

- Lead edit / delete, payment / kaam / kharcha delete (galti sudharne ke liye; delete "soft" hai — Sheet mein `Deleted` mark hota hai, row nahi hat-ti).
- Har lead ki poori call history.
- Login yaad rehta hai (6 ghante tak koi activity na ho tab dobara PIN).
- Keshav ke liye "Aaj ki call queue" + call / WhatsApp button (WhatsApp mein ready message).
- Arjun ke liye "Aaj ka kaam": naye handover, aaj ke visits, dues, setup baaki.
- Client detail: payments, kaam ke updates, calls — tabs mein. Overpay par warning.
- Client **Edit**: package, monthly fee / deal amount, billing start-band date, kaam ka stage, visit, ads wallet — sab baad mein badal sakte hain.
- **Sales ko wapas bhejo:** deal cancel ho gayi ya galti se handover aa gaya to Arjun (ya Admin) reason ke saath client ko Sales ko wapas bhej sakte hain. Lead dobara call list mein (ya "Not interested" mein) chali jati hai, history mein reason dikhta hai, aur cancel deal Sales ke deals count mein nahi gini jati. Agar client ka payment entry ho chuka hai to wapas nahi bhej sakte — pehle Admin wo entry hataye.
- Admin: team performance table, top dues, activity feed, CSV export (Excel mein theek khulta hai, formula-injection se safe).
- Phone ka back button sheet band karta hai (app se bahar nahi jata), offline hone par message.
- Desktop par side menu, phone par neeche 4 tab.

---

## Settings jo badal sakte hain (`Code.gs` ke upar `CONFIG` mein)

- `SERVICES` — package ke naam aur monthly fee. Naam badlenge to purani leads mein purana naam hi rahega.
- `DAILY_CALL_TARGET` — Keshav ka roz ka call target (abhi 40).
- `SESSION_SECONDS`, `MAX_LOGIN_FAILS`, `LOCK_MINUTES` — login settings.
- `SOURCES`, `EXP_CATEGORIES`, `PAY_MODES`, `WORK_STAGES` — dropdown ki values.

Badlav ke baad har baar **Deploy → Manage deployments → Edit → New version** karna hai, warna purana code hi chalta rahega.

---

## Dhyan dene wali baatein

- Purana Apps Script code is repo mein nahi tha, isliye naya `Code.gs` likha gaya hai jo Sheet ke **column ke naam** padh kar kaam karta hai. Agar `setup()` ke baad koi purana data nahi dikh raha, to Sheet ke tab ke naam aur header row check karein — upar `CONFIG.SHEETS` mein naam jod dein.
- Galat PIN ka lock poori team par lagta hai (kisi ek user par nahi). Koi bahar wala baar-baar galat PIN dale to 15 minute sab ke liye login ruk sakta hai. Chhoti team ke liye ye theek trade-off hai.
- Repo public hai. Free GitHub plan par private repo se GitHub Pages nahi chalta, isliye public rakhna theek hai: code mein koi PIN ya password nahi hai, sab PIN Google Sheet mein hain. API URL frontend mein dikhega hi, lekin bina sahi PIN ke koi data nahi milta.
- Har save ke baad app poora (role ke hisaab ka) data dobara laata hai. Sheet mein hazaaron rows hone par ye thoda slow ho sakta hai; tab purani calls / kharcha ko alag "Archive" sheet mein move kar dein.
