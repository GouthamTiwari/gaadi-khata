# Gaadi Khata: how every number is worked out

Every money number in the app is a **fixed sum over the owner's own records**, with no AI involved: the same input always gives the same answer, and every answer shows its parts. This page gives each formula, where its inputs come from, and a worked example.

Rules that hold everywhere:
- Money is **whole rupees**, never decimals.
- **Nothing is deleted.** A cancelled entry stays in the ledger, marked cancelled, and is left out of every total.
- **Only confirmed entries count.**
- Indian number format everywhere: ₹1,50,000.

The examples use round, made-up numbers so you can do them in your head.

---

## 1. The driver's cash (balance)

**What it answers:** how much of the owner's money is the driver holding right now?

```
cash with driver = advance at trip start
                 + extra advances during the trip (driver_advance entries)
                 − spends the driver paid himself
```

**Who paid a spend** comes from how it was paid:

| Payment said | Who paid | Driver's cash goes down? |
|---|---|---|
| Cash, UPI, or not said | The driver | Yes |
| FASTag, card, bank transfer | The owner (his wallet, his fuel card) | No |
| Credit (*udhaar*) | Nobody yet; the owner pays later | No |

Every spend still counts in the trip's total cost, whoever paid. **Freight received** is the owner's income: it counts in the trip's earnings but doesn't change the driver's cash.

If the driver has spent more than his advance, the screen says **"Owner owes you ₹X"**, never a negative number.

**Example:** advance ₹10,000. Diesel ₹6,000 cash, toll ₹500 UPI, toll ₹1,200 FASTag.
Cash with driver = 10,000 − 6,000 − 500 = **₹3,500** (the FASTag toll is the owner's). The trip's spends total ₹7,700.

---

## 2. Bhatta (the driver's daily allowance)

```
days      = days on the trip, counting the first day as 1
bhatta    = days × the owner's bhatta per day
```

- The owner sets the rate once (Fleet → Trip money rules). It starts at ₹0, which means off.
- During the trip the driver sees "Bhatta: 4 days × ₹500 = ₹2,000" and can hear it read out.
- **Frozen at settlement:** the rate, days and amount are stored with the trip, so changing the rate later never changes a past trip.

**Known limit** (research is under way, see `gaadi-khata-research-prompt-3.md`):
- one rate per day for the whole fleet;
- no helpers or cleaners;
- no per-trip pay;
- no local vs outstation difference.

Real pay often works differently. For example, a Hyderabad local Eicher trip costs about ₹15,000 with 1 driver and 2 helpers. Say this honestly if asked.

---

## 3. Bachat inam (the diesel savings reward)

**Idea:** when the truck uses less diesel than its mileage says it should, the driver gets a share of the money saved, openly.

```
should need (L)   = trip km ÷ the truck's mileage (km per litre), rounded down
used (L)          = litres said on fills
                    + fills said without believable litres, counted at the trip's own price
price per litre   = this trip's own average (₹ of fills with litres ÷ their litres)
saved (L)         = should need − used, but never more than 20% of "should need"
reward            = saved × price per litre × owner's share (e.g. 50%), rounded to ₹10
```

**The guards that stop gaming:**
- **A fill without litres still counts as diesel used,** at the trip's price. Leaving litres out never looks like saving.
- **A price per litre outside ₹60 to ₹130 is treated as misheard,** so it doesn't set the price.
- **At most 20% of the trip's diesel can count as saved.** Above that, the owner sees a note to check the fills: it looks like a fill that was never said.
- **An unrecorded fill the driver paid for** makes his own cash come up short at settlement.
- **Worked out once, at settlement,** when all the diesel is known. During the trip the driver sees only what each saved litre is worth to him: *price × share*, for example ₹92 × 50% = **₹46 per litre**.

**Example:** 500 km trip, truck mileage 3.5 km/l.
- Should need = 500 ÷ 3.5 = 142.86, so **142 L**.
- Used 130 L at an average of ₹92/L. Saved = 142 − 130 = 12 L. The cap is 20% of 142 = 28.4 L, so all 12 count.
- Reward at 50% = 12 × 92 × 0.5 = 552, rounded to **₹550**.
- The driver sees: "Well done! 12 L saved: ₹550 reward".

---

## 4. Settlement (closing a trip)

```
driver's pay     = bhatta + bachat reward
amount due       = cash with driver − driver's pay
                     positive → the driver gives this back to the owner
                     negative → the owner pays the driver this much
                     zero     → even
freight received = freight entries during the trip + freight typed in at settlement
trip earning     = freight received − all spends (whoever paid) − driver's pay
```

After settling, the trip is read-only. The driver's screen asks **"Did you get this money?"** and his answer ("got it" / "not yet") shows on the owner's screen, like a receipt from both sides.

**Example** (continuing the trips above):
- Cash with driver ₹3,500.
- Bhatta 4 days × ₹500 = ₹2,000; reward ₹550. Driver's pay = **₹2,550**.
- Amount due = 3,500 − 2,550 = **₹950**, which the driver gives back.
- Freight ₹45,000. Earning = 45,000 − 7,700 − 2,550 = **₹34,750**.

---

## 5. Flags: the owner's "to check" list

Fixed rules on confirmed entries. Each flag shows its reason.

| Rule | Fires when | Notes |
|---|---|---|
| **Diesel over mileage** | The trip's total diesel litres go above *should need × (1 + owner's margin)* | Whole trip, not each fill (one big fill before a climb is fine). The owner can switch it off and choose the margin: exact, +10% or +20%. The reason starts "Check the tyres, air filter and load first". **Drivers never see it** |
| **Toll repeat** | The same toll amount twice on the same truck within **10 minutes** | The later one is marked: it's the likely double entry |
| **Big spend** | One spend **above ₹20,000** (exactly ₹20,000 is fine) | |

**Example** (diesel check): 500 km at 3.5 km/l → should need 142 L. With a +10% margin the limit is 142 × 1.1 = 156.2, so **156 L**. A trip with 160 L is flagged; 150 L isn't.

**Before saving, not a flag:** the same category and amount on the same truck within **2 minutes** → the driver is asked *"same one, or a new one?"*

---

## 6. Bhaada check: "will this load pay?"

The owner says, for example, *"Lakshmi, Pune se Indore 700 km, 32,000 bhaada, return khaali, faayda hoga?"* or fills a short form. The app answers out loud with a **verdict**, the **profit or loss**, the **lowest price without a loss**, the **price for a 10% margin**, and every cost line.

### The formula
```
run km     = km one way, × 2 if the truck comes back empty
days       = what the owner said, or run km ÷ 350 km a day, rounded up (and said to be a guess)
diesel     = run km ÷ the truck's mileage × the fleet's own recent ₹ per litre
tolls      = run km × this fleet's own toll ₹ per km on settled trips
repairs    = run km × its own repair and tyre ₹ per km
other road = run km × its own other road costs ₹ per km (loading, police/RTO, parking…)
bhatta     = days × the bhatta per day
fixed      = the truck's monthly fixed cost (EMI, insurance, permit…) × days ÷ 30
running    = diesel + tolls + repairs + other + bhatta + fixed
broker     = commission % × the bhaada
total cost = running + broker
profit     = bhaada − total cost
```

### Verdict
- **Loses money:** profit below ₹0.
- **Only just pays:** profit below 10% of the bhaada.
- **Good load:** otherwise.
- **No price said** ("kitna bhaada lu?"): it gives the price to ask for.

### The prices it gives (rounded up to ₹500, the way people quote)
```
lowest without a loss = running ÷ (1 − commission share)
price for a 10% margin = running ÷ (1 − commission share − 0.10)
```
The broker takes a share **of the bhaada itself**, so the price is *solved for* rather than the commission being added on top. That's why it divides instead of adding.

### Where each input comes from (his own numbers, not national averages)

| Input | Source | If missing |
|---|---|---|
| Mileage | The chosen truck's km/l (Fleet) | The fleet's average truck, else 3.5 km/l |
| Diesel ₹/L | The fleet's own diesel fills with litres, last 60 days (else all time) | **₹90, and the answer says it's assumed** |
| Tolls, repairs, other ₹/km | This fleet's settled trips in the last 120 days: their spends ÷ their km | Left out, and the answer says so |
| Bhatta per day | Trip money rules | ₹0 |
| Fixed monthly | The truck's fixed cost (Fleet) | Not counted, and the answer says so |
| Days | What the owner said | 350 km a day, said to be a guess |

### Worked example (illustrative numbers)
Pune → Indore 700 km, return empty, bhaada ₹32,000, no broker. Truck 3.5 km/l, diesel ₹92/L, tolls ₹3/km, repairs ₹1.50/km, other ₹1/km, bhatta ₹500/day, fixed ₹45,000/month.

| Line | Sum | ₹ |
|---|---|---|
| Run km | 700 × 2 | 1,400 km |
| Days | 1,400 ÷ 350 | 4 (guessed) |
| Diesel | 1,400 ÷ 3.5 = 400 L × 92 | 36,800 |
| Tolls | 1,400 × 3 | 4,200 |
| Repairs | 1,400 × 1.5 | 2,100 |
| Other road | 1,400 × 1 | 1,400 |
| Bhatta | 4 × 500 | 2,000 |
| Fixed | 45,000 × 4 ÷ 30 | 6,000 |
| **Running cost** | | **52,500** |
| Profit at ₹32,000 | 32,000 − 52,500 | **−20,500 → loses money** |
| Lowest without a loss | 52,500 ÷ 1, rounded up to ₹500 | **52,500** |
| Price for a 10% margin | 52,500 ÷ 0.9 = 58,333 → | **58,500** |

With a 5% broker: lowest = 52,500 ÷ 0.95 = 55,263 → **₹55,500**; 10% margin = 52,500 ÷ 0.85 = 61,765 → **₹62,000**.

**Known gap:** you saw the app say about ₹17,000 where a real Hyderabad local Eicher trip costs about ₹15,000. Local trips, smaller trucks, helpers and per-trip pay aren't modelled separately yet. A Gemini deep-research prompt on pricing both is ready (`gaadi-khata-research-prompt-3.md`), and the formula will be updated from it.

---

## 7. Insurance and the other truck papers

The app does **no insurance pricing**. Insurance shows up in two places:

1. **Paper reminders.** For each truck the owner can save the expiry date of **insurance, fitness, permit and PUC**.
   - `days left = expiry date − today`
   - **30 days or less** → it appears under *Needs attention* on Today: "Lakshmi Insurance expires in 11 days", or "Toofan PUC expired 4 days ago".
   - Expired papers stay on the list until the date is updated.
2. **Fixed monthly cost.** The owner can enter one monthly figure per truck for EMI, insurance, permit and the like. The bhaada check spreads it over the trip's days (`× days ÷ 30`), so a load must also pay its share of the truck's running costs.

---

## 8. The owner's Today and Reports

| Number | How |
|---|---|
| **Spent today** | Confirmed spends since midnight (India time), whoever paid |
| **Last 7 days** | The same, per day, for the chart |
| **Cash with drivers** | Sum of each open trip's cash with driver (§1) |
| **Open trips** | Trucks with a running trip / all trucks |
| **Freight received** (Reports) | Freight entries and freight typed in at settlement, in the period |
| **Spent** (Reports) | Spends in the period |
| **Earning** (Reports) | Freight − spends − driver pay on trips settled in the period |
| **Cost per km** | Spends of trips **closed** in the period ÷ their km. Only whole trips, so a half-done trip never looks cheap |
| **km per litre** | Km of closed trips ÷ their diesel litres |
| **"Costly truck"** | A truck whose cost per km is well above the fleet's |

**Reports by date vs by trip:** totals and the chart count by the date of each entry. Trip measures (cost per km, km/l, trip earning) count only trips closed in the period, with all their entries. Every report says which one it is using.

---

## 9. "Today's account" (the spoken daily summary)

Confirmed entries since midnight:
- what each truck spent today (by its name, or a truck number said digit by digit, never "four thousand five hundred…");
- the total;
- how many entries need a check.

Amounts are spoken the way people say them (Hindi and Telugu in words). It's kept to about 90 spoken words (half a minute); trucks beyond that are "on screen". It's shown in the app language and spoken in the voice language.

---

## 10. Quick reference

| Constant | Value |
|---|---|
| Low confidence (field marked *Check*) | below 0.7 |
| Duplicate question window | 2 minutes |
| Toll repeat window | 10 minutes |
| Big spend | above ₹20,000 |
| Diesel margin choices | 0%, +10%, +20% |
| Reward cap | 20% of what the trip should need |
| Believable diesel price | ₹60 to ₹130 per litre |
| Reward rounding | ₹10 |
| Bhaada: km per day if not said | 350 |
| Bhaada: assumed diesel price | ₹90 per litre |
| Bhaada: "only just pays" below | 10% margin |
| Bhaada: price rounding | up to ₹500 |
| Bhaada history | diesel price 60 days, road costs 120 days |
| Paper reminder | 30 days before expiry |
| Longest saved transcript | 2,000 characters |
| Offline save dated at most | 7 days back |
