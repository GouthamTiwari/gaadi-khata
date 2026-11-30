// English: the reference dictionary and the fallback for every other language.
// Its keys define MsgKey, so a key missing from any other dictionary is a type error.
//
// Rules for every dictionary:
// - Keys are flat strings, grouped by prefix: app, common, lang, welcome, demo,
//   auth, field, err, role, settings, tab, driver, mic, type, heard, confirm,
//   entry, empty, voice, key, unit, cat (one per Category in types.ts),
//   pay (one per PaymentMode), status, flag, owner, summary, ledger, fleet, trip, settle.
// - Short, everyday words a truck driver uses, not formal or literary ones.
// - Placeholders are {name}; every translation keeps the same placeholders.
// - Never an empty string.

export const en = {
  // App
  "app.name": "Gaadi Khata",
  "app.tagline": "Speak your spends. We keep the account.",

  // Common buttons and words
  "common.continue": "Continue",
  "common.back": "Back",
  "common.cancel": "Cancel",
  "common.close": "Close",
  "common.done": "Done",
  "common.retry": "Try again",
  "common.loading": "Loading…",
  "common.send": "Send",
  "common.yes": "Yes",
  "common.no": "No",
  "common.copy": "Copy",
  "common.copied": "Copied",

  // Language picker
  "lang.choose": "Choose your language",
  "lang.title": "Language",
  "lang.change": "Change language",

  // Welcome screen
  "welcome.signIn": "Sign in",
  "welcome.createFleet": "Create a fleet",
  "welcome.createFleetHint": "For truck owners",
  "welcome.joinFleet": "Join a fleet",
  "welcome.joinFleetHint": "For drivers, with your owner's code",
  "welcome.haveAccount": "Already have an account?",
  "welcome.newHere": "New here?",

  // One-tap demo accounts (V2_CONTRACT §3)
  "demo.title": "Try the demo",
  "demo.hint": "One tap. No sign-up.",
  "demo.owner": "Owner Ramesh",
  "demo.raju": "Driver Raju",
  "demo.suresh": "Driver Suresh",

  // Sign-up and join forms
  "auth.createButton": "Create fleet",
  "auth.joinButton": "Join",
  "auth.fleetCreated": "Your fleet is ready",
  "auth.shareCode": "Drivers join with this code",
  "auth.loginIntro": "Sign in with the username and 4-digit PIN you chose when you created or joined a fleet.",
  "auth.ownerIntro": "Set up your transport company. You'll get a join code to share with your drivers.",
  "auth.driverIntro": "Ask your owner for the 6-character join code. It is on the Fleet tab of the owner's app.",
  "auth.demoAccounts": "Demo accounts",
  "auth.demoTapToFill": "Tap one to fill in its username and PIN.",
  "auth.forgotPin": "Forgot your PIN? Join again with your owner's code and a new username.",
  "auth.shareCodeHelp": "Send this code to your drivers; they join with it. You can always find it on the Fleet tab.",
  "how.title": "How it works",
  "how.step1": "The owner creates a fleet and shares a join code.",
  "how.step2": "Drivers join and simply speak every spend.",
  "how.step3": "The owner sees the ledger, flags and a daily summary, live.",

  // Form fields
  "field.name": "Your name",
  "field.fleetName": "Fleet name",
  "field.fleetNameHint": "Your transport company's name",
  "field.username": "Username",
  "field.usernameHint": "3–20 small letters, numbers or _",
  "field.pin": "4-digit PIN",
  "field.pinNewHint": "Remember it. You need it to sign in.",
  "field.joinCode": "Join code",
  "field.joinCodeHint": "6 letters and numbers from your owner",

  // Form checks (before sending)
  "err.nameRequired": "Enter your name",
  "err.fleetNameRequired": "Enter your fleet's name",
  "err.usernameInvalid": "Use 3–20 small letters, numbers or _",
  "err.pinInvalid": "Enter all 4 digits",
  "err.joinCodeInvalid": "The code has 6 letters and numbers",

  // Server answers and other errors
  "err.wrongPin": "Wrong username or PIN",
  "err.locked": "Too many tries. Wait a minute.",
  "err.usernameTaken": "This username is taken. Try another.",
  "err.joinCodeNotFound": "No fleet has this code. Ask your owner.",
  "err.accountRemoved": "Your owner removed this account.",
  "err.network": "No network. Try again.",
  "err.server": "Something went wrong. Try again.",
  "err.loadFailed": "Couldn't load. Try again.",
  "err.staleData": "Couldn't refresh. Showing the last data.",

  // Roles and settings
  "role.owner": "Owner",
  "role.driver": "Driver",
  "settings.title": "Settings",
  "settings.account": "Account",
  "settings.signOut": "Sign out",
  "settings.notSignedIn": "You're not signed in",
  "settings.langSaveFailed": "Changed on this phone, but not saved to your account.",

  // Owner bottom tabs
  "tab.today": "Today",
  "tab.ledger": "Ledger",
  "tab.fleet": "Fleet",
  "tab.settings": "Settings",

  // Driver screen
  "driver.balance": "Cash with you",
  "cash.ownerOwesYou": "Owner owes you",
  "cash.overHint": "You spent {amount} more than your advance",
  "cash.paidByOwner": "Paid by owner (FASTag/card)",
  "cash.onCredit": "On credit",
  "cash.youOwe": "You owe {driver}",
  "cash.youOweDriver": "You owe the driver",
  "driver.truck": "Truck",
  "driver.trip": "Trip",

  // Mic button
  "mic.label": "Microphone",
  "mic.hold": "Hold to speak",
  "mic.release": "Let go to send",
  "mic.tapStop": "Tap to stop",
  "mic.starting": "Opening mic…",
  "mic.listening": "Listening…",
  "mic.thinking": "Understanding…",
  "mic.example": "Say: “120 litre diesel, 11,400 by UPI”",

  // Typing fallback
  "type.instead": "Type instead",
  "type.placeholder": "Type what you spent",
  "type.hide": "Hide typing",

  // What was heard
  "heard.youSaid": "You said",
  "heard.appAsks": "The app asks",

  // Read-back and confirm
  "confirm.title": "Is this right?",
  "confirm.yes": "Yes, save",
  "confirm.no": "No",
  "confirm.sayYesNo": "Say yes or no, or tap",
  "confirm.listening": "Listening for yes or no…",
  "confirm.reading": "Reading it out…",

  // After confirm
  "entry.saved": "Saved",
  "entry.savedCount": "{count} saved",
  "entry.discarded": "Not saved",
  "entry.saving": "Saving…",
  "entry.saveFailed": "Not saved. Tap Yes to try again.",
  "entry.micReady": "Mic is ready for the next spend",
  "entry.noAudio": "Voice note not kept on this phone",

  // Empty states
  "empty.noTruck": "No truck assigned",
  "empty.noTruckHint": "Ask your owner to assign you a truck.",
  "empty.noTrip": "No trip started",
  "empty.noTripHint": "Ask your owner to start a trip.",
  "empty.tripClosed": "This trip is closed",
  "empty.noEntries": "No entries yet",
  "empty.noEntriesHint": "Spends show up here when drivers speak.",

  // Voice problems
  "voice.unsupported": "Voice doesn't work in this browser. Please type.",
  "voice.blocked": "Mic permission is off. Please type.",
  "voice.noMic": "No microphone found. Please type.",
  "voice.empty": "Didn't hear anything. Speak again.",
  "voice.noisy": "Couldn't hear clearly. Say it again.",
  "voice.network": "Network problem. Try again or type.",
  "voice.insecure": "Voice needs a secure link. Please type for now.",
  "voice.language": "No voice typing for this language here. Please type.",
  "voice.noReadAloud": "This phone can't read aloud. Please read the screen.",
  "voice.playFailed": "Couldn't play the voice. Please read the text.",

  // Optional keys
  "key.notSet": "Key not set",
  "key.aiOff": "AI key not set. Using the built-in parser.",
  "key.voiceOff": "Voice key not set. Using the phone's voice.",

  // Entry card fields
  "field.amount": "Amount",
  "field.category": "Spent on",
  "field.quantity": "Quantity",
  "field.place": "Place",
  "field.payment": "Paid by",
  "field.vehicle": "Vehicle",
  "field.paidTo": "Paid to",
  "field.notSaid": "Not said",
  "unit.litre": "litre",
  "unit.tyre": "tyre",

  // Categories: one per CATEGORIES entry in src/lib/types.ts
  "cat.diesel": "Diesel",
  "cat.toll": "Toll",
  "cat.driver_advance": "Advance",
  "cat.loading_unloading": "Loading",
  "cat.repair": "Repair",
  "cat.food": "Food",
  "cat.police_rto": "Police / RTO",
  "cat.parking": "Parking",
  "cat.freight_received": "Freight received",
  "cat.other": "Other",

  // Payment modes: one per PAYMENT_MODES entry in src/lib/types.ts
  "pay.cash": "Cash",
  "pay.upi": "UPI",
  "pay.card": "Card",
  "pay.fastag": "FASTag",
  "pay.bank_transfer": "Bank",
  "pay.credit": "On credit",
  "pay.unknown": "Not said",

  // Entry status and flags
  "status.saved": "Saved",
  "status.cancelled": "Cancelled",
  "status.check": "Check",
  "flag.title": "Check these",
  "flag.count": "To check: {count}",
  "flag.diesel": "More diesel than this trip needs",
  "flag.toll": "Same toll twice in 10 minutes",
  "flag.bigSpend": "Spend above ₹20,000",

  // Owner: today and summary
  "owner.spentToday": "Spent today",
  "owner.tripBalance": "Trip balance",
  "owner.cashWithDriver": "Cash with driver",
  "summary.button": "Today's account",
  "summary.stop": "Stop",

  // Owner: ledger
  "ledger.time": "Time",
  "ledger.truck": "Truck",
  "ledger.driver": "Driver",
  "ledger.status": "Status",
  "ledger.play": "Play voice note",
  "ledger.stop": "Stop voice note",
  "ledger.noClip": "No voice note",
  "ledger.allTrucks": "All trucks",
  "ledger.onlyTruck": "Only this truck",

  // Owner: fleet
  "fleet.drivers": "Drivers",
  "fleet.trucks": "Trucks",
  "fleet.addTruck": "Add truck",
  "fleet.plate": "Truck number",
  "fleet.mileage": "Mileage (km per litre)",
  "fleet.assign": "Assign driver",
  "fleet.noDriver": "No driver",
  "fleet.removeDriver": "Remove driver",
  "fleet.removeConfirm": "Remove {name}? Their entries stay.",
  "fleet.removed": "Removed",
  "fleet.active": "Active",
  "fleet.noDrivers": "No drivers yet",
  "fleet.noDriversHint": "Share the join code with your drivers.",
  "fleet.noTrucks": "No trucks yet",
  "fleet.noTrucksHint": "Add your first truck.",

  // Owner: trips
  "trip.start": "Start trip",
  "trip.from": "From",
  "trip.to": "To",
  "trip.distance": "Distance (km)",
  "trip.advance": "Advance",
  "trip.onTrip": "On trip",
  "trip.none": "No trip",
  "trip.alreadyOpen": "This truck already has a trip running.",

  // Owner: settle
  "settle.title": "Settle trip",
  "settle.spends": "Spends",
  "settle.driverPaid": "Paid by driver",
  "settle.credit": "Still to pay (credit)",
  "settle.freight": "Freight received",
  "settle.earning": "Trip earning",
  "settle.driverReturns": "Driver returns {amount}",
  "settle.ownerPays": "Pay driver {amount}",
  "settle.nothingDue": "Nothing due",
  "settle.confirm": "Yes, close trip",
  "settle.closed": "Trip closed",
  "settle.failed": "Couldn't settle. Try again.",
  "settle.alreadyClosed": "This trip is already closed.",
  // Task 18: driver dialogue, fleet and settle screens
  "common.share": "Share",
  "common.save": "Save",
  "chip.trip": "Trip spend",
  "chip.personal": "Personal",
  "ask.sameOne": "Same one, don't save",
  "ask.newOne": "New one, save it",
  "ask.yesCancel": "Yes, cancel it",
  "ask.keepIt": "No, keep it",
  "ask.yesChange": "Yes, change it",
  "ask.notNow": "Not now",
  "ask.savedEntry": "Saved entry",
  "ask.changeTo": "Change to",
  "ask.unclear": "Didn't catch: “{text}”",
  "dlg.looking": "Looking at your entries…",
  "dlg.cancelling": "Cancelling…",
  "entry.cancelFailed": "Couldn't cancel. Try again.",
  "entry.oldCancelled": "Old entry cancelled",
  "entry.oldNotCancelled": "Old entry not cancelled. Please cancel it.",
  "voice.teluguFallback": "No Telugu voice on this phone. Reading in Hindi.",
  "flag.none": "All good",
  "err.plateTaken": "This truck number is already added.",
  "err.wholeRupees": "Whole rupees only, like 45000",
  "settle.confirmQ": "Close {plate} with freight {amount}? It can't be changed later.",
  // Task 21: dashboards and truck names
  "dash.day": "Day {day}",
  "dash.km": "{km} km",
  "dash.spent": "Spent",
  "dash.left": "Left",
  "dash.today": "Today",
  "dash.recent": "Recent entries",
  "dash.noEntries": "No entries on this trip yet.",
  "dash.nothingToday": "Nothing spent today.",
  "dash.dieselOf": "{used} L used of {allowed} L allowed",
  "dash.dieselHint": "Allowed for this trip = distance ÷ the truck's mileage. Filling more than this flags it for the owner.",
  "dash.nearLimit": "Near limit",
  "dash.overLimit": "Over limit",
  "dash.thisWeek": "This week",
  "dash.openTrips": "Open trips",
  "dash.last7": "Last 7 days",
  "dash.byCategory": "Spend by category",
  "dash.activity": "Recent activity",
  "dash.chartAlt": "Spend per day: {list}",
  "dash.toCheck": "To check",
  "fleet.truckName": "Truck name",
  "fleet.truckNameHint": "Optional, like Lakshmi",
  "fleet.editTruck": "Edit truck",
} as const;

export type MsgKey = keyof typeof en;

/** A complete dictionary: every key, every value a non-empty string. */
export type Dict = Record<MsgKey, string>;
