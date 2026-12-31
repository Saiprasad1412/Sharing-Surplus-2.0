"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { HandoffScanner } from "./handoff-scanner";
import {
  ArrowRight,
  ArrowUpRight,
  LayoutDashboard,
  Package,
  HandHeart,
  Truck,
  ClipboardList,
  ShieldCheck,
  Settings,
  Bell,
  LogOut,
  Sun,
  Moon,
  Menu,
  X,
  RefreshCw,
  Plus,
  CheckCircle2,
  Clock,
  Utensils,
  AlertTriangle,
  Search,
  MapPin,
  Inbox,
  FileText,
  HeartHandshake,
  Leaf,
  type LucideIcon,
} from "lucide-react";
import {
  api,
  Brand,
  Button,
  Notice,
  Field,
  Select,
  DonationCard,
  roles,
  fmt,
  when,
  cities,
  categories,
  diets,
  type User,
  type Donation,
  errorText,
} from "./components";
import type {
  Dashboard as Dash,
  Allocation,
  Message,
} from "../../../packages/shared/contracts";
function localTime(hours: number) {
  const d = new Date(Date.now() + hours * 3600000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
const iso = (f: FormData, n: string) =>
  new Date(String(f.get(n))).toISOString();
const val = (f: FormData, n: string) => String(f.get(n) ?? "");
const isDonor = (u: User) => u.role.endsWith("DONOR");
function Empty({ title, description }: { title: string; description: string }) {
  return (
    <div className="empty">
      <Inbox size={30} />
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}
function Metric({
  label,
  value,
  icon: I,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
}) {
  return (
    <div className="metric">
      <span className="metric-icon">
        <I size={20} />
      </span>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
function LocationFields({
  initial,
}: {
  initial?: { approxLat?: number | null; approxLng?: number | null };
}) {
  const [lat, L] = useState(initial?.approxLat?.toString() ?? ""),
    [lng, G] = useState(initial?.approxLng?.toString() ?? ""),
    [msg, M] = useState(""),
    [pending, P] = useState(false);
  const useLocation = () => {
    if (!navigator.geolocation) {
      M("Geolocation is unavailable. Use the manual city/area fields.");
      return;
    }
    P(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        L(p.coords.latitude.toFixed(2));
        G(p.coords.longitude.toFixed(2));
        M("Approximate location ready. Saving is optional.");
        P(false);
      },
      () => {
        M("Location not shared. Continue using the manual city and area.");
        P(false);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 },
    );
  };
  return (
    <div className="geo-box">
      <div className="panel-head">
        <div>
          <b>Approximate location (optional)</b>
          <p className="small muted">
            Used only for distance and radius matching. Coordinates are rounded
            to about a kilometre; not displayed in public listings.
          </p>
        </div>
        <Button kind="outline" disabled={pending} onClick={useLocation}>
          <MapPin size={16} />
          {pending ? "Locating..." : "Use my location"}
        </Button>
      </div>
      <div className="form-row">
        <Field label="Approximate latitude" name="approxLat" required={false}>
          <input
            type="number"
            name="approxLat"
            step=".01"
            min="-90"
            max="90"
            value={lat}
            onChange={(e) => L(e.target.value)}
          />
        </Field>
        <Field label="Approximate longitude" name="approxLng" required={false}>
          <input
            type="number"
            name="approxLng"
            step=".01"
            min="-180"
            max="180"
            value={lng}
            onChange={(e) => G(e.target.value)}
          />
        </Field>
      </div>
      {(lat || lng) && (
        <button
          className="text-button"
          type="button"
          onClick={() => {
            L("");
            G("");
            M("Location removed when you save.");
          }}
        >
          Clear location
        </button>
      )}
      {msg && (
        <p role="status" className="small">
          {msg}
        </p>
      )}
    </div>
  );
}

function FoodPhoto({
  initial,
  onChange,
}: {
  initial?: Donation;
  onChange: (v: string | null | undefined) => void;
}) {
  const [preview, P] = useState(
      initial?.photoKey ? "/api/donations/" + initial.id + "/photo" : "",
    ),
    [err, E] = useState(""),
    [busy, B] = useState(false);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    E("");
    B(true);
    try {
      if (
        !["image/jpeg", "image/png", "image/webp"].includes(f.type) ||
        f.size > 8 * 1024 * 1024
      )
        throw Error("Choose a JPEG, PNG or WebP file up to 8 MB.");
      const bmp = await createImageBitmap(f);
      if (bmp.width * bmp.height > 24000000) {
        bmp.close();
        throw Error("Image resolution is too large.");
      }
      const ratio = Math.min(1, 800 / Math.max(bmp.width, bmp.height)),
        canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bmp.width * ratio));
      canvas.height = Math.max(1, Math.round(bmp.height * ratio));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error("Image processing unavailable.");
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close();
      const data = canvas.toDataURL("image/webp", 0.8);
      if (data.length > 880000)
        throw Error("Image exceeds the local size limit after resizing.");
      P(data);
      onChange(data);
    } catch (e: unknown) {
      E(errorText(e));
    } finally {
      B(false);
    }
  };
  return (
    <div className="geo-box">
      <div className="panel-head">
        <div>
          <b>Food photograph (optional)</b>
          <p className="small muted">
            Use an illustrative demo image only. Photos are resized, re-encoded
            and do not certify food safety.
          </p>
        </div>
      </div>
      <input
        aria-label="Food photograph"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={pick}
        disabled={busy}
      />
      {busy && <p className="small">Preparing photo…</p>}
      {err && <Notice text={err} error />}
      {preview && (
        <div className="upload-preview">
          <img src={preview} alt="Food photo preview" />
          <Button
            kind="outline"
            onClick={() => {
              P("");
              onChange(null);
            }}
          >
            Remove photo
          </Button>
        </div>
      )}
    </div>
  );
}

function FoodConditionFields({
  prefix = "",
  initial,
}: {
  prefix?: string;
  initial?: Donation;
}) {
  const [category, setCategory] = useState(initial?.category ?? "COOKED");
  const [condition, setCondition] = useState("");
  const n = (key: string) => prefix + key;
  const cooked = category === "COOKED" || category === "BAKERY";
  const options = cooked
    ? [
        ["fresh", "Just prepared (within 30 minutes)"],
        ["earlier", "Prepared 1–2 hours ago"],
        ["custom", "Prepared earlier (choose time)"],
      ]
    : category === "PACKAGED"
      ? [["sealed", "Sealed, unopened package"]]
      : [["freshProduce", "Fresh and intact"]];
  const oldDate = initial
    ? new Date(
        +new Date(initial.consumeBy) -
          new Date(initial.consumeBy).getTimezoneOffset() * 60000,
      )
        .toISOString()
        .slice(0, 16)
    : undefined;
  return (
    <div className="form-stack">
      <div className="form-row three">
        <Field label="Food category" name={n("category")}>
          <select
            name={n("category")}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setCondition("");
            }}
          >
            {categories.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Food condition" name={n("condition")}>
          <select
            required
            name={n("condition")}
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
          >
            <option value="">Choose condition</option>
            {options.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        {condition === "custom" && (
          <Field
            label="Prepared at"
            name={n("preparedAt")}
            type="datetime-local"
            defaultValue={
              initial
                ? new Date(
                    +new Date(initial.preparedAt) -
                      new Date(initial.preparedAt).getTimezoneOffset() * 60000,
                  )
                    .toISOString()
                    .slice(0, 16)
                : undefined
            }
          />
        )}
        <Field
          label="Available until"
          name={n("consumeBy")}
          type="datetime-local"
          defaultValue={oldDate}
        />
      </div>
      <details className="conversation-details">
        <summary>Schedule pickup for later (optional)</summary>
        <Field
          label="Pickup opens"
          name={n("pickupFrom")}
          type="datetime-local"
          required={false}
          min={localTime(0)}
          defaultValue={
            initial && +new Date(initial.pickupFrom) > Date.now()
              ? new Date(
                  +new Date(initial.pickupFrom) -
                    new Date(initial.pickupFrom).getTimezoneOffset() * 60000,
                )
                  .toISOString()
                  .slice(0, 16)
              : undefined
          }
        />
        <p className="small muted">
          Food must already be prepared. For a future batch, save a draft and
          publish after preparation.
        </p>
      </details>
      <p className="small muted">
        Choose a time by which the food must be handed over and used. Pickup
        closes 15 minutes earlier.
        {category === "PACKAGED"
          ? " Check the original label and choose a time before its printed use-by date."
          : ""}
      </p>
    </div>
  );
}
function simpleFoodTiming(f: FormData, prefix = "", initial?: Donation) {
  const condition = val(f, prefix + "condition"),
    now = Date.now();
  const deadline = +new Date(val(f, prefix + "consumeBy"));
  const prepared =
    condition === "custom"
      ? +new Date(val(f, prefix + "preparedAt"))
      : condition === "fresh"
        ? now - 30 * 60000
        : condition === "earlier"
          ? now - 120 * 60000
          : now;
  const descriptions: Record<string, string> = {
    fresh: "Just prepared (within 30 minutes)",
    earlier: "Prepared 1–2 hours ago",
    custom: "Prepared earlier; donor specified time",
    sealed: "Sealed, unopened package",
    freshProduce: "Fresh and intact",
  };
  return {
    preparedAt: new Date(prepared).toISOString(),
    pickupFrom: new Date(
      val(f, prefix + "pickupFrom")
        ? +new Date(val(f, prefix + "pickupFrom"))
        : now,
    ).toISOString(),
    pickupUntil: new Date(deadline - 15 * 60000).toISOString(),
    consumeBy: new Date(deadline).toISOString(),
    storage: initial?.storage || "Not reported",
    temperature: descriptions[condition] || "Not reported",
    packaging:
      condition === "sealed"
        ? "Donor reports sealed and unopened"
        : initial?.packaging || "Not reported",
    allergens: initial?.allergens || "Not disclosed; check with donor",
    batch: initial?.batch || "",
  };
}
function DonationForm({
  user,
  run,
  busy,
  onSuccess,
  initial,
}: {
  user: User;
  run: (p: string, b: unknown) => Promise<boolean>;
  busy: boolean;
  onSuccess: () => void;
  initial?: Donation;
}) {
  const [photo, SetPhoto] = useState<string | null | undefined>(undefined);
  const [extraItems, setExtraItems] = useState<string[]>([]);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const draft =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "draft";
    const primary = {
      name: val(f, "name"),
      description: val(f, "description"),
      category: val(f, "category"),
      dietary: val(f, "dietary"),
      total: Number(f.get("total")),
      ...simpleFoodTiming(f, "", initial),
      location: val(f, "location"),
      city: val(f, "city"),
      area: val(f, "area"),
      photo,
      approxLat: val(f, "approxLat") ? Number(f.get("approxLat")) : null,
      approxLng: val(f, "approxLng") ? Number(f.get("approxLng")) : null,
      declaration: f.get("declaration") === "on",
      draft,
    };
    const items = [
      primary,
      ...extraItems.map((id) => ({
        ...primary,
        photo: undefined,
        name: val(f, id + "-name"),
        description: val(f, id + "-description"),
        category: val(f, id + "-category"),
        dietary: val(f, id + "-dietary"),
        total: Number(f.get(id + "-total")),
        ...simpleFoodTiming(f, id + "-"),
      })),
    ];
    const ok = await run(
      initial
        ? "donations/" + initial.id + "/edit"
        : extraItems.length
          ? "donations/group"
          : "donations",
      extraItems.length ? { items } : primary,
    );
    if (ok) onSuccess();
  };
  return (
    <form className="form-stack panel donation-form" onSubmit={submit}>
      <div className="form-title">
        <span className="step-icon">
          <Utensils />
        </span>
        <div>
          <h2>{initial ? "Review food details" : "Food details"}</h2>
          <p>
            Share only unused surplus food. Add multiple items with separate
            portions and availability times.
          </p>
        </div>
      </div>
      <Field label="Food name" name="name" defaultValue={initial?.name} />
      <Field label="Description" name="description">
        <textarea
          name="description"
          defaultValue={initial?.description}
          required
          minLength={5}
          maxLength={500}
          placeholder="Describe the food and portions."
        />
      </Field>
      <div className="form-row">
        <Field label="Dietary classification" name="dietary">
          <Select
            name="dietary"
            options={diets}
            defaultValue={initial?.dietary}
          />
        </Field>
        <Field
          label="Estimated servings"
          name="total"
          type="number"
          defaultValue={initial?.total}
          min={1}
          max={10000}
        />
      </div>
      <FoodConditionFields initial={initial} />
      {!initial &&
        extraItems.map((id, index) => (
          <section key={id} className="panel form-stack">
            <div className="panel-head">
              <h3>Food item {index + 2}</h3>
              <Button
                kind="outline"
                onClick={() =>
                  setExtraItems((items) => items.filter((i) => i !== id))
                }
              >
                Remove item
              </Button>
            </div>
            <Field label={"Food name " + (index + 2)} name={id + "-name"} />
            <Field label="Description" name={id + "-description"} />
            <div className="form-row">
              <Field label="Dietary classification" name={id + "-dietary"}>
                <Select name={id + "-dietary"} options={diets} />
              </Field>
              <Field
                label="Estimated servings"
                name={id + "-total"}
                type="number"
                min={1}
                max={10000}
              />
            </div>
            <FoodConditionFields prefix={id + "-"} />
          </section>
        ))}
      {!initial && (
        <Button
          kind="outline"
          disabled={extraItems.length >= 7}
          onClick={() =>
            setExtraItems((items) => [...items, crypto.randomUUID()])
          }
        >
          <Plus size={16} /> Add another food item
        </Button>
      )}
      <hr />
      <h3>Collection location</h3>
      <div className="form-row">
        <Field label="City" name="city">
          <Select
            name="city"
            options={cities}
            defaultValue={initial?.city ?? user.city}
          />
        </Field>
        <Field
          label="Area"
          name="area"
          defaultValue={initial?.area ?? user.area}
        />
      </div>
      <Field
        label="Private pickup address"
        name="location"
        defaultValue={initial?.location}
      />
      <LocationFields initial={initial} />
      <FoodPhoto initial={initial} onChange={SetPhoto} />
      <label className="checkbox-row">
        <input type="checkbox" name="declaration" required />
        <span>
          I declare all listed items are unused, unserved surplus food, and the
          declared condition and available-until time are accurate, and any
          packaged food is within its original label date. I understand this is
          not a safety certification.
        </span>
      </label>
      <div className="notice neutral">
        <ShieldCheck size={18} />{" "}
        <span>
          Local demonstration only. Use fictional food and addresses. Declared
          preparation and expiry must be consistent.
        </span>
      </div>
      <div className="form-actions">
        <button
          className="btn outline"
          type="submit"
          value="draft"
          disabled={busy}
        >
          Save draft
        </button>
        <button
          className="btn primary"
          type="submit"
          value="publish"
          disabled={busy}
        >
          {busy
            ? "Saving..."
            : extraItems.length
              ? "Publish " + (extraItems.length + 1) + " food items"
              : "Publish donation"}
          <ArrowRight size={17} />
        </button>
      </div>
    </form>
  );
}
function Conversation({
  allocation,
  user,
  busy,
}: {
  allocation: Allocation;
  user: User;
  busy: boolean;
}) {
  const [messages, M] = useState<Message[]>([]),
    [err, E] = useState(""),
    [body, B] = useState(""),
    [sending, S] = useState(false);
  const lock = useRef(false);
  const load = useCallback(async () => {
    try {
      M(await api<Message[]>("allocations/" + allocation.id + "/messages"));
      E("");
    } catch (e: unknown) {
      E(errorText(e));
    }
  }, [allocation.id]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [load]);
  const closed = ["COMPLETED", "CANCELLED", "REJECTED", "DISPUTED"].includes(
    allocation.status,
  );
  return (
    <div className="conversation">
      <div className="panel-head">
        <b>Allocation conversation</b>
        <button type="button" className="text-button" onClick={load}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      {err && <Notice text={err} error />}
      <div className="messages">
        {messages.length ? (
          messages.map((m) => (
            <div
              key={m.id}
              className={"message " + (m.sender.id === user.id ? "mine" : "")}
            >
              <small>
                {m.sender.name} · {when(m.createdAt)}
              </small>
              <p>{m.text}</p>
            </div>
          ))
        ) : (
          <p className="small muted">
            No messages yet. Use this for collection coordination only.
          </p>
        )}
      </div>
      {!closed && (
        <form
          className="message-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!body.trim() || lock.current) return;
            lock.current = true;
            S(true);
            try {
              await api("allocations/" + allocation.id + "/message", {
                text: body,
              });
              B("");
              await load();
            } catch (e: unknown) {
              E(errorText(e));
            } finally {
              S(false);
              lock.current = false;
            }
          }}
        >
          <input
            aria-label="Allocation message"
            value={body}
            maxLength={500}
            onChange={(e) => B(e.target.value)}
            placeholder="Write an in-app message…"
          />
          <Button type="submit" disabled={sending || busy || !body.trim()}>
            Send <ArrowRight size={16} />
          </Button>
        </form>
      )}
      <small className="muted">
        Local database only. No external messaging.
      </small>
    </div>
  );
}

function nextHandoffStep(
  a: Allocation,
  donor: boolean,
  recipient: boolean,
  volunteer: boolean,
) {
  switch (a.status) {
    case "RESERVED":
      return "Next: an approved volunteer accepts the pickup.";
    case "ASSIGNED":
      return volunteer
        ? "Next: open pickup directions, meet the donor and show your pickup QR."
        : donor
          ? "Next: meet the assigned volunteer and scan their pickup QR to confirm collection."
          : "Next: wait for the donor to confirm the volunteer’s pickup.";
    case "COLLECTED":
      return volunteer
        ? "Next: check the delivery address, open directions and start transit."
        : "Next: the volunteer travels to the delivery address.";
    case "IN_TRANSIT":
      return volunteer
        ? "Next: reach the recipient and mark arrived."
        : recipient
          ? "Next: receive the food and check the volunteer’s delivery QR."
          : "The volunteer is on the way to the recipient.";
    case "DELIVERED":
      return volunteer
        ? "Next: generate a delivery QR for the recipient to scan."
        : recipient
          ? "Next: scan the volunteer’s delivery QR and confirm receipt."
          : "Next: recipient confirms delivery.";
    case "COMPLETED":
      return "Complete: recipient confirmed receipt. All participants can download an acknowledgement.";
    default:
      return "This allocation is closed. Review the recorded status or report an incident.";
  }
}
function RecurringControls({
  d,
  run,
  busy,
}: {
  d: Donation;
  run: (p: string, b: unknown) => Promise<boolean>;
  busy: boolean;
}) {
  const [cadence, SetCadence] = useState(
    d.recurringSchedule?.cadence ?? "WEEKLY",
  );
  const [next, SetNext] = useState(
    d.recurringSchedule?.nextAt
      ? new Date(
          +new Date(d.recurringSchedule.nextAt) -
            new Date(d.recurringSchedule.nextAt).getTimezoneOffset() * 60000,
        )
          .toISOString()
          .slice(0, 16)
      : localTime(24),
  );
  return (
    <details className="conversation-details">
      <summary>
        {d.recurringSchedule?.active
          ? "Recurring draft scheduled"
          : "Repeat donation"}
      </summary>
      <div className="form-stack">
        {d.recurringSchedule?.active && (
          <p className="small muted">
            Next draft: {when(d.recurringSchedule.nextAt)}
          </p>
        )}
        <label className="field">
          <span>Repeat</span>
          <select
            aria-label="Repeat frequency"
            value={cadence}
            onChange={(e) => SetCadence(e.target.value)}
          >
            <option value="DAILY">Every day</option>
            <option value="WEEKLY">Every week</option>
          </select>
        </label>
        <label className="field">
          <span>Next draft time</span>
          <input
            aria-label="Next draft time"
            type="datetime-local"
            min={localTime(0)}
            value={next}
            onChange={(e) => SetNext(e.target.value)}
          />
        </label>
        <p className="small muted">
          Creates a new draft only. Review the fresh food details and confirm
          before publishing.
        </p>
        <div className="form-actions">
          <Button
            disabled={busy || !next || +new Date(next) <= Date.now()}
            onClick={() =>
              run("donations/" + d.id + "/recurring", {
                cadence,
                nextAt: new Date(next).toISOString(),
              })
            }
          >
            Save recurring schedule
          </Button>
          {d.recurringSchedule?.active && (
            <Button
              kind="outline"
              disabled={busy}
              onClick={() =>
                run("recurring/" + d.recurringSchedule!.id + "/pause", {})
              }
            >
              Pause schedule
            </Button>
          )}
        </div>
      </div>
    </details>
  );
}

function AllocationCard({
  a,
  user,
  run,
  busy,
}: {
  a: Allocation;
  user: User;
  run: (p: string, b: unknown) => Promise<boolean>;
  busy: boolean;
}) {
  const [messagesOpen, SetMessagesOpen] = useState(false);
  const [code, setCode] = useState("");
  const [received, SetReceived] = useState(String(a.quantity));
  const [failReason, setFailReason] = useState("");
  const [editDropoff, SetEditDropoff] = useState(false);
  const [dropoffInput, SetDropoffInput] = useState(a.dropoffAddress ?? "");
  const [challenge, setChallenge] = useState<{
    code: string;
    expiresAt: string;
    qr: string;
  } | null>(null);
  const [codeError, setCodeError] = useState("");
  const [codeBusy, setCodeBusy] = useState(false);
  const donor = a.donation.donorId === user.id,
    recipient = a.recipientId === user.id,
    volunteer = a.delivery?.volunteerId === user.id;
  const steps = [
      "RESERVED",
      "ASSIGNED",
      "COLLECTED",
      "IN_TRANSIT",
      "DELIVERED",
      "COMPLETED",
    ],
    position = steps.indexOf(a.status);
  const actions: [string, string][] = [];
  if (donor && a.status === "ASSIGNED")
    actions.push(["collect", "Confirm collection"]);
  if (volunteer && a.status === "COLLECTED")
    actions.push(["transit", "Start transit"]);
  if (volunteer && a.status === "IN_TRANSIT")
    actions.push(["arrive", "Mark arrived"]);
  if (recipient && a.status === "DELIVERED")
    actions.push(["confirm", "Confirm delivery"]);
  if ((donor || recipient) && ["RESERVED", "ASSIGNED"].includes(a.status))
    actions.push(["cancel", "Cancel reservation"]);
  if (recipient && ["COLLECTED", "IN_TRANSIT", "DELIVERED"].includes(a.status))
    actions.push(["reject", "Reject / report"]);
  const issueCode = async () => {
    setCodeBusy(true);
    setCodeError("");
    setChallenge(null);
    try {
      setChallenge(
        await api<{ code: string; expiresAt: string; qr: string }>(
          "allocations/" + a.id + "/custody-code",
          { kind: a.status === "ASSIGNED" ? "PICKUP" : "DROPOFF" },
        ),
      );
    } catch (e) {
      setCodeError(e instanceof Error ? e.message : "Could not generate code.");
    } finally {
      setCodeBusy(false);
    }
  };
  const needsCode = actions.some(
    ([action]) => action === "collect" || action === "confirm",
  );
  const canIssue = volunteer && ["ASSIGNED", "DELIVERED"].includes(a.status);
  return (
    <article className="panel tracking-card">
      <div className="handoff-next">
        <span className="eyebrow">
          {a.status === "COMPLETED" ? "HANDOFF COMPLETE" : "NEXT ACTION"}
        </span>
        <p>{nextHandoffStep(a, donor, recipient, volunteer)}</p>
      </div>
      <div className="panel-head">
        <div>
          <div className="eyebrow">
            ALLOCATION · {a.id.slice(0, 8).toUpperCase()}
          </div>
          <h3>{a.donation.name}</h3>
          <p className="muted small">
            {a.quantity} servings · {a.recipient.name} · {a.recipient.area}
          </p>
        </div>
        <span
          className={
            "tag " +
            (["CANCELLED", "REJECTED", "DISPUTED"].includes(a.status)
              ? "warning"
              : "")
          }
        >
          {fmt(a.status)}
        </span>
      </div>
      {position >= 0 ? (
        <div className="timeline">
          {steps.map((s, i) => (
            <div key={s} className={i <= position ? "completed" : ""}>
              <span>
                {i <= position ? (
                  <CheckCircle2 size={20} />
                ) : (
                  <span className="timeline-dot" />
                )}
              </span>
              <small>{fmt(s)}</small>
              {i <= position &&
                a.events?.filter((e) => e.state === s).at(-1) && (
                  <time className="step-time">
                    {when(
                      a.events.filter((e) => e.state === s).at(-1)!.createdAt,
                    )}
                  </time>
                )}
            </div>
          ))}
        </div>
      ) : (
        <Notice
          text={"This allocation is " + fmt(a.status).toLowerCase()}
          error
        />
      )}
      <div className="tracking-details">
        <div>
          <MapPin size={16} />
          <span>
            <b>Pickup</b>
            <br />
            {a.donation.location}
            {volunteer && a.status === "ASSIGNED" && a.donation.location && (
              <div className="form-stack pickup-directions">
                <a
                  className="btn outline"
                  href={
                    "https://www.google.com/maps/dir/?" +
                    new URLSearchParams({
                      api: "1",
                      destination: [
                        a.donation.location,
                        a.donation.area,
                        a.donation.city,
                        "India",
                      ]
                        .filter(Boolean)
                        .join(", "),
                    }).toString()
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MapPin size={16} /> Get pickup directions{" "}
                  <ArrowUpRight size={15} />
                </a>
                <small className="muted">
                  Opens Google Maps and shares the pickup address only when you
                  click. Confirm the address with the donor; demo addresses may
                  be fictional.
                </small>
              </div>
            )}
          </span>
        </div>
        <div>
          <Clock size={16} />
          <span>
            <b>Deadline</b>
            <br />
            {when(a.donation.pickupUntil)}
          </span>
        </div>
        <div>
          <Truck size={16} />
          <span>
            <b>Volunteer</b>
            <br />
            {a.delivery?.volunteer?.name ?? "Awaiting assignment"}
          </span>
        </div>
      </div>
      {(recipient || volunteer) && (
        <div className="panel form-stack">
          <h3>Delivery destination</h3>
          {a.dropoffAddress ? (
            <p>
              {a.dropoffAddress}, {a.recipient.area}, {a.recipient.city}
            </p>
          ) : (
            <Notice text="Recipient must add the private delivery address before transit." />
          )}
          {recipient &&
            ["RESERVED", "ASSIGNED", "COLLECTED"].includes(a.status) && (
              <>
                {editDropoff || !a.dropoffAddress ? (
                  <>
                    <label className="field">
                      <span>Delivery address</span>
                      <input
                        aria-label="Update delivery address"
                        value={dropoffInput}
                        onChange={(e) => SetDropoffInput(e.target.value)}
                        maxLength={200}
                      />
                    </label>
                    <Button
                      disabled={busy || dropoffInput.trim().length < 5}
                      onClick={async () => {
                        if (
                          await run(
                            "allocations/" + a.id + "/dropoff-address",
                            { dropoffAddress: dropoffInput.trim() },
                          )
                        )
                          SetEditDropoff(false);
                      }}
                    >
                      Save delivery address
                    </Button>
                  </>
                ) : (
                  <Button kind="outline" onClick={() => SetEditDropoff(true)}>
                    Edit delivery address
                  </Button>
                )}
              </>
            )}
          {volunteer &&
            a.dropoffAddress &&
            ["COLLECTED", "IN_TRANSIT"].includes(a.status) && (
              <>
                <a
                  className="btn outline"
                  href={
                    "https://www.google.com/maps/dir/?" +
                    new URLSearchParams({
                      api: "1",
                      destination: [
                        a.dropoffAddress,
                        a.recipient.area,
                        a.recipient.city,
                        "India",
                      ].join(", "),
                    }).toString()
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MapPin size={16} /> Get delivery directions{" "}
                  <ArrowUpRight size={15} />
                </a>
                <p className="small muted">
                  This link shares the destination only when clicked. Demo
                  addresses may be fictional.
                </p>
              </>
            )}
        </div>
      )}
      {canIssue && (
        <div className="panel form-stack custody-panel">
          <h3>
            {a.status === "ASSIGNED"
              ? "Pickup verification"
              : "Delivery verification"}
          </h3>
          <p className="small muted">
            Show this one-time code only to the handoff participant in person.
            This confirms custody, not food safety.
          </p>
          <Button type="button" disabled={busy || codeBusy} onClick={issueCode}>
            {challenge ? "Generate a new code" : "Generate handoff code"}
          </Button>
          {codeError && <Notice text={codeError} error />}
          {challenge && (
            <div className="custody-code">
              <img
                src={challenge.qr}
                alt="QR containing the handoff code"
                width={144}
                height={144}
              />
              <div>
                <strong data-testid="handoff-code">{challenge.code}</strong>
                <p className="small muted">
                  Expires {when(challenge.expiresAt)}. Enter the displayed code;
                  do not share it remotely.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
      {recipient && a.status === "DELIVERED" && (
        <label className="field">
          <span>Servings actually received</span>
          <input
            aria-label="Servings actually received"
            type="number"
            min={1}
            max={a.quantity}
            value={received}
            onChange={(e) => SetReceived(e.target.value)}
          />
          <small className="muted">
            If you received none, use Reject / report instead. Shortfalls go to
            the coordinator.
          </small>
        </label>
      )}
      {a.status === "COMPLETED" && (
        <p className="match-note">
          Received {a.confirmedQuantity ?? a.quantity} of {a.quantity} reserved
          servings.
        </p>
      )}
      {needsCode && (
        <div className="form-stack">
          <HandoffScanner onCode={setCode} />
          <label className="field">
            <span>One-time handoff code</span>
            <input
              aria-label="One-time handoff code"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              maxLength={14}
              placeholder="Code from volunteer"
            />
          </label>
          <p className="small muted">
            Confirm only after personally checking the handoff.
          </p>
        </div>
      )}
      <div className="form-actions">
        {actions.map(([action, label]) => (
          <Button
            key={action}
            kind={["cancel", "reject"].includes(action) ? "outline" : "primary"}
            disabled={
              busy ||
              (action === "confirm" &&
                (!Number.isInteger(Number(received)) ||
                  Number(received) < 1 ||
                  Number(received) > a.quantity)) ||
              (["collect", "confirm"].includes(action) &&
                code.replaceAll("-", "").length !== 12)
            }
            onClick={async () => {
              if (
                await run(
                  "allocations/" + a.id + "/" + action,
                  action === "confirm"
                    ? { code, received: Number(received) }
                    : action === "collect"
                      ? { code }
                      : {},
                )
              ) {
                setCode("");
                setChallenge(null);
              }
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {volunteer &&
        ["ASSIGNED", "COLLECTED", "IN_TRANSIT", "DELIVERED"].includes(
          a.status,
        ) && (
          <details className="conversation-details">
            <summary>Unable to complete this handoff?</summary>
            <div className="form-stack">
              <label className="field">
                <span>Reason</span>
                <select
                  aria-label="Failed handoff reason"
                  value={failReason}
                  onChange={(e) => setFailReason(e.target.value)}
                >
                  <option value="">Choose a reason</option>
                  {a.status === "ASSIGNED" ? (
                    <>
                      <option value="UNABLE_TO_COLLECT">
                        I cannot complete the pickup
                      </option>
                      <option value="DONOR_UNAVAILABLE">
                        Food or donor unavailable
                      </option>
                    </>
                  ) : (
                    <option value="UNABLE_TO_DELIVER">
                      Unable to complete delivery
                    </option>
                  )}
                  <option value="FOOD_CONCERN">Food condition concern</option>
                </select>
              </label>
              <p className="small muted">
                Only report after checking the situation. Food concerns or
                failed delivery go to the coordinator; never mark incomplete
                food as delivered.
              </p>
              <Button
                kind="outline"
                disabled={busy || !failReason}
                onClick={async () => {
                  if (
                    await run("allocations/" + a.id + "/fail-handoff", {
                      reason: failReason,
                    })
                  )
                    setFailReason("");
                }}
              >
                Report failed handoff
              </Button>
            </div>
          </details>
        )}
      {a.events
        ?.filter((e) => e.note)
        .slice(-2)
        .map((e, i) => (
          <p className="small muted" key={i}>
            {when(e.createdAt)}: {e.note}
          </p>
        ))}
      {(donor || recipient || volunteer) && (
        <>
          <details
            className="conversation-details"
            onToggle={(e) => SetMessagesOpen(e.currentTarget.open)}
          >
            <summary>Private allocation messages</summary>
            {messagesOpen && (
              <Conversation allocation={a} user={user} busy={busy} />
            )}
          </details>
          {a.status === "COMPLETED" && (
            <a
              className="btn outline"
              href={"/api/allocations/" + a.id + "/receipt.csv"}
              download
            >
              Download acknowledgement <FileText size={16} />
            </a>
          )}
        </>
      )}
    </article>
  );
}
function DiscoverWorkspace({
  user,
  run,
  busy,
  initialListingId,
  onReserved,
}: {
  user: User;
  run: (p: string, b: unknown) => Promise<boolean>;
  busy: boolean;
  initialListingId?: string;
  onReserved: () => void;
}) {
  const [items, I] = useState<Donation[] | null>(null),
    [err, E] = useState(""),
    [search, S] = useState(""),
    [cat, C] = useState("");
  const [qty, Q] = useState<Record<string, string>>({});
  const [selectedId, SetSelectedId] = useState(initialListingId ?? "");
  const [minServings, SetMinServings] = useState("");
  const [maxDistance, SetMaxDistance] = useState("");
  const [dropoffAddress, SetDropoffAddress] = useState("");
  const load = () =>
    api<Donation[]>("matches")
      .then(I)
      .catch((e) => E(e.message));
  useEffect(() => {
    load();
  }, []);
  const visible = items?.filter(
    (d) =>
      (!selectedId || d.id === selectedId) &&
      (!cat || d.category === cat) &&
      d.name.toLowerCase().includes(search.toLowerCase()) &&
      (!minServings || d.available >= Number(minServings)) &&
      (!maxDistance ||
        (d.distanceKm !== null &&
          d.distanceKm !== undefined &&
          d.distanceKm <= Number(maxDistance))),
  );
  return (
    <>
      {user.verification !== "VERIFIED" ? (
        <Notice
          text="A coordinator must verify the recipient account before you can reserve."
          error
        />
      ) : (
        <>
          {selectedId && (
            <div className="notice neutral">
              <span>
                Selected from discovery. Review availability, add the delivery
                address and reserve.
              </span>
              <Button kind="outline" onClick={() => SetSelectedId("")}>
                Show all food
              </Button>
            </div>
          )}
          <div className="filters">
            <div className="search-input">
              <Search size={18} />
              <input
                placeholder="Search available food"
                aria-label="Search donations"
                value={search}
                onChange={(e) => S(e.target.value)}
              />
            </div>
            <select
              aria-label="Category filter"
              value={cat}
              onChange={(e) => C(e.target.value)}
            >
              <option value="">All categories</option>
              {categories.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <Button kind="outline" onClick={load}>
              <RefreshCw size={16} /> Refresh
            </Button>
          </div>
          <details className="conversation-details">
            <summary>More filters</summary>
            <div className="form-row">
              <label className="field">
                <span>Minimum available servings</span>
                <input
                  type="number"
                  min={1}
                  aria-label="Minimum available servings"
                  value={minServings}
                  onChange={(e) => SetMinServings(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Maximum approximate distance</span>
                <select
                  aria-label="Maximum approximate distance"
                  value={maxDistance}
                  onChange={(e) => SetMaxDistance(e.target.value)}
                >
                  <option value="">Any / unknown</option>
                  <option value="2">2 km</option>
                  <option value="5">5 km</option>
                  <option value="10">10 km</option>
                  <option value="20">20 km</option>
                </select>
              </label>
            </div>
          </details>
          <div className="panel form-stack" id="delivery-location">
            <label className="field">
              <span>Delivery address</span>
              <input
                aria-label="Delivery address"
                value={dropoffAddress}
                onChange={(e) => SetDropoffAddress(e.target.value)}
                placeholder="Organization address / delivery point"
                maxLength={200}
              />
            </label>
            <p className="small muted">
              Use the exact destination in your selected city. Shared only with
              the assigned volunteer and coordinator.
            </p>
          </div>
          <p className="muted small">
            Match rank uses city, dietary compatibility, remaining capacity,
            collection window and consented approximate distance within your
            selected radius. Unknown distances remain visible. No street routing
            or safety verdict.
          </p>
          {err ? (
            <Notice text={err} error />
          ) : !items ? (
            <div className="skeleton" />
          ) : (
            <div className="card-grid">
              {visible?.map((d) => (
                <DonationCard d={d} key={d.id}>
                  {!dropoffAddress.trim() && (
                    <a href="#delivery-location" className="small text-button">
                      Add delivery address before reserving
                    </a>
                  )}
                  <div className="reserve-row">
                    <input
                      type="number"
                      aria-label={"Servings to reserve for " + d.name}
                      min={1}
                      max={Math.min(user.capacity, d.available)}
                      value={qty[d.id] ?? "1"}
                      onChange={(e) => Q({ ...qty, [d.id]: e.target.value })}
                    />
                    <Button
                      disabled={
                        busy ||
                        dropoffAddress.trim().length < 5 ||
                        Number(qty[d.id] ?? 1) < 1 ||
                        Number(qty[d.id] ?? 1) >
                          Math.min(user.capacity, d.available)
                      }
                      onClick={async () => {
                        if (
                          await run("donations/" + d.id + "/reserve", {
                            quantity: Number(qty[d.id] ?? 1),
                            requestKey: crypto.randomUUID(),
                            dropoffAddress: dropoffAddress.trim(),
                          })
                        )
                          onReserved();
                      }}
                    >
                      Reserve <ArrowRight size={16} />
                    </Button>
                  </div>
                </DonationCard>
              ))}
            </div>
          )}
          {visible?.length === 0 && (
            <Empty
              title={
                selectedId
                  ? "Selected listing is unavailable"
                  : "No matching food"
              }
              description={
                selectedId
                  ? "It may have been reserved, expired or not match your organization requirements. Choose Show all food."
                  : "New eligible donations in your city will appear here."
              }
            />
          )}
        </>
      )}
    </>
  );
}
function SecurityPanel({
  user,
  logout,
  run,
  busy,
}: {
  user: User;
  logout: () => Promise<void>;
  run: (p: string, b: unknown) => Promise<boolean>;
  busy: boolean;
}) {
  const [count, C] = useState<number | null>(null),
    [err, E] = useState(""),
    [working, W] = useState(false);
  useEffect(() => {
    api<{ active: number }>("auth/sessions")
      .then((d) => C(d.active))
      .catch((e) => E(e.message));
  }, []);
  const seed =
    user.email.startsWith("demo-") && user.email.endsWith("@example.invalid");
  const change = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (working) return;
    W(true);
    E("");
    try {
      if (val(f, "next") !== val(f, "confirm"))
        throw Error("New passwords do not match.");
      await api("auth/password", {
        current: val(f, "current"),
        next: val(f, "next"),
      });
      await logout();
    } catch (e: unknown) {
      E(errorText(e));
    } finally {
      W(false);
    }
  };
  const deactivate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (working) return;
    W(true);
    E("");
    try {
      await api("auth/deactivate", { password: val(f, "password") });
      await logout();
    } catch (e: unknown) {
      E(errorText(e));
    } finally {
      W(false);
    }
  };
  return (
    <section className="panel form-stack">
      <h3>Account security</h3>
      {err && <Notice text={err} error />}
      <div className="row">
        <span>
          <b>
            {count === null ? "Active sessions" : count + " active session(s)"}
          </b>
          <small>
            Sign out all other sessions, keeping this device signed in.
          </small>
        </span>
        <Button
          kind="outline"
          disabled={busy}
          onClick={async () => {
            if (await run("auth/sessions/revoke", {})) C(1);
          }}
        >
          Revoke others
        </Button>
      </div>
      {seed ? (
        <p className="small muted">
          Demo credentials are fixed. Create your own fictional account to test
          password changes and deactivation.
        </p>
      ) : (
        <>
          <details>
            <summary>Change password</summary>
            <form className="form-stack" onSubmit={change}>
              <Field label="Current password" name="current" type="password" />
              <Field
                label="New password (10+ characters)"
                name="next"
                type="password"
              />
              <Field
                label="Confirm new password"
                name="confirm"
                type="password"
              />
              <p className="small">
                Updating your password signs out every session.
              </p>
              <Button type="submit" disabled={working}>
                Change password & sign out
              </Button>
            </form>
          </details>
          {user.role !== "ADMIN" && (
            <details>
              <summary>Deactivate account</summary>
              <p>
                You can request coordinator restoration later. Food traceability
                records are retained. Resolve active allocations before
                deactivation.
              </p>
              <form className="form-stack" onSubmit={deactivate}>
                <Field
                  label="Confirm password"
                  name="password"
                  type="password"
                />
                <label className="checkbox-row">
                  <input type="checkbox" required />I understand this pauses
                  account access and withdraws available listings.
                </label>
                <Button kind="outline" type="submit" disabled={working}>
                  Deactivate and sign out
                </Button>
              </form>
            </details>
          )}
        </>
      )}
      <p className="small muted">
        Hard deletion/anonymization and external recovery require policy review
        and verified identity.
      </p>
    </section>
  );
}

function ContributionChart({ allocations }: { allocations: Allocation[] }) {
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - i), 1),
    );
    return {
      key: d.toISOString().slice(0, 7),
      label: new Intl.DateTimeFormat("en-IN", {
        month: "short",
        timeZone: "UTC",
      }).format(d),
      servings: 0,
      deliveries: 0,
    };
  });
  for (const a of allocations) {
    if (a.status !== "COMPLETED") continue;
    const completed = a.events?.find((e) => e.state === "COMPLETED");
    if (!completed) continue;
    const month = months.find((m) => m.key === completed.createdAt.slice(0, 7));
    if (month) {
      month.servings += a.confirmedQuantity ?? a.quantity;
      month.deliveries++;
    }
  }
  const max = Math.max(1, ...months.map((m) => m.servings));
  const total = months.reduce((sum, m) => sum + m.servings, 0);
  const deliveries = months.reduce((sum, m) => sum + m.deliveries, 0);
  return (
    <div className="analytics-grid">
      <section
        className="panel analytics-chart"
        aria-label="Confirmed contribution by month"
      >
        <div className="panel-head">
          <div>
            <span className="eyebrow">LAST SIX MONTHS</span>
            <h3>Confirmed contribution</h3>
            <p className="small">
              Servings from recipient-confirmed deliveries · latest 100
              role-visible allocations
            </p>
          </div>
          <span className="tag">Actual demo records</span>
        </div>
        <div className="bars">
          {months.map((m) => (
            <div
              className="bar-group"
              key={m.key}
              aria-label={m.label + ": " + m.servings + " servings"}
            >
              <span className="bar-value">{m.servings}</span>
              <div className="bar-track">
                <div
                  className="bar-fill"
                  style={{
                    height:
                      Math.max(m.servings ? 4 : 1, (100 * m.servings) / max) +
                      "%",
                  }}
                />
              </div>
              <small>{m.label}</small>
            </div>
          ))}
        </div>
        {total === 0 && (
          <p className="muted small">
            No completed servings in this period yet. New confirmed deliveries
            will appear automatically.
          </p>
        )}
      </section>
      <section className="panel analytics-summary">
        <span className="step-icon">
          <Leaf size={23} />
        </span>
        <span className="eyebrow">CONFIRMED ONLY</span>
        <strong>{total.toLocaleString("en-IN")}</strong>
        <span>Servings redistributed</span>
        <hr />
        <strong className="secondary-total">{deliveries}</strong>
        <span>Completed allocations</span>
        <p className="small">
          No estimated emissions until food weight and a reviewed methodology
          are available.
        </p>
      </section>
    </div>
  );
}

export function Workspace({
  user,
  onUser,
  logout,
  theme,
  toggle,
  initialTab = "overview",
  initialListingId,
}: {
  initialTab?: string;
  initialListingId?: string;
  user: User;
  onUser: (u: User) => void;
  logout: () => Promise<void>;
  theme: boolean;
  toggle: () => void;
}) {
  const [editing, Edit] = useState<Donation | null>(null);
  const [dash, D] = useState<Dash | null>(null),
    [tab, T] = useState(initialTab),
    [busy, B] = useState(false),
    [error, E] = useState(""),
    [notice, N] = useState(""),
    [mobile, M] = useState(false);
  const lock = useRef(false);
  const refresh = useCallback(async () => {
    try {
      const d = await api<Dash>("dashboard");
      D(d);
      onUser(d.user);
    } catch (e: unknown) {
      E(errorText(e));
    }
  }, [onUser]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 20000);
    return () => clearInterval(timer);
  }, [refresh]);
  const run = async (p: string, b: unknown) => {
    if (lock.current) return false;
    lock.current = true;
    B(true);
    E("");
    N("");
    try {
      await api(p, b);
      N("Saved successfully.");
      await refresh();
      return true;
    } catch (e: unknown) {
      E(errorText(e));
      return false;
    } finally {
      lock.current = false;
      B(false);
    }
  };
  const setTab = (v: string) => {
    T(v);
    window.history.replaceState(
      window.history.state,
      "",
      v === "overview" ? "/workspace" : "/workspace/" + v,
    );
    window.scrollTo({ top: 0, behavior: "auto" });
  };
  const go = (v: string) => {
    if (v !== "create") Edit(null);
    setTab(v);
    E("");
    N("");
    M(false);
  };
  const donor = isDonor(user),
    rec = user.role === "RECIPIENT",
    vol = user.role === "VOLUNTEER",
    admin = user.role === "ADMIN";
  const nav = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    ...(donor
      ? [
          { id: "create", label: "New donation", icon: Plus },
          { id: "donations", label: "My donations", icon: Package },
        ]
      : []),
    ...(rec
      ? [
          { id: "discover", label: "Find food", icon: Search },
          { id: "requests", label: "Food requests", icon: HandHeart },
        ]
      : []),
    ...(vol ? [{ id: "jobs", label: "Available pickups", icon: Truck }] : []),
    {
      id: "tracking",
      label: vol ? "My deliveries" : "Delivery tracking",
      icon: ClipboardList,
    },
    ...(admin
      ? [
          { id: "donations", label: "Donation monitoring", icon: Package },
          { id: "verify", label: "Account verification", icon: ShieldCheck },
          { id: "audit", label: "Audit log", icon: FileText },
        ]
      : []),
    { id: "notifications", label: "Notifications", icon: Bell },
    { id: "incidents", label: "Safety & support", icon: AlertTriangle },
    { id: "profile", label: "Profile & settings", icon: Settings },
  ];
  const titles: Record<string, string> = {
    overview: "Your overview",
    create: "Create a donation",
    donations: admin ? "Donation monitoring" : "My donations",
    discover: "Discover eligible food",
    requests: "Food requests",
    jobs: "Available pickups",
    tracking: "Delivery tracking",
    verify: "Account verification",
    audit: "Audit log",
    notifications: "Notifications",
    incidents: "Safety & support",
    profile: "Profile & settings",
  };
  const unread = dash?.notifications.filter((x) => !x.readAt).length ?? 0;
  const activeAllocations =
    dash?.allocations.filter((a) =>
      ["RESERVED", "ASSIGNED", "COLLECTED", "IN_TRANSIT", "DELIVERED"].includes(
        a.status,
      ),
    ) ?? [];
  const ongoing = activeAllocations.find((a) =>
    vol ? a.delivery?.volunteerId === user.id : true,
  );
  const sortedAllocations = [...(dash?.allocations ?? [])].sort(
    (a, b) =>
      Number(activeAllocations.some((x) => x.id === b.id)) -
      Number(activeAllocations.some((x) => x.id === a.id)),
  );
  return (
    <div className="workspace">
      <aside className={"sidebar " + (mobile ? "mobile-open" : "")}>
        <Brand />
        <div className="workspace-role">
          <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
          <div>
            <b>{user.name}</b>
            <small>{roles[user.role]}</small>
          </div>
        </div>
        <div className="sidebar-label">WORKSPACE</div>
        <nav aria-label="Workspace navigation">
          {nav.map(({ id, label, icon: I }) => (
            <button
              key={id}
              className={tab === id ? "selected" : ""}
              aria-current={tab === id ? "page" : undefined}
              onClick={() => go(id)}
            >
              <I size={18} />
              <span>{label}</span>
              {id === "notifications" && unread > 0 && <i>{unread}</i>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Link href="/">
            <ArrowUpRight size={18} /> Public website
          </Link>
          <button onClick={() => logout().catch((e) => E(e.message))}>
            <LogOut size={18} /> Sign out
          </button>
        </div>
      </aside>
      {mobile && (
        <button
          type="button"
          className="workspace-overlay"
          aria-label="Close navigation"
          onClick={() => M(false)}
        />
      )}
      <main className="workspace-main">
        <div className="workspace-bar">
          <button
            className="icon-btn workspace-menu"
            aria-label={mobile ? "Close workspace menu" : "Open workspace menu"}
            aria-expanded={mobile}
            onClick={() => M((v) => !v)}
          >
            {mobile ? <X /> : <Menu />}
          </button>
          <div>
            <span className="crumb">Sharing Surplus / {roles[user.role]}</span>
            <h3>{titles[tab]}</h3>
          </div>
          <div className="bar-actions">
            <span className="tag muted-tag">LOCAL DEMO</span>
            <button
              className="icon-btn"
              aria-label="Refresh dashboard"
              onClick={refresh}
            >
              <RefreshCw size={18} />
            </button>
            <button
              className="icon-btn"
              aria-label="Toggle theme"
              onClick={toggle}
            >
              {theme ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <button
              className="icon-btn"
              aria-label="Notifications"
              onClick={() => go("notifications")}
            >
              <Bell size={19} />
            </button>
          </div>
        </div>
        <div className="workspace-content">
          <div className="workspace-heading">
            <div>
              <span className="eyebrow">
                <span className="dot" /> {user.city.toUpperCase()} ·{" "}
                {roles[user.role].toUpperCase()}
              </span>
              <h1>
                {tab === "overview"
                  ? "Welcome, " + user.name.split(" ")[0] + "."
                  : titles[tab]}
              </h1>
              <p>
                {tab === "overview"
                  ? "Your contribution, from the first serving to the final handover."
                  : tab === "tracking"
                    ? "Follow the current handoff and complete the next action."
                    : tab === "discover"
                      ? "Choose food for your organization and reserve only what you can receive."
                      : tab === "jobs"
                        ? "Accept a suitable pickup and follow the route."
                        : ""}
              </p>
            </div>
            <span
              className={
                "tag " + (user.verification === "VERIFIED" ? "" : "warning")
              }
            >
              <ShieldCheck size={15} />
              {user.verification === "VERIFIED"
                ? "Demo verified"
                : fmt(user.verification)}
            </span>
          </div>
          {notice && <Notice text={notice} />}
          {error && <Notice text={error} error />}
          {!dash ? (
            <div className="skeleton" />
          ) : (
            <>
              {tab === "overview" && (
                <>
                  <div className="metric-grid">
                    <Metric
                      label={
                        donor
                          ? "Published donations"
                          : vol
                            ? "Available pickups"
                            : "Active allocations"
                      }
                      value={
                        donor
                          ? dash.donations.filter(
                              (d) => d.status === "PUBLISHED",
                            ).length
                          : vol
                            ? dash.jobs.length
                            : dash.allocations.filter(
                                (a) =>
                                  ![
                                    "COMPLETED",
                                    "CANCELLED",
                                    "REJECTED",
                                    "DISPUTED",
                                  ].includes(a.status),
                              ).length
                      }
                      icon={Package}
                    />
                    <Metric
                      label="Completed servings"
                      value={dash.allocations
                        .filter((a) => a.status === "COMPLETED")
                        .reduce(
                          (s, a) => s + (a.confirmedQuantity ?? a.quantity),
                          0,
                        )}
                      icon={Utensils}
                    />
                    <Metric
                      label="Successful deliveries"
                      value={
                        dash.allocations.filter((a) => a.status === "COMPLETED")
                          .length
                      }
                      icon={Truck}
                    />
                    <Metric
                      label="Unread notifications"
                      value={unread}
                      icon={Bell}
                    />
                  </div>
                  {ongoing && !admin && (
                    <div className="panel next-action-panel">
                      <div>
                        <span className="eyebrow">YOUR NEXT STEP</span>
                        <h2>{ongoing.donation.name}</h2>
                        <p>{nextHandoffStep(ongoing, donor, rec, vol)}</p>
                      </div>
                      <Button onClick={() => go("tracking")}>
                        Continue {vol ? "delivery" : "tracking"}{" "}
                        <ArrowRight size={17} />
                      </Button>
                    </div>
                  )}
                  <div className="workspace-hero">
                    <div>
                      <span className="eyebrow">MAKE EVERY SERVING COUNT</span>
                      <h2>
                        {donor
                          ? "Have food to share?"
                          : rec
                            ? "Discover food for your community."
                            : vol
                              ? "Ready to make a pickup?"
                              : "Coordinate your community."}
                      </h2>
                      <p>
                        {donor
                          ? "Create a listing with quantity, timings and handling information."
                          : rec
                            ? "Review eligible food and reserve the servings your organization can handle."
                            : vol
                              ? "Accept one available delivery and follow its custody timeline."
                              : "Review pending account verification and safety incidents."}
                      </p>
                      <Button
                        kind="light"
                        onClick={() =>
                          go(
                            donor
                              ? "create"
                              : rec
                                ? "discover"
                                : vol
                                  ? "jobs"
                                  : "verify",
                          )
                        }
                      >
                        {donor
                          ? "Create donation"
                          : rec
                            ? "Find food"
                            : vol
                              ? "Find pickups"
                              : "Review accounts"}{" "}
                        <ArrowRight size={18} />
                      </Button>
                    </div>
                    <HeartHandshake size={132} strokeWidth={0.9} />
                  </div>
                  <ContributionChart allocations={dash.allocations} />
                  <div className="section-heading compact">
                    <h2>Recent allocations</h2>
                    <button
                      className="text-button"
                      onClick={() => go("tracking")}
                    >
                      View tracking <ArrowRight size={15} />
                    </button>
                  </div>
                  {dash.allocations.length ? (
                    dash.allocations
                      .slice(0, 3)
                      .map((a) => (
                        <AllocationCard
                          key={a.id}
                          a={a}
                          user={user}
                          run={run}
                          busy={busy}
                        />
                      ))
                  ) : (
                    <Empty
                      title="No allocations yet"
                      description="Reserved food and deliveries will appear here."
                    />
                  )}
                </>
              )}
              {tab === "create" && donor && (
                <DonationForm
                  user={user}
                  run={run}
                  busy={busy}
                  initial={editing ?? undefined}
                  onSuccess={() => go("donations")}
                />
              )}
              {tab === "donations" && (donor || admin) && (
                <>
                  <div className="section-heading compact">
                    <p>
                      {admin
                        ? "Review all local donation listings."
                        : "Manage your listings, remaining portions and drafts."}
                    </p>
                    {donor && (
                      <Button onClick={() => go("create")}>
                        <Plus size={17} /> New donation
                      </Button>
                    )}
                  </div>
                  {dash.donations.length ? (
                    <div className="card-grid">
                      {dash.donations.map((d) => (
                        <DonationCard key={d.id} d={d}>
                          {donor && d.status !== "CANCELLED" && (
                            <RecurringControls d={d} run={run} busy={busy} />
                          )}
                          {d.groupId && (
                            <span className="tag">
                              Group {d.groupId.slice(0, 8)}
                            </span>
                          )}
                          <span className="tag">
                            {d.status === "PUBLISHED" &&
                            new Date(d.pickupUntil) < new Date()
                              ? "Expired"
                              : d.status === "PUBLISHED" && d.available === 0
                                ? "Fully reserved"
                                : d.status === "PUBLISHED" &&
                                    d.available < d.total
                                  ? "Partially reserved"
                                  : fmt(d.status)}{" "}
                            · {d.total - d.available} allocated
                          </span>
                          <div className="form-actions">
                            {donor &&
                              d.status !== "CANCELLED" &&
                              d.total === d.available && (
                                <Button
                                  kind="outline"
                                  disabled={busy}
                                  onClick={() => {
                                    Edit(d);
                                    setTab("create");
                                  }}
                                >
                                  Edit / review
                                </Button>
                              )}
                            {donor && (
                              <Button
                                kind="outline"
                                disabled={busy}
                                onClick={() =>
                                  run("donations/" + d.id + "/duplicate", {})
                                }
                              >
                                Duplicate as draft
                              </Button>
                            )}
                            {donor &&
                              d.status !== "CANCELLED" &&
                              d.total === d.available && (
                                <Button
                                  kind="outline"
                                  disabled={busy}
                                  onClick={() =>
                                    run("donations/" + d.id + "/cancel", {})
                                  }
                                >
                                  Withdraw
                                </Button>
                              )}
                          </div>
                        </DonationCard>
                      ))}
                    </div>
                  ) : (
                    <Empty
                      title="No donations"
                      description="Create your first donation to get started."
                    />
                  )}
                </>
              )}
              {tab === "discover" && rec && (
                <DiscoverWorkspace
                  user={user}
                  run={run}
                  busy={busy}
                  initialListingId={initialListingId}
                  onReserved={() => {
                    setTab("tracking");
                    N(
                      "Saved successfully. Reservation confirmed. Wait for an assigned volunteer.",
                    );
                    M(false);
                  }}
                />
              )}
              {tab === "requests" && rec && (
                <>
                  <form
                    className="panel form-stack"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      await run("requests", {
                        category: val(f, "category"),
                        quantity: Number(f.get("quantity")),
                        neededBy: iso(f, "neededBy"),
                        notes: val(f, "notes"),
                      });
                    }}
                  >
                    <h3>New food request</h3>
                    <div className="form-row three">
                      <Field label="Category" name="category">
                        <Select
                          name="category"
                          options={[
                            ["ANY", "Any eligible food"],
                            ...categories,
                          ]}
                        />
                      </Field>
                      <Field
                        label="Servings needed"
                        name="quantity"
                        type="number"
                        min={1}
                        max={10000}
                      />
                      <Field
                        label="Needed by"
                        name="neededBy"
                        type="datetime-local"
                        defaultValue={localTime(3)}
                      />
                    </div>
                    <Field label="Notes" name="notes">
                      <textarea name="notes" maxLength={500} />
                    </Field>
                    <Button type="submit" disabled={busy}>
                      Publish request <ArrowRight size={17} />
                    </Button>
                  </form>
                  {dash.requests.map((r) => (
                    <div className="panel row" key={r.id}>
                      <span>
                        <b>
                          {r.quantity} servings · {fmt(r.category)}
                        </b>
                        <small>
                          {when(r.neededBy)} · {fmt(r.status)}
                        </small>
                      </span>
                      {r.status === "OPEN" && (
                        <Button
                          kind="outline"
                          disabled={busy}
                          onClick={() =>
                            run("requests/" + r.id + "/cancel", {})
                          }
                        >
                          Cancel
                        </Button>
                      )}
                    </div>
                  ))}
                </>
              )}
              {tab === "jobs" && vol && (
                <>
                  {user.verification !== "VERIFIED" && (
                    <Notice
                      text="Your account requires coordinator verification."
                      error
                    />
                  )}
                  <div className="panel row">
                    <span>
                      <b>
                        {user.available
                          ? "Available for pickups"
                          : "Unavailable"}
                      </b>
                      <small>
                        Capacity {user.capacity} servings · {user.city}
                      </small>
                    </span>
                    <Button
                      kind="outline"
                      disabled={busy}
                      onClick={() =>
                        run("profile", {
                          name: user.name,
                          area: user.area,
                          capacity: user.capacity,
                          dietary: user.dietary,
                          available: !user.available,
                        })
                      }
                    >
                      {user.available ? "Go unavailable" : "Go available"}
                    </Button>
                  </div>
                  {ongoing ? (
                    <div className="panel next-action-panel">
                      <div>
                        <h3>One active delivery at a time</h3>
                        <p>{nextHandoffStep(ongoing, donor, rec, vol)}</p>
                      </div>
                      <Button onClick={() => go("tracking")}>
                        Continue delivery <ArrowRight size={16} />
                      </Button>
                    </div>
                  ) : dash.jobs.length ? (
                    <div className="card-grid">
                      {dash.jobs.map((j) => (
                        <DonationCard
                          key={j.id}
                          d={{ ...j.donation, available: j.quantity }}
                        >
                          <p className="small">
                            Drop-off area: {j.recipient.area},{" "}
                            {j.recipient.city}
                            <br />
                            {j.distanceKm == null
                              ? "Pickup distance unavailable"
                              : j.distanceKm +
                                " km approximate pickup distance"}
                          </p>
                          <Button
                            disabled={busy || !user.available}
                            onClick={async () => {
                              if (
                                await run("allocations/" + j.id + "/assign", {})
                              ) {
                                setTab("tracking");
                                N(
                                  "Saved successfully. Pickup assigned. Open directions below.",
                                );
                                M(false);
                              }
                            }}
                          >
                            Accept pickup <ArrowRight size={16} />
                          </Button>
                        </DonationCard>
                      ))}
                    </div>
                  ) : (
                    <Empty
                      title="No available pickups"
                      description="Reserved donations that match your city and capacity will appear here."
                    />
                  )}
                </>
              )}
              {tab === "tracking" &&
                (dash.allocations.length ? (
                  sortedAllocations.map((a) => (
                    <AllocationCard
                      key={a.id}
                      a={a}
                      user={user}
                      run={run}
                      busy={busy}
                    />
                  ))
                ) : (
                  <Empty
                    title="Nothing to track yet"
                    description="Your allocation history will be displayed here."
                  />
                ))}
              {tab === "verify" && admin && (
                <div className="panel">
                  <h3>Account review queue</h3>
                  <p className="muted">
                    Development-only approvals, not official certificates. Never
                    approve a real organization without appropriate evidence.
                  </p>
                  {dash.users.map((u) => (
                    <div className="row admin-row" key={u.id}>
                      <div>
                        <b>{u.name}</b>
                        <small>
                          {roles[u.role]} · {u.city} · {u.verification}{" "}
                          {u.suspended ? "· Suspended" : ""}
                        </small>
                      </div>
                      <div className="form-actions">
                        {u.verification !== "VERIFIED" && (
                          <Button
                            disabled={busy}
                            onClick={() =>
                              run("admin/users/" + u.id + "/verify", {
                                verification: "VERIFIED",
                                note: "Local demonstration approval",
                              })
                            }
                          >
                            Approve demo
                          </Button>
                        )}
                        {u.verification === "PENDING" && (
                          <Button
                            kind="outline"
                            disabled={busy}
                            onClick={() =>
                              run("admin/users/" + u.id + "/verify", {
                                verification: "REJECTED",
                                note: "Local demonstration rejection",
                              })
                            }
                          >
                            Reject
                          </Button>
                        )}
                        <Button
                          kind="outline"
                          disabled={busy}
                          onClick={() =>
                            run("admin/users/" + u.id + "/suspend", {
                              suspended: !u.suspended,
                            })
                          }
                        >
                          {u.suspended ? "Restore" : "Suspend"}
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {tab === "audit" && admin && (
                <div className="panel">
                  <div className="panel-head">
                    <h3>Administrative actions</h3>
                    <a
                      className="btn outline"
                      href="/api/admin/report.csv"
                      download
                    >
                      Export allocations CSV <FileText size={16} />
                    </a>
                  </div>
                  {dash.audit.length ? (
                    dash.audit.map((a, i) => (
                      <div className="row" key={i}>
                        <span>
                          <b>{fmt(a.action)}</b>
                          <small>
                            {a.actor.name} · {when(a.createdAt)}
                          </small>
                        </span>
                        <code>{a.target.slice(0, 8)}</code>
                      </div>
                    ))
                  ) : (
                    <Empty
                      title="No recorded administrative actions"
                      description="Review decisions appear here."
                    />
                  )}
                </div>
              )}
              {tab === "notifications" && (
                <div className="panel">
                  <div className="panel-head">
                    <h3>Recent updates</h3>
                    <Button
                      kind="outline"
                      disabled={busy || !unread}
                      onClick={() => run("notifications/read", {})}
                    >
                      Mark all read
                    </Button>
                  </div>
                  {dash.notifications.length ? (
                    dash.notifications.map((n) => (
                      <div
                        className={
                          "row notification " + (!n.readAt ? "unread" : "")
                        }
                        key={n.id}
                      >
                        <span>
                          <b>{n.text}</b>
                          <small>{when(n.createdAt)}</small>
                        </span>
                        {!n.readAt && <span className="dot" />}
                      </div>
                    ))
                  ) : (
                    <Empty
                      title="You're up to date"
                      description="Donation and delivery events appear here."
                    />
                  )}
                </div>
              )}
              {tab === "incidents" && (
                <>
                  <form
                    className="panel form-stack"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      await run("incidents", {
                        description: val(f, "description"),
                        ...(f.get("allocationId")
                          ? { allocationId: f.get("allocationId") }
                          : {}),
                      });
                    }}
                  >
                    <h3>Report an issue</h3>
                    <Field
                      label="Related allocation (optional)"
                      name="allocationId"
                    >
                      <select name="allocationId">
                        <option value="">General issue</option>
                        {dash.allocations.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.donation.name} · {a.id.slice(0, 8)}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Describe the issue" name="description">
                      <textarea
                        name="description"
                        required
                        minLength={8}
                        maxLength={1000}
                      />
                    </Field>
                    <Button type="submit" disabled={busy}>
                      Submit local report
                    </Button>
                  </form>
                  {dash.incidents.map((i) => (
                    <article className="panel row" key={i.id}>
                      <span>
                        <b>{i.description}</b>
                        <small>
                          {when(i.createdAt)} · {i.status}
                        </small>
                      </span>
                      {admin && i.status === "OPEN" && (
                        <Button
                          disabled={busy}
                          onClick={() =>
                            run("admin/incidents/" + i.id + "/resolve", {})
                          }
                        >
                          Mark reviewed
                        </Button>
                      )}
                    </article>
                  ))}
                </>
              )}
              {tab === "profile" && (
                <>
                  <form
                    className="panel form-stack"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      await run("profile", {
                        name: val(f, "name"),
                        area: val(f, "area"),
                        capacity: Number(f.get("capacity")),
                        dietary: val(f, "dietary"),
                        available: f.get("available") === "on",
                        serviceRadiusKm: Number(f.get("serviceRadiusKm")),
                        approxLat: val(f, "approxLat")
                          ? Number(f.get("approxLat"))
                          : null,
                        approxLng: val(f, "approxLng")
                          ? Number(f.get("approxLng"))
                          : null,
                      });
                    }}
                  >
                    <h3>Account details</h3>
                    <div className="form-row">
                      <Field
                        label="Name"
                        name="name"
                        defaultValue={user.name}
                      />
                      <Field label="Email" name="email">
                        <input value={user.email} disabled />
                      </Field>
                      <Field
                        label="Area"
                        name="area"
                        defaultValue={user.area}
                      />
                      <Field
                        label="Capacity (servings)"
                        name="capacity"
                        type="number"
                        defaultValue={user.capacity}
                        min={1}
                        max={10000}
                      />
                      <Field label="Dietary preference" name="dietary">
                        <Select
                          name="dietary"
                          defaultValue={user.dietary}
                          options={[["ANY", "Any"], ...diets]}
                        />
                      </Field>
                    </div>
                    <Field
                      label="Preferred service radius (km)"
                      name="serviceRadiusKm"
                      type="number"
                      defaultValue={user.serviceRadiusKm ?? 20}
                      min={1}
                      max={100}
                    />
                    <LocationFields initial={user} />
                    <label className="checkbox-row">
                      <input
                        name="available"
                        type="checkbox"
                        defaultChecked={user.available}
                      />{" "}
                      Available for local assignments
                    </label>
                    <Button type="submit" disabled={busy}>
                      Save profile
                    </Button>
                    <p className="muted small">
                      This is a local account. External email verification and
                      recovery are not connected.
                    </p>
                  </form>
                  <SecurityPanel
                    user={user}
                    logout={logout}
                    run={run}
                    busy={busy}
                  />
                </>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
