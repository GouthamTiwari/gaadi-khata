# Pitch deck text (judges read the words, not the pictures)

Build the PDF from this text: one heading + the bullets per slide. Keep every point as real text, not inside images. Replace anything in [brackets] with real numbers once you have them; never leave a bracket in the final PDF.

## Slide 1: Gaadi Khata
- The trucker's khata that listens.
- Drivers speak their spends in Hindi, Telugu or Hinglish. The owner gets a ledger, flags and a spoken daily summary.
- Theme: Livelihoods and small business. Built by Goutham Tiwari, Nizamabad, Telangana.

## Slide 2: The problem
- India has about 3.5 million truck operators; around 75% own fewer than five trucks (Redseer, Dec 2024).
- Drivers spend cash all day: diesel, tolls, loading, repairs, food, police and RTO stops.
- They report it as WhatsApp voice notes and phone calls, which the owner cannot total, search or check.
- Every trip ends in a messy settlement (hisaab); padded diesel bills and double tolls go unnoticed; trip profit is known weeks later.

## Slide 3: Who it is for, and how many
- Owners of 1 to 10 trucks: about 2.6 million small operators (75% of ~3.5 million).
- Their drivers: millions more, across about 12.5 million trucks.
- First users: small fleets in Telangana and Andhra Pradesh, then along the routes they run.

## Slide 4: The solution (one core flow, working)
- Driver holds one button and speaks: "Nagpur cross kiya, 120 litre diesel bhara, 11,400 diya UPI se."
- The app turns it into entries (category, amount, litres, place, payment), reads them back in his language, and saves only after he says "haan".
- Unclear? It asks back: "Baarah hazaar ya saadhe baarah hazaar?"
- Owner sees live balances, plays the original voice note for any entry, gets flags, hears a spoken summary, and settles a trip in one tap.

## Slide 5: Why voice first
- Drivers already talk; they don't type. The habit exists.
- Spends happen at a pump or toll, phone in one hand, at stops.
- Typing Hindi or Telugu script is slow; many drivers don't write comfortably.
- Real speech mixes three languages in one sentence; forms can't.
- The original voice note is the proof: disputes are settled by pressing play.

## Slide 6: How it handles the real world
- Noise or silence: asks again, keeps the mic ready, offers typing.
- Mixed languages and accents: no language menu needed for understanding.
- Misheard or missing amounts: never guesses; asks with two tappable options.
- Corrections and cancels by voice; nothing is deleted, only marked cancelled.
- Duplicates and personal spends: asks before saving.

## Slide 7: What it depends on, and what if it gets costly or stops
- Speech-to-text: the browser's built-in speech recognition (free, no key). If it is unavailable: the driver can type, and a server speech model can be plugged in.
- Understanding: a built-in rule parser written for Indian number words and trucking terms (free, runs on our server). An optional AI model improves hard sentences; if it is costly or down, the app falls back to the parser automatically.
- Voice read-back: the browser's built-in text-to-speech (free).
- Storage: SQLite in our own container; no paid database.
- Optional: a small fine-tuned model I trained for Hinglish and Telugu expense extraction can run on a laptop CPU, removing paid AI entirely.
- Result: the core product runs at near-zero cost per entry and keeps working if any paid service stops.

## Slide 8: Proof it works
- Parser test suite: [X of 58] test cases pass, covering number words (dedh lakh, saadhe gyarah hazaar, 11.4k), Telugu, corrections, cancels, silence and noise.
- [N] real voice notes recorded with local drivers: [accuracy result].
- Demo: [YouTube link]. Code: [GitHub link]. Live: [link].

## Slide 9: Launch plan
- Week 1–2: pilot with [10–20] fleet owners in Nizamabad and Hyderabad, recruited through transport associations, truck-stand offices and fuel pumps.
- Measure: share of spends recorded by voice within an hour (target 80%), correct amounts (target 95%), settlement time (target under 10 minutes), daily summary use.
- Next: a WhatsApp number drivers already know how to use (send a voice note, get a reply), so there is no app to install.
- Grow along truck routes and through transport associations; free for 1 truck, a small monthly fee per truck after that.

## Slide 10: The ask
- Feedback from transporters and fleet owners.
- Help reaching transport associations for the pilot.
- Contact: Goutham Tiwari · tiwgoutham@gmail.com · gouthamtiwari.dev
