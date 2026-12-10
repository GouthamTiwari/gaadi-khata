# Why the money features work the way they do

Notes for presenting Task 27: the bhaada check, the driver's bhatta and pay, the diesel savings reward (bachat inam), and the diesel check the owner can switch off.

## The one idea behind all four

**Fleet apps treat the driver as a suspect. Gaadi Khata pays the driver for honesty.**

The app only works if the driver keeps talking to it. If it feels like a spy, he stops recording, or records only what is safe, and the owner's numbers become useless. So every feature had to be worth something to the driver as well as the owner:

| Feature | What the owner gets | What the driver gets |
|---|---|---|
| Bhaada check | Never takes a load that loses money | Fewer trips that end in a fight about money |
| Bhatta and pay | No arguments at settlement | His pay counted every day, read out to him, confirmed by him |
| Bachat inam | Lower diesel spend | Extra money, paid openly |
| Diesel check switch | Decides for himself how strict to be | Never sees an accusation; the first suspect is the truck |

## 1. Bhaada check: "faayda hoga?"

**The problem.** Small owners take most loads on the spot market, often while still on the phone with a broker. They price by feel and forget the costs that are not on the bill that day: the empty trip back, the EMI and insurance that run every day, tyres and repairs, and the broker's cut.

**What it does.** The owner says *"Lakshmi, Pune se Indore 700 km, 32,000 bhaada, return khaali, faayda hoga?"* The app answers out loud with a verdict (good load, only just pays, or loses money), the loss or profit, the lowest price without a loss, and the price for a 10% margin. Every part of the cost is listed underneath. With no price said (*"kitna bhaada lu?"*), it gives the price to ask for.

**Why it is built this way**
- **It uses his own numbers, not national averages:** that truck's mileage, the fleet's own diesel price from recent bills, and its own tolls, repairs and road costs per km from settled trips. An owner trusts his own bills.
- **Fixed sums, no AI.** A load decision is money. The app can say "I don't know", but it can never make a number up. Each line says where it came from, and anything guessed is said aloud: diesel price assumed, days guessed at 350 km a day, EMI not set.
- **It gives a price, not just a yes or no,** because the owner is in the middle of bargaining and needs a number to say back.
- **The broker's cut is worked out properly.** Commission is a share of the bhaada itself, so the minimum price is solved for, not just added on.
- **By voice and by a form.** Voice for the phone call, and a short form when speaking is not handy. Both give the same answer.

## 2. Bhatta and pay

**The problem.** Drivers mostly work on spoken terms with no payslip. Bhatta (the daily allowance) is counted from memory at the end of a trip, and short payments and arguments are common.

**What it does**
- The owner sets a daily bhatta once.
- During a trip, the driver's screen shows days × rate and what settlement would mean today.
- The 🔊 button reads it out in his language.
- At settlement, bhatta is part of what is due.
- Afterwards the driver is asked "Did you get this money?" and his answer appears on the owner's screen.

**Why it is built this way**
- **It gives the driver a reason to open the app every day.** It's the first screen that is about *his* money, not the owner's.
- **Read aloud,** because many drivers read with difficulty.
- **Confirmed from both sides.** The owner settles, and the driver says he got it, like a receipt. Neither can later say "maine nahi bola".
- **Fixed at settlement.** If the owner changes the rate later, past trips keep the pay they were settled with.
- **Off by default.** An owner who pays bhatta another way leaves it at 0, and settlement works exactly as before.

## 3. Bachat inam: the diesel savings reward

**The problem.** It's an open secret that some diesel money becomes part of a driver's income, because wages are low. Owners know it. If an app only catches it, drivers stop using the app, and the owner loses the data along with the diesel.

**What it does.** Each truck already has a mileage target. When a trip uses less diesel than that target says, the litres saved × that trip's own price per litre × the owner's share (25% or 50%) is paid to the driver at settlement. During the trip he sees what each saved litre is worth to him. At the end he sees "Well done! 28 L saved: ₹1,300 reward" and hears it.

**Why it is built this way**
- **It turns hidden money into open money.** The driver can earn the same or more, legally. The owner still saves the other half, and nobody has to hide anything.
- **It can't be gamed by leaving fills out.** At most 20% of the trip's diesel counts as saved. More than that looks like a fill that was never said, so the owner sees a note to check the fills. Also, any fill the driver paid for that wasn't recorded makes his own cash come up short.
- **It uses the trip's own price, not a national rate,** so the reward matches what was really spent.
- **Worked out once, at settlement,** when the whole trip's diesel is known. During the trip the driver sees only the rate per litre, never a half-trip guess.

## 4. The diesel check is the owner's switch

**The problem.** A diesel alarm that fires on every fill treats an honest driver with a soft tyre the same as a thief.

**What it does**
- The owner chooses whether the app checks diesel at all.
- If it does, he chooses the margin: exact, +10% or +20%.
- A trip is marked only when its whole diesel goes above what it should need plus that margin.
- The note says *"Check the tyres, air filter and load first"*.
- Drivers never see these checks.

**Why it is built this way**
- **Every owner already knows how his trade works.** Some prefer to look away within a limit, some want it strict. The app doesn't decide that for him.
- **Whole trip, not each fill,** because one big fill before a long climb isn't a problem.
- **The truck first,** because a dirty air filter or a heavy load burns diesel too. The note starts a conversation, not an accusation.
- **Rewards and checks are separate switches.** An owner can reward savings without checking anything, or the other way round.

## Rules that hold for all four
- Money is whole rupees, never fractions.
- Nothing is ever deleted.
- Pay is fixed when a trip is settled.
- Every sum is shown with its parts.
- Every label and spoken line is in all ten languages.
- None of it needs a paid service; the app still starts with no keys.
- Reports, "Ask your khata" and the trip sheet all count bhatta and rewards the same way, so "earning" means the same thing on every screen.

## Questions judges may ask

**Won't drivers stop recording diesel to get a bigger reward?**
At most 20% of the trip's diesel counts as saved, and above that the owner is told to check the fills. A fill the driver paid for and didn't record also makes his cash come up short at settlement.

**Why not use AI for the bhaada check?**
Because it's money. The answer is a fixed sum over the owner's own records, with every part shown. AI would be faster to build, but it could invent a number, and one wrong zero ends the owner's trust.

**What about a brand-new fleet with no history?**
The app says what it doesn't know:
- Diesel price is assumed and labelled as assumed.
- Tolls and repairs are left out until the first trips are settled.
- EMI is counted only once the owner sets it.

**Isn't checking diesel surveillance?**
It's the owner's choice and can be switched off. The driver never sees it, and it suggests checking the truck first. The same screen pays the driver for saving.

**What if an owner doesn't want any of this?**
Everything is off or at 0 by default, apart from the diesel check he already had, and that is now gentler. Settlement then works exactly as before.

## A 60-second demo
1. **Owner, Today tab:** say *"Lakshmi Pune se Indore 700 km, 32,000 bhaada, return khaali, faayda hoga?"* The app says it loses money and to ask at least its minimum.
2. **Owner, Fleet tab:** show Trip money rules: ₹500 a day bhatta, 50% bachat, diesel check at +10%, and the switch.
3. **Driver Raju:** "My pay" shows bhatta so far and "every litre saved: ₹46 for you". Tap 🔊 to hear it.
4. **Owner:** settle the trip. Bhatta and reward are in the amount due.
5. **Raju:** "Well done! … reward". Tap **Yes, I got it**, and the owner sees "Driver says: money received".
