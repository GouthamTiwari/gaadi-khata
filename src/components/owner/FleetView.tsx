"use client";

// Owner "Fleet": the join code (copy / share), trucks (add, name, assign a
// driver, papers, start a trip, settle) and drivers (new PIN, remove).

import { useState, type FormEvent } from "react";
import {
  Button,
  Card,
  EmptyState,
  FieldError,
  Icon,
  ListGroup,
  ListRow,
  PinField,
  Sheet,
  StatusPill,
  TextField,
  TruckTitle,
  truckText,
} from "@/components/ui";
import { api } from "@/components/ui/api";
import { useLang } from "@/lib/i18n/LangProvider";
import type { MsgKey } from "@/lib/i18n/core";
import { formatInr } from "@/lib/money";
import { DOC_KINDS } from "@/lib/types";
import OwnerFrame from "./OwnerFrame";
import MoneyRules from "./MoneyRules";
import { useOwner, type FleetData } from "./OwnerContext";
import SettlePanel from "./SettlePanel";
import TripLinks from "./TripLinks";
import { cleanPlate, fleetErrorKey, parseMileage, parseWhole } from "./fleet-logic";

type FleetTruck = FleetData["trucks"][number];
type FleetDriver = FleetData["drivers"][number];

export default function FleetView() {
  const { t } = useLang();
  const { me } = useOwner();
  const [truckId, setTruckId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [driverId, setDriverId] = useState<number | null>(null);
  const [removing, setRemoving] = useState<FleetDriver | null>(null);

  return (
    <OwnerFrame title={t("tab.fleet")} subtitle={me?.fleet.name}>
      {(feed) => {
        const { fleet, drivers, trucks } = feed.fleet;
        const driverName = (id: number | null) => drivers.find((d) => d.id === id)?.name ?? null;
        const selected = trucks.find((tr) => tr.id === truckId) ?? null;
        const truckLabel = (id: number) => {
          const tr = trucks.find((x) => x.id === id);
          return tr ? (tr.name ?? tr.plate) : "";
        };
        return (
          <>
            <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem] lg:grid-rows-[auto_1fr]">
            <div className="lg:col-start-2 lg:row-start-1">
              <JoinCodeCard code={fleet.joinCode} fleetName={fleet.name} />
            </div>
            <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            <section className="flex min-w-0 flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-title2 font-semibold">{t("fleet.trucks")}</h2>
                <Button variant="plain" size="md" icon="plus" onClick={() => setAdding(true)}>
                  {t("fleet.addTruck")}
                </Button>
              </div>
              {trucks.length === 0 ? (
                <EmptyState icon="truck" title={t("fleet.noTrucks")} hint={t("fleet.noTrucksHint")} />
              ) : (
                <ul className="overflow-hidden rounded-gk-card bg-gk-surface">
                  {trucks.map((tr) => (
                    <ListRow
                      key={tr.id}
                      icon="truck"
                      label={<TruckTitle name={tr.name} plate={tr.plate} size="sm" />}
                      detail={
                        <span className="inline-flex items-center gap-1">
                          <Icon name="person" size={13} />
                          {driverName(tr.driverId) ?? t("fleet.noDriver")}
                        </span>
                      }
                      trailing={
                        <span className="flex shrink-0 items-center gap-2 text-caption text-gk-subtle">
                          {feed.docAlerts.some((a) => a.truckId === tr.id) && <Icon name="paper" size={18} label={t("doc.title")} className="text-gk-yellow" />}
                          {t(tr.openTrip ? "trip.onTrip" : "trip.none")}
                          <Icon name="chevron" size={18} className="text-gk-muted" />
                        </span>
                      }
                      onClick={() => setTruckId(tr.id)}
                    />
                  ))}
                </ul>
              )}
            </section>
            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-title2 font-semibold">{t("fleet.drivers")}</h2>
              {drivers.length === 0 ? (
                <EmptyState icon="people" title={t("fleet.noDrivers")} hint={t("fleet.noDriversHint")} />
              ) : (
                <ul className="overflow-hidden rounded-gk-card bg-gk-surface">
                  {drivers.map((d) => (
                    <ListRow
                      key={d.id}
                      icon="person"
                      label={d.name}
                      detail={
                        <span dir="ltr">
                          @{d.username}
                          {d.truckId ? ` · ${truckLabel(d.truckId)}` : ""}
                        </span>
                      }
                      trailing={
                        d.status === "removed" ? (
                          <StatusPill tone="neutral">{t("fleet.removed")}</StatusPill>
                        ) : (
                          <Icon name="chevron" size={18} className="text-gk-muted" />
                        )
                      }
                      disabled={d.status === "removed"}
                      onClick={() => setDriverId(d.id)}
                    />
                  ))}
                </ul>
              )}
            </section>
            </div>
            <div className="lg:col-start-2 lg:row-start-2">
              <MoneyRules rules={fleet.rules} />
            </div>
            </div>

            <TruckSheet truck={selected} drivers={drivers} onClose={() => setTruckId(null)} />
            <AddTruckSheet open={adding} onClose={() => setAdding(false)} />
            <DriverSheet
              driver={drivers.find((d) => d.id === driverId && d.status === "active") ?? null}
              onClose={() => setDriverId(null)}
              onRemove={(d) => {
                setDriverId(null);
                setRemoving(d);
              }}
            />
            <RemoveSheet driver={removing} onClose={() => setRemoving(null)} />
          </>
        );
      }}
    </OwnerFrame>
  );
}

// ---- join code -------------------------------------------------------------------

function JoinCodeCard({ code, fleetName }: { code: string; fleetName: string }) {
  const { t } = useLang();
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard (http, old browser): the code is on screen to read out.
    }
  }

  async function share() {
    try {
      await navigator.share({ title: fleetName, text: `${t("app.name")} · ${t("field.joinCode")}: ${code}` });
    } catch {
      // Cancelled by the user: nothing to do.
    }
  }

  return (
    <Card className="flex flex-col gap-4 bg-gradient-to-br from-gk-raised to-gk-surface">
      <div className="flex items-center gap-2 text-callout text-gk-subtle">
        <Icon name="key" size={18} />
        {t("field.joinCode")}
      </div>
      <p dir="ltr" className="text-center font-mono text-[clamp(2.25rem,12vw,3rem)] font-semibold tracking-[0.25em] text-gk-text" aria-live="polite">
        {code}
      </p>
      <p className="text-center text-callout text-gk-subtle">{t("auth.shareCode")}</p>
      <div className={`grid gap-2 ${canShare ? "grid-cols-2" : "grid-cols-1"}`}>
        <Button variant="secondary" icon={copied ? "check" : "copy"} onClick={() => void copy()}>
          {copied ? t("common.copied") : t("common.copy")}
        </Button>
        {canShare && (
          <Button variant="secondary" icon="share" onClick={() => void share()}>
            {t("common.share")}
          </Button>
        )}
      </div>
    </Card>
  );
}

// ---- one truck: driver, trip, settle ----------------------------------------------

function TruckSheet({ truck, drivers, onClose }: { truck: FleetTruck | null; drivers: FleetDriver[]; onClose: () => void }) {
  const { t } = useLang();
  const { feed, refresh } = useOwner();
  const [mode, setMode] = useState<"main" | "trip">("main");
  const [busyId, setBusyId] = useState<number | "none" | null>(null);
  const [error, setError] = useState<MsgKey | null>(null);
  const ownerTruck = truck ? feed?.trucks.find((tr) => tr.truck.id === truck.id) : undefined;
  const active = drivers.filter((d) => d.status === "active");

  function close() {
    setMode("main");
    setError(null);
    onClose();
  }

  async function assign(driverId: number | null) {
    if (!truck) return;
    setBusyId(driverId ?? "none");
    setError(null);
    const res = await api(`/api/fleet/trucks/${truck.id}`, "PATCH", { driverId });
    setBusyId(null);
    if (!res.ok) setError(fleetErrorKey(res.status, res.code));
    await refresh();
  }

  return (
    <Sheet
      open={truck !== null}
      onClose={close}
      title={truck ? <bdi>{truckText(truck.name, truck.plate)}</bdi> : undefined}
      closeLabel={t("common.close")}
    >
      {truck && mode === "trip" && <StartTripForm truckId={truck.id} onDone={() => setMode("main")} />}
      {truck && mode === "main" && (
        <div className="flex flex-col gap-5">
          <ListGroup header={t("fleet.assign")}>
            {[...active, null].map((d) => {
              const id = d?.id ?? null;
              return (
                <ListRow
                  key={id ?? "none"}
                  icon={d ? "person" : "xmark"}
                  label={d ? d.name : t("fleet.noDriver")}
                  selected={truck.driverId === id}
                  trailing={busyId === (id ?? "none") ? <span className="text-caption text-gk-subtle">…</span> : undefined}
                  disabled={busyId !== null}
                  onClick={() => void assign(id)}
                />
              );
            })}
          </ListGroup>
          {error && (
            <div role="alert">
              <FieldError>{t(error)}</FieldError>
            </div>
          )}

          {truck.openTrip ? (
            <section className="flex flex-col gap-3">
              <h3 className="flex flex-wrap items-center gap-x-2 text-title2 font-semibold">
                <bdi>{truck.openTrip.fromCity}</bdi>
                <Icon name="arrow" size={18} className="text-gk-subtle" />
                <bdi>{truck.openTrip.toCity}</bdi>
              </h3>
              <p className="-mt-2 text-callout text-gk-subtle" dir="auto">
                {truck.openTrip.distanceKm} km · {t("trip.advance")} {formatInr(truck.openTrip.advanceInr)}
              </p>
              <TripLinks tripId={truck.openTrip.id} />
              {ownerTruck && <SettlePanel truck={ownerTruck} onSettled={() => void refresh()} />}
            </section>
          ) : (
            <>
              <Button fullWidth icon="arrow" onClick={() => setMode("trip")}>
                {t("trip.start")}
              </Button>
              {ownerTruck?.trip && (
                <section className="flex flex-col gap-3">
                  <h3 className="text-callout text-gk-subtle">
                    {t("settle.closed")}: <bdi>{ownerTruck.trip.from_city}</bdi> → <bdi>{ownerTruck.trip.to_city}</bdi>
                  </h3>
                  <TripLinks tripId={ownerTruck.trip.id} />
                </section>
              )}
            </>
          )}
          <PapersForm key={`papers${truck.id}`} truckId={truck.id} docs={truck.docs} />
          <FixedCostForm key={`fixed${truck.id}`} truckId={truck.id} amount={truck.fixedMonthlyInr} />
          <RenameForm key={truck.id} truckId={truck.id} name={truck.name} />
        </div>
      )}
    </Sheet>
  );
}

/** The truck's friendly name: shown above the plate everywhere. Empty clears it. */
function RenameForm({ truckId, name }: { truckId: number; name: string | null }) {
  const { t } = useLang();
  const { refresh } = useOwner();
  const [value, setValue] = useState(name ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);
  const clean = value.trim().replace(/\s+/g, " ");
  const tooLong = [...clean].length > 24;
  const unchanged = clean === (name ?? "");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (tooLong || unchanged) return;
    setSaving(true);
    setError(null);
    const res = await api(`/api/fleet/trucks/${truckId}`, "PATCH", { name: clean === "" ? null : clean });
    setSaving(false);
    if (!res.ok) setError(fleetErrorKey(res.status, res.code));
    await refresh();
  }

  return (
    <form onSubmit={submit} className="flex items-end gap-2" noValidate>
      <div className="min-w-0 flex-1">
        <TextField
          label={t("fleet.truckName")}
          placeholder={t("fleet.truckNameHint")}
          maxLength={24}
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={tooLong ? t("fleet.truckName") : error ? t(error) : null}
        />
      </div>
      <Button
        type="submit"
        variant="secondary"
        size="md"
        disabled={unchanged || tooLong}
        loading={saving}
        loadingLabel={t("common.loading")}
      >
        {t("common.save")}
      </Button>
    </form>
  );
}

/** EMI, insurance, permit and the like per month: what the bhaada check counts for this truck. */
function FixedCostForm({ truckId, amount }: { truckId: number; amount: number }) {
  const { t } = useLang();
  const { refresh } = useOwner();
  const [value, setValue] = useState(amount > 0 ? String(amount) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);
  const clean = value.replace(/[\s,₹]/g, "");
  const n = clean === "" ? 0 : /^\d+$/.test(clean) ? Number(clean) : null;
  const bad = n === null || n > 999_999;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (bad || n === amount) return;
    setSaving(true);
    setError(null);
    const res = await api(`/api/fleet/trucks/${truckId}`, "PATCH", { fixedMonthlyInr: n });
    setSaving(false);
    if (!res.ok) setError(fleetErrorKey(res.status, res.code));
    await refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5" noValidate>
      <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <TextField
          label={t("fleet.fixedCost")}
          inputMode="numeric"
          dir="ltr"
          placeholder="60000"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          error={bad ? t("err.wholeRupees") : error ? t(error) : null}
        />
      </div>
      <Button type="submit" variant="secondary" size="md" disabled={bad || n === amount} loading={saving} loadingLabel={t("common.loading")}>
        {t("common.save")}
      </Button>
      </div>
      <p className="px-1 text-caption text-gk-subtle">{t("fleet.fixedCostHint")}</p>
    </form>
  );
}

/** Expiry dates of the truck's papers; an empty date means "not tracked". */
function PapersForm({ truckId, docs }: { truckId: number; docs: FleetTruck["docs"] }) {
  const { t } = useLang();
  const { refresh } = useOwner();
  const [values, setValues] = useState(() => DOC_KINDS.map((k) => docs[k] ?? ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);
  const changed = DOC_KINDS.some((k, i) => values[i] !== (docs[k] ?? ""));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = { docs: Object.fromEntries(DOC_KINDS.map((k, i) => [k, values[i] || null])) };
    const res = await api(`/api/fleet/trucks/${truckId}`, "PATCH", body);
    setSaving(false);
    if (!res.ok) setError(fleetErrorKey(res.status, res.code));
    await refresh();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <div>
        <h3 className="text-title2 font-semibold">{t("doc.title")}</h3>
        <p className="text-callout text-gk-subtle">{t("doc.hint")}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
        {DOC_KINDS.map((k, i) => (
          <TextField
            key={k}
            type="date"
            dir="ltr"
            min="2000-01-01"
            max="2099-12-31"
            label={t(`doc.${k}`)}
            value={values[i]}
            onChange={(e) => setValues((v) => v.map((old, n) => (n === i ? e.target.value : old)))}
          />
        ))}
      </div>
      {error && (
        <div role="alert">
          <FieldError>{t(error)}</FieldError>
        </div>
      )}
      <Button type="submit" variant="secondary" size="md" disabled={!changed} loading={saving} loadingLabel={t("common.loading")}>
        {t("common.save")}
      </Button>
    </form>
  );
}

function StartTripForm({ truckId, onDone }: { truckId: number; onDone: () => void }) {
  const { t } = useLang();
  const { refresh } = useOwner();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [km, setKm] = useState("");
  const [advance, setAdvance] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);
  const distanceKm = parseWhole(km, 1, 99_999);
  const advanceInr = parseWhole(advance, 0, 99_99_999);
  const valid = from.trim() !== "" && to.trim() !== "" && distanceKm !== null && advanceInr !== null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!valid) return;
    setSaving(true);
    setError(null);
    const res = await api("/api/fleet/trips", "POST", { truckId, fromCity: from.trim(), toCity: to.trim(), distanceKm, advanceInr });
    setSaving(false);
    if (!res.ok) {
      setError(fleetErrorKey(res.status, res.code));
      return;
    }
    await refresh();
    onDone();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <h3 className="text-title2 font-semibold">{t("trip.start")}</h3>
      <div className="grid grid-cols-2 gap-3">
        <TextField label={t("trip.from")} value={from} onChange={(e) => setFrom(e.target.value)} autoComplete="off" />
        <TextField label={t("trip.to")} value={to} onChange={(e) => setTo(e.target.value)} autoComplete="off" />
      </div>
      <TextField
        label={t("trip.distance")}
        inputMode="numeric"
        dir="ltr"
        value={km}
        onChange={(e) => setKm(e.target.value)}
        error={tried && distanceKm === null ? t("trip.distance") : null}
      />
      <TextField
        label={`${t("trip.advance")} (₹)`}
        inputMode="numeric"
        dir="ltr"
        value={advance}
        onChange={(e) => setAdvance(e.target.value)}
        error={tried && advanceInr === null ? t("err.wholeRupees") : null}
      />
      {error && (
        <div role="alert">
          <FieldError>{t(error)}</FieldError>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" onClick={onDone}>
          {t("common.back")}
        </Button>
        <Button type="submit" icon="check" loading={saving} loadingLabel={t("common.loading")}>
          {t("trip.start")}
        </Button>
      </div>
    </form>
  );
}

// ---- add a truck -------------------------------------------------------------------

function AddTruckSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLang();
  const { refresh } = useOwner();
  const [plate, setPlate] = useState("");
  const [name, setName] = useState("");
  const [mileage, setMileage] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);
  const kmpl = parseMileage(mileage);
  const plateOk = cleanPlate(plate).length >= 4;

  function close() {
    setPlate("");
    setName("");
    setMileage("");
    setTried(false);
    setError(null);
    onClose();
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!plateOk || kmpl === null) return;
    setSaving(true);
    setError(null);
    const res = await api("/api/fleet/trucks", "POST", { plate: cleanPlate(plate), mileageKmpl: kmpl, name: name.trim() || null });
    setSaving(false);
    if (!res.ok) {
      setError(fleetErrorKey(res.status, res.code));
      return;
    }
    await refresh();
    close();
  }

  return (
    <Sheet open={open} onClose={close} title={t("fleet.addTruck")} closeLabel={t("common.close")}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <TextField
          label={t("fleet.plate")}
          placeholder="MH12 AB 1234"
          dir="ltr"
          autoCapitalize="characters"
          autoComplete="off"
          value={plate}
          onChange={(e) => setPlate(e.target.value)}
          error={tried && !plateOk ? t("fleet.plate") : null}
        />
        <TextField
          label={t("fleet.truckName")}
          placeholder={t("fleet.truckNameHint")}
          maxLength={24}
          autoComplete="off"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label={t("fleet.mileage")}
          placeholder="3.5"
          inputMode="decimal"
          dir="ltr"
          value={mileage}
          onChange={(e) => setMileage(e.target.value)}
          error={tried && kmpl === null ? t("fleet.mileage") : null}
        />
        {error && (
          <div role="alert">
            <FieldError>{t(error)}</FieldError>
          </div>
        )}
        <Button type="submit" icon="plus" fullWidth loading={saving} loadingLabel={t("common.loading")}>
          {t("fleet.addTruck")}
        </Button>
      </form>
    </Sheet>
  );
}

// ---- one driver: new PIN, remove ---------------------------------------------------

interface DriverSheetProps {
  driver: FleetDriver | null;
  onClose: () => void;
  onRemove: (driver: FleetDriver) => void;
}

function DriverSheet({ driver, onClose, onRemove }: DriverSheetProps) {
  const { t } = useLang();
  return (
    <Sheet open={driver !== null} onClose={onClose} title={driver?.name} closeLabel={t("common.close")}>
      {driver && (
        <div className="flex flex-col gap-6">
          <NewPinForm key={driver.id} driver={driver} />
          <Button variant="destructive" icon="person-remove" fullWidth onClick={() => onRemove(driver)}>
            {t("fleet.removeDriver")}
          </Button>
        </div>
      )}
    </Sheet>
  );
}

/** For a driver who forgot his PIN: the owner sets a new one and tells him. */
function NewPinForm({ driver }: { driver: FleetDriver }) {
  const { t } = useLang();
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    if (!/^\d{4}$/.test(pin)) {
      setError("err.pinInvalid");
      return;
    }
    setSaving(true);
    setError(null);
    const res = await api(`/api/fleet/drivers/${driver.id}/pin`, "POST", { pin });
    setSaving(false);
    if (!res.ok) {
      setError(fleetErrorKey(res.status, res.code));
      return;
    }
    setSaved(true);
    setPin("");
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <PinField
        label={t("pin.new")}
        hint={t("pin.hint", { name: driver.name })}
        error={error ? t(error) : null}
        value={pin}
        onChange={setPin}
        autoComplete="new-password"
      />
      <Button type="submit" variant="secondary" loading={saving} loadingLabel={t("common.loading")} disabled={pin.length < 4}>
        {t("common.save")}
      </Button>
      <p role="status" className="flex items-center gap-1.5 text-callout text-gk-green empty:hidden">
        {saved && (
          <>
            <Icon name="check" size={18} />
            {t("pin.saved")}
          </>
        )}
      </p>
    </form>
  );
}

// ---- remove a driver ---------------------------------------------------------------

function RemoveSheet({ driver, onClose }: { driver: FleetDriver | null; onClose: () => void }) {
  const { t } = useLang();
  const { refresh } = useOwner();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);

  async function remove() {
    if (!driver) return;
    setSaving(true);
    setError(null);
    const res = await api(`/api/fleet/drivers/${driver.id}/remove`, "POST");
    setSaving(false);
    if (!res.ok) {
      setError(fleetErrorKey(res.status, res.code));
      return;
    }
    await refresh();
    onClose();
  }

  return (
    <Sheet
      open={driver !== null}
      onClose={() => {
        setError(null);
        onClose();
      }}
      title={t("fleet.removeDriver")}
    >
      {driver && (
        <div className="flex flex-col gap-4">
          <p className="text-body text-gk-text">{t("fleet.removeConfirm", { name: driver.name })}</p>
          {error && (
            <div role="alert">
              <FieldError>{t(error)}</FieldError>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" icon="person-remove" loading={saving} loadingLabel={t("common.loading")} onClick={() => void remove()}>
              {t("fleet.removeDriver")}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
