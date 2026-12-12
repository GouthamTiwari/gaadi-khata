# Gaadi Khata: the idea, the problem and the pitch

Study this before the finale. It explains what Gaadi Khata is, why it exists, who it is for, what it competes with, and how to answer the jury. The other two files cover how it is built (`2-tech.md`) and how every number is worked out (`3-numbers.md`).

---

## 1. The idea in one breath

> **Truck drivers already report every rupee they spend by voice. Gaadi Khata turns that voice into the owner's ledger, in the driver's own language, and checks it back with him before anything is saved.**

The driver holds one button and says *"dedh hazaar ka diesel daala aur toll pe saadhe teen sau diye"*. The app shows two entries (Diesel ₹1,500, Toll ₹350), reads them back in his language, and saves them only after he says *"haan"*. The owner sees it straight away, with the balance, any flags, the original voice note, and a spoken summary of the day.

**Name:** *gaadi* (truck) + *khata* (ledger). Every transporter keeps a *bahi khata*, the red-cloth account book; this is that book, kept by voice.

---

## 2. Why this idea (where it came from)

**What I noticed.** Small fleet owners don't run their trucks from an office. They run them from a phone. Every day the driver calls or sends WhatsApp voice notes: *"diesel dala 11,400"*, *"toll 350"*, *"police ko 200 diya"*. Those notes are the real ledger of the business. But a voice note can't be totalled, searched or checked. At the end of a trip the owner and driver sit down for the *hisaab* (settlement) and argue from memory.

**The insight.** The habit already exists: drivers already speak their spends. Nobody has to learn to type, fill a form or change how they work. The missing piece is turning speech into a ledger, and that is what voice AI makes possible now.

**My own reason.** I'm from Nizamabad, Telangana, on the routes in the sample data (Nizamabad → Vijayawada, Hyderabad → Nagpur). Say in your own words what you saw: someone you know who runs trucks, a driver's voice notes, a settlement argument. A true, short, personal line is worth more to a jury than any statistic. Write it here and practise it:

> *"…"*

---

## 3. The problem

### For the owner (1 to 10 trucks)
- **The cash is invisible while the trip runs.** The driver carries an advance (₹10,000 or more) and spends it all day on diesel, tolls, loading, repairs, food, and police and RTO stops.
- **Settlement is a fight.** The *hisaab* happens from memory and slips of paper. Short payments and *"maine nahi bola"* arguments are common.
- **Leaks go unnoticed.** Padded diesel bills, a toll entered twice, a big spend nobody asked about.
- **Profit is known late.** Whether a load paid is known weeks later, if ever, so bad loads are taken again.
- **Pricing by feel.** Loads are often taken on the spot market, on the phone with a broker, without counting the empty trip back, EMI, insurance or tyres.

### For the driver
- **No payslip.** Bhatta (daily allowance) and pay are spoken terms, counted at the end from memory.
- **Typing is hard.** Many drivers don't write comfortably in Hindi or Telugu script, and nobody types at a pump with one hand.
- **Being watched.** GPS and fuel sensors treat him as a suspect. If an app feels like a spy he stops using it.

### Why it matters
India's road freight is mostly carried by small operators. If their cash is visible and their settlements are fair, the business keeps more of what it earns, and the driver is paid what he is owed.

---

## 4. Who it is for, and how many

| | Who | What they need |
|---|---|---|
| **Owner** | Runs 1 to 10 trucks from a small town, by phone; would rather listen than read | Live balances, leaks caught, a spoken summary, a quick and fair settlement, "will this load pay?" |
| **Driver** | On the road for days with a cash advance; speaks Hindi, Telugu or a mix | Record a spend in 5 seconds, hear it confirmed, see his own cash and pay |

**Market (say the source with the number):**
- About **3.5 million** truck operators and about **12.5 million** trucks in India (Redseer, Dec 2024).
- About **65%** of owners run 1 to 5 trucks (TERI, 2022). Use this, not "75%": it is the better-sourced figure.
- Road carries about **two thirds** of India's freight; road freight is about **$154 billion** in 2025 (Nexdigm).

**First users:** small fleets in Telangana and Andhra Pradesh, then along the routes they run.

---

## 5. The solution, as the jury will see it

### The driver
1. Holds the big mic (or taps it) and speaks the spend, in any of 10 languages or a mix.
2. Sees cards: category, amount (Indian format, ₹1,50,000), litres, place, how it was paid.
3. Hears it read back in his language and script: *"डीज़ल, डेढ़ हज़ार रुपये, कैश। ठीक है?"*
4. Says *"haan"* or taps ✓ → saved, with a chime. *"nahi"* → nothing saved.
5. If anything is unclear the app asks instead of guessing: *"What were the 500 rupees for?"*, *"12,000 or 12,500?"*, *"cash or UPI?"*
6. Corrections by voice (*"nahi nahi, 800 nahi 100 tha"*) and cancels; nothing is ever deleted, only marked cancelled.
7. Sees his cash in hand, his bhatta so far, and what every litre of diesel saved earns him.

### The owner
- **Today:** spend today, cash with drivers, open trips, flags, a spoken *"Aaj ka hisaab"*.
- **Ask your khata:** asks by voice, *"How much diesel did Lakshmi use this month?"*, and hears the answer from his own data.
- **Bhaada check:** *"Pune se Indore 700 km, 32,000 bhaada, return khaali, faayda hoga?"* gets a verdict and the price to ask for.
- **Ledger** with the original voice note and the bill photo on every entry; **Map** (only if the driver shares his location); **Reports**; **Fleet** with paper reminders (insurance, permit, PUC, fitness); **Settle** a trip in one tap, then the driver confirms he got the money.

### The one idea behind the money features
**Fleet apps treat the driver as a suspect. Gaadi Khata pays the driver for honesty.** The diesel savings reward turns hidden money into open money; the diesel check is the owner's switch and says "check the truck first"; the driver's pay is counted daily and confirmed by him. (Details in `docs/WHY.md`.)

---

## 6. Why voice first (the Wispr Flow question)

- **The habit already exists:** drivers already talk; they don't type.
- **The moment is hands-busy:** at a pump or toll, phone in one hand.
- **Script is hard:** typing Hindi or Telugu is slow, and many drivers don't write comfortably.
- **Real speech mixes languages:** "dedh hazaar ka diesel, UPI se" is Hindi, English and a payment app in one sentence. A form can't hold that; the app understands it.
- **The voice note is the proof:** a dispute is settled by pressing play.
- **Voice out as well as in:** the app reads every entry back and speaks the summary, for drivers and owners who read with difficulty.
- **Typing is only a fallback:** if the mic is blocked, the network is noisy or there's no voice support, the same flow works by tapping or typing.

---

## 7. Competitive edge (be honest; juries check)

| Kind of product | Examples | What they do | Where Gaadi Khata differs |
|---|---|---|---|
| General shop ledgers | Khatabook, OkCredit | Typed credit and debit for shops | Made for trips: advance, diesel per km, settlement, bhatta; spoken in 10 languages; the driver records, not the owner |
| GPS / FASTag fleet apps | WheelsEye, BlackBuck, Fleetx | Track the truck with hardware, tolls, fuel | No hardware. Tracks the **cash**, not the truck. Treats the driver as a partner, not a suspect |
| Voice fleet tools | FleetSaathi and others | Some voice features exist | **Never say "nobody does voice".** Our edge is the confirm-before-save dialogue, native script in 10 languages, running with no paid keys, and the driver-side money (pay, reward, receipt) |
| WhatsApp voice notes | What owners use today | Free and familiar | Can't be totalled, searched or checked. We keep the habit and add the ledger |

**Our edges, in one line each:**
1. **Confirm before save:** nothing enters the ledger until the driver says yes. Trust is built in.
2. **Works with no paid service:** a tested rule parser, browser speech and SQLite. Paid AI is optional and only adds accuracy.
3. **10 languages, native script, mixed speech:** including Indian number words (dedh, dhai, saadhe, paune, lakh).
4. **Driver-side value:** his pay, his reward, his receipt, so he keeps using it.
5. **Owner-side value from his own numbers:** bhaada check and flags from his fleet's real bills, not national averages.

---

## 8. Risks and how they are handled (the jury's fourth 25%)

| Risk | How it is handled |
|---|---|
| Speech recognition fails (noise, accent, network) | Asks again, never guesses an amount; typing and a tap screen; optional ElevenLabs Scribe for mixed speech; the phone can still understand words with no network |
| AI makes up a number | The AI is optional and never the only reader: every AI answer is checked against a schema and the rule parser; if they disagree, the app asks the driver. Money maths (bhaada, pay, settlement) uses fixed rules, no AI |
| Paid services get costly or shut down | Everything runs without keys; remove the key and it falls back. Cost per entry is near zero |
| Drivers see it as surveillance | Diesel check is off-able, hidden from drivers, and "truck first"; savings reward; his pay is on his screen |
| Bad network on highways | Offline outbox: confirmed saves wait on the phone and send by themselves; a one-time key per save means a retry never saves twice |
| Data privacy | Each owner sees only his fleet; location only with the driver's consent and deletable; voice clips stay on our server unless a key-based feature is on |
| Fraud by recording less | Reward capped at 20% of the trip's diesel; unrecorded fills make the driver's own cash come up short |
| Adoption | Same habit as WhatsApp voice notes; free for one truck; Hindi-first, then Telugu and others |

---

## 9. Business and launch plan

- **Pilot:** 10 to 20 fleet owners in Nizamabad and Hyderabad, through transport associations, truck stands and fuel pumps.
- **Measure:** share of spends recorded by voice within an hour (target 80%), amounts correct (target 95%), settlement time (target under 10 minutes), how often the daily summary is used.
- **Pricing idea:** free for one truck, a small monthly fee per truck after that. The owner pays, because the owner saves the money.
- **Next:** a WhatsApp number drivers already know (send a voice note, get the read-back), then routes and associations outward.

---

## 10. How the finale is scored (from Scaler's mails) and where we score

**Round 1, mentors try it (out of 100):**

| Area | Weight | What to show |
|---|---|---|
| Build depth | 50% | Real working features: save, correct, cancel, settle, bhaada, reports, offline, two looks. 1,299 automated tests |
| Live reliability | 20% | Reset the demo data before you start. Use the phrases below. Show offline save and recovery |
| Voice-first flow | 15% | Do the whole entry by voice: speak, hear the read-back, say "haan". Show typing only as the fallback |
| User fit | 15% | Hindi and Telugu, native-script read-back, a separate voice language, big buttons, the Bahi Khata look |

**Round 2, investor jury (25% each):** problem and market (§3, §4), competitive edge (§7), technical depth (`2-tech.md`), risks (§8).

---

## 11. Pitch scripts

### 30 seconds
"India's small truck owners run their business on the driver's voice notes: diesel 11,400, toll 350. Those notes can't be totalled or checked, so every trip ends in an argument. Gaadi Khata turns the driver's voice into the owner's ledger, in his own language. He speaks, the app reads it back, and saves only when he says haan. The owner sees live balances, leaks and a spoken daily summary, and asks 'will this load pay?' before taking it. It runs with no paid services, and it pays the driver for honesty instead of spying on him."

### 3 minutes (demo order)
1. **Problem (20 s):** voice notes, settlement fights, leaks. One personal line (§2).
2. **Driver (60 s):** Raju in Telugu or Suresh in Hindi. Speak the reliable phrase. Read-back, "haan", chime, balance drops. Then a correction: *"nahi nahi, 350 nahi 300 tha"*.
3. **Owner (60 s):** Today with the new entry; play the voice note; a flag with its reason; *"Aaj ka hisaab"*; Ask your khata; bhaada check.
4. **Trust (20 s):** settle, then the driver confirms "I got it". The diesel reward: "we pay honesty".
5. **Why it works (20 s):** no keys needed, offline outbox, 10 languages, 1,299 tests.

### Most reliable phrases on stage
- Hindi: **"Dedh hazaar ka diesel daala aur toll pe saadhe teen sau diye."** Two entries: ₹1,500 and ₹350. Then answer "cash", then "haan".
- Telugu: **"డీజిల్ రెండు వేలు"** (diesel two thousand), or **"టోల్ కి మూడు వందల యాభై"** (toll three hundred fifty).
- Owner: **"Lakshmi Pune se Indore 700 km, 32,000 bhaada, return khaali, faayda hoga?"**

**Before you go on stage:** Owner → Settings → *Reset sample data*, so "today" has data, and switch the look you want to show.

---

## 12. Questions the jury may ask (short answers)

- **"Why not just WhatsApp?"** WhatsApp keeps the voice but not the numbers. We keep the voice note as proof and turn it into a ledger, balance, flags and settlement.
- **"What if the AI is wrong?"** Nothing is saved without the driver's yes, and he hears the numbers in his language. The money maths is fixed rules, not AI.
- **"What does it cost to run?"** Near zero per entry without keys: browser speech, our parser, SQLite. Paid voice is optional.
- **"Why would a driver use it?"** It shows his cash, counts his bhatta daily, pays him for saving diesel, and gives him a receipt at settlement. It is the first app that is about his money.
- **"Isn't the diesel check surveillance?"** It is the owner's switch, the driver never sees it, and it says "check the tyres, air filter and load first". The same screen pays him for saving.
- **"How do you know the bhaada answer is right?"** Every line shows where it came from: this truck's mileage, the fleet's own diesel price from recent bills, its own tolls and repairs per km from settled trips. Anything guessed is said to be guessed. (Known limit: helpers and per-trip pay are not modelled yet; research is under way.)
- **"Offline?"** Once the app is open, a confirmed save waits on the phone and sends itself when the network returns, with a one-time key so it is never saved twice.
- **"What's next?"** WhatsApp voice-note entry, helpers and per-trip pay in bhatta, reading the amount from bill photos, a pilot with 10 to 20 owners.

---

## 13. Honest limits (say them before they are found)

- Bhatta is per day at one rate; helpers, per-trip pay and local vs outstation rates are not modelled yet.
- Deep number understanding is built for Hindi, Telugu and English; the other 7 languages understand digits, spend names, payments, yes/no and corrections.
- The browser's own speech recognition needs the network on most phones; typing works offline.
- The app can't be opened for the first time with no network (no installable app, by choice).
- Location is "last seen while the app is open", not a GPS tracker.
- Bill photos are pictures; the amount is not read from them yet.
