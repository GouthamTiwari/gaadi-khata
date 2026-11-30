# Demo video script (target 2:45, hard limit 3:00)

Record in Chrome at http://localhost:3000 with Docker running and the ElevenLabs key in `.env` (natural voice + mixed-language listening). Two windows side by side if you can: a phone-sized Chrome window (DevTools device toolbar, 390 × 844) for the driver, a normal window for the owner. Before recording: `docker compose down -v` then `docker compose up -d` for clean demo data, sign out everywhere, pick English on the welcome screen. Speak naturally; real Hinglish and Telugu beat perfect English.

| Time | Screen | What happens | Voice-over (you) |
|---|---|---|---|
| 0:00–0:15 | Welcome screen | — | "India has about 3.5 million truck operators, and three in four run fewer than five trucks. Their drivers report every rupee as voice notes. The owner can't add them up. This is Gaadi Khata." |
| 0:15–0:30 | Welcome → language grid → back → **Try the demo → Driver Suresh** | Show the 10 languages briefly, then sign in with one tap | "It works in ten Indian languages. Owners create a fleet and get a join code; drivers join with it. For the demo, one tap." |
| 0:30–1:05 | Driver dashboard | Point at trip card, cash with you, diesel bar. **Hold the mic**: *"Nagpur cross kiya, 120 litre diesel bhara, 11,400 diya UPI se"* → card → Aisha reads it back → say **"haan"** → chime, cash drops | "The driver just talks. It reads it back in his language and saves only when he says haan." |
| 1:05–1:25 | Driver | Hold the mic: *"bara hazar, 80 liters petrol, PhonePe se"* → card ₹12,000 · 80 L · UPI → **"haan"** | "Mixing Hindi and English in one sentence is fine. That's how drivers actually speak." |
| 1:25–1:45 | Driver | Hold the mic: *"diesel 12000 ya 12500 yaad nahi"* → it asks "12,000 or 12,500?" → tap a chip → "haan" | "When it isn't sure, it asks. A wrong number is worse than a question." |
| 1:45–1:55 | Driver | Say *"ghar pe 3000 bheje"* → "trip or personal?" → tap Personal → not saved | "Personal spends never go into the trip account." |
| 1:55–2:25 | Gear → Sign out → **Try the demo → Owner Ramesh** → Today | KPI tiles, 7-day chart, truck cards (Lakshmi, Bahubali), diesel bar turning amber, recent activity. Tap **Today's account** → spoken summary | "The owner sees every rupee live: today, this week, each truck's balance and diesel, and gets flags for padded diesel or double tolls. Every evening, a spoken summary." |
| 2:25–2:40 | Ledger → ▶ on the first entry; Fleet → join code, tap a truck → rename / assign | The driver's original voice note plays | "Every entry keeps the original voice note, so disputes are settled by pressing play. Trucks get names, drivers can be removed in one tap." |
| 2:40–2:55 | GitHub README (or terminal with `docker compose up`) | — | "It runs with one command and no keys. Paid voices make it nicer, but if they go down it falls back to free ones. Built by Goutham Tiwari for Build for Bharat." |

Backup: if live speech misbehaves while recording, use **Type instead** for that line and say so ("same pipeline, typed").

Upload to YouTube as **Unlisted**, check the link opens in a private window, then send the link so the README and deck can be finalised.
