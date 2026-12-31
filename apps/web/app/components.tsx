"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  HeartHandshake,
  HandHeart,
  Truck,
  Leaf,
  MapPin,
  Utensils,
  ShieldCheck,
  Menu,
  X,
  Moon,
  Sun,
  Clock,
  Package,
  CheckCircle2,
  Search,
  AlertTriangle,
  Eye,
  EyeOff,
  Check,
} from "lucide-react";
import { Workspace } from "./workspace";
import type {
  User,
  Donation,
  Impact,
} from "../../../packages/shared/contracts";
export type { User, Donation } from "../../../packages/shared/contracts";
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Please retry.";
export const roles: Record<string, string> = {
  INDIVIDUAL_DONOR: "Individual donor",
  BUSINESS_DONOR: "Business donor",
  RECIPIENT: "Recipient organization",
  VOLUNTEER: "Volunteer",
  ADMIN: "Coordinator",
};
export const fmt = (s: string) =>
  s
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (x) => x.toUpperCase());
export const when = (s: string) =>
  new Date(s).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
export async function api<T = unknown>(
  path: string,
  body?: unknown,
): Promise<T> {
  const r = await fetch("/api/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  let out;
  try {
    out = await r.json();
  } catch {
    throw Error("The service is temporarily unavailable. Please try again.");
  }
  if (!r.ok)
    throw Error(
      Array.isArray(out.message)
        ? out.message.join("; ")
        : out.message || "Something went wrong. Please retry.",
    );
  return out as T;
}
export function Brand() {
  return (
    <Link className="brand" href="/">
      <img src="/logo.svg" alt="" width="40" height="40" />
      <span>
        sharing<span className="brand-accent">surplus.</span>
        <small>FOOD WITH PURPOSE</small>
      </span>
    </Link>
  );
}
export function Button({
  children,
  onClick,
  kind = "primary",
  disabled = false,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  kind?: string;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      className={"btn " + kind}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function Go({
  href,
  children,
  kind = "primary",
}: {
  href: string;
  children: React.ReactNode;
  kind?: string;
}) {
  return (
    <Link href={href} className={"btn " + kind}>
      {children}
    </Link>
  );
}
export function Notice({
  text,
  error = false,
}: {
  text: string;
  error?: boolean;
}) {
  return (
    <div
      role={error ? "alert" : "status"}
      className={"notice " + (error ? "bad" : "good")}
    >
      {error ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
      <span>{text}</span>
    </div>
  );
}
export function Field({
  label,
  name,
  type = "text",
  value,
  defaultValue,
  required = true,
  children,
  min,
  max,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string;
  defaultValue?: string | number;
  required?: boolean;
  children?: React.ReactNode;
  min?: string | number;
  max?: string | number;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children ?? (
        <input
          name={name}
          type={type}
          required={required}
          defaultValue={defaultValue ?? value}
          min={min}
          max={max}
        />
      )}
    </label>
  );
}
export function Select({
  name,
  options,
  defaultValue,
}: {
  name: string;
  options: [string, string][];
  defaultValue?: string;
}) {
  return (
    <select name={name} defaultValue={defaultValue}>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}
export const cities: [string, string][] = [
  ["Hyderabad", "Hyderabad"],
  ["Mahabubnagar", "Mahabubnagar"],
];
export const categories: [string, string][] = [
  ["COOKED", "Prepared meals"],
  ["PRODUCE", "Fresh produce"],
  ["BAKERY", "Bakery"],
  ["PACKAGED", "Packaged food"],
];
export const diets: [string, string][] = [
  ["VEGETARIAN", "Vegetarian"],
  ["VEGAN", "Vegan"],
  ["NON_VEGETARIAN", "Non-vegetarian"],
  ["OTHER", "Other"],
];
function Header({
  user,
  theme,
  toggle,
}: {
  user: User | null;
  theme: boolean;
  toggle: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <header className="public-header">
      <div className="shell nav">
        <Brand />
        <nav
          className={open ? "public-links open" : "public-links"}
          onClick={() => setOpen(false)}
        >
          <Link href="/how-it-works">How it works</Link>
          <Link href="/discover">Find food</Link>
          <Link href="/impact">Our impact</Link>
          <Link href="/about">About</Link>
        </nav>
        <div className="nav-actions">
          <button
            className="icon-btn"
            onClick={toggle}
            aria-label="Toggle theme"
          >
            {theme ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          {user ? (
            <Go href="/workspace" kind="outline">
              Workspace <ArrowUpRight size={16} />
            </Go>
          ) : (
            <>
              <Link className="signin" href="/login">
                Sign in
              </Link>
              <Go href="/register">
                Join the movement <ArrowUpRight size={16} />
              </Go>
            </>
          )}
          <button
            className="menu-toggle icon-btn"
            aria-expanded={open}
            aria-label="Toggle navigation"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
    </header>
  );
}
const links = [
  ["About", "/about"],
  ["Our mission", "/mission"],
  ["How it works", "/how-it-works"],
  ["Donate food", "/donate"],
  ["Request food", "/request"],
  ["Volunteer", "/volunteer"],
  ["Partner with us", "/partner"],
  ["Impact dashboard", "/impact"],
  ["Food safety", "/safety"],
  ["Resources", "/resources"],
  ["Contact", "/contact"],
  ["Help centre", "/help"],
  ["Privacy", "/privacy"],
  ["Terms", "/terms"],
];
function Footer() {
  return (
    <footer>
      <div className="shell footer-inner">
        <div>
          <Brand />
          <p>
            Good food belongs on a plate, not in a bin.
            <br />A local-first platform for a more generous future.
          </p>
          <span className="tag muted-tag">
            Development preview · No real donations
          </span>
        </div>
        <div className="footer-links">
          {links.map(([l, h]) => (
            <Link key={h} href={h}>
              {l}
            </Link>
          ))}
        </div>
      </div>
      <div className="shell footer-bottom">
        <small>Sharing Surplus 2.0 · Built for a supervised pilot</small>
        <small>Food safety comes first.</small>
      </div>
    </footer>
  );
}
const steps = [
  {
    icon: Package,
    n: "01",
    title: "Share what you have",
    text: "Donors list surplus food, servings and collection deadlines.",
  },
  {
    icon: HeartHandshake,
    n: "02",
    title: "Connect with communities",
    text: "Verified organizations reserve the food they can distribute.",
  },
  {
    icon: Truck,
    n: "03",
    title: "Deliver with care",
    text: "Volunteers collect, transport and recipients confirm receipt.",
  },
];
function How() {
  return (
    <div className="steps">
      {steps.map(({ icon: Icon, n, title, text }) => (
        <article className="step" key={n}>
          <div className="step-top">
            <span className="step-icon">
              <Icon size={27} />
            </span>
            <span>{n} / 03</span>
          </div>
          <h3>{title}</h3>
          <p>{text}</p>
        </article>
      ))}
    </div>
  );
}
export function DonationCard({
  d,
  children,
}: {
  d: Donation;
  children?: React.ReactNode;
}) {
  return (
    <article className="donation-card">
      {d.photoKey && (
        <img
          className="listing-photo"
          src={"/api/donations/" + d.id + "/photo"}
          alt={"Food photo: " + d.name}
          loading="lazy"
        />
      )}
      <div className="donation-top">
        <span className="food-icon">
          {d.category === "PRODUCE" ? (
            <Leaf />
          ) : d.category === "BAKERY" ? (
            <Package />
          ) : (
            <Utensils />
          )}
        </span>
        <span className="tag">{fmt(d.dietary)}</span>
      </div>
      <h3>{d.name}</h3>
      <p className="small muted">
        {d.donor?.name ?? "Donated food"} · {d.area}, {d.city}
      </p>
      <div className="donation-metrics">
        <span>
          <Utensils size={16} />
          <b>{d.available}</b> of {d.total} servings available
        </span>
        <span>
          <Clock size={16} /> Until {when(d.pickupUntil)}
        </span>
      </div>
      {d.reason && (
        <p className="match-note">
          <Check size={15} /> {d.score}% match · {d.reason}
        </p>
      )}
      <details>
        <summary>Food details</summary>
        <p>{d.description}</p>
        <p>
          <b>Food condition (donor reported):</b> {d.temperature}
          <br />
          <b>Available until:</b> {when(d.consumeBy)}
          <br />
          <small>
            Check the food and any allergen information with the donor before
            accepting.
          </small>
        </p>
      </details>
      {children}
    </article>
  );
}
function ImpactStats({ data }: { data: Impact | null }) {
  return (
    <div className="stats-strip">
      <div>
        <span>Servings completed</span>
        <b>{data?.meals ?? "—"}</b>
      </div>
      <div>
        <span>Available servings</span>
        <b>{data?.available ?? "—"}</b>
      </div>
      <div>
        <span>Approved demo organizations</span>
        <b>{data?.recipients ?? "—"}</b>
      </div>
      <div>
        <span>Approved demo volunteers</span>
        <b>{data?.volunteers ?? "—"}</b>
      </div>
    </div>
  );
}
function Coverage() {
  const [city, setCity] = useState("Hyderabad");
  return (
    <div className="coverage">
      <div>
        <span className="eyebrow">
          <MapPin size={15} /> TWO DEMO CITIES
        </span>
        <h2>
          Local routes.
          <br />
          Real purpose.
        </h2>
        <p>
          Start with city-based discovery. Exact pickup addresses are visible
          only to relevant signed-in participants.
        </p>
        <div className="segmented">
          {cities.map(([v, l]) => (
            <button
              key={v}
              className={city === v ? "active" : ""}
              onClick={() => setCity(v)}
            >
              {l}
            </button>
          ))}
        </div>
        <Go href="/discover" kind="outline">
          Explore listings <ArrowRight size={16} />
        </Go>
      </div>
      <div className="map-panel">
        <svg
          viewBox="0 0 500 290"
          role="img"
          aria-label="Schematic diagram of Hyderabad and Mahabubnagar, not live geographic routing"
        >
          <defs>
            <pattern
              id="grid"
              width="24"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M24 0H0V24"
                fill="none"
                stroke="currentColor"
                opacity=".12"
              />
            </pattern>
          </defs>
          <rect width="500" height="290" fill="url(#grid)" />
          <path
            d="M65 40L140 80 215 45 300 100 395 70 449 150 370 220 290 205 210 255 130 216 60 153Z"
            fill="#80a88b"
            opacity=".25"
            stroke="#598566"
          />
          <path
            d="M320 90Q265 146 172 210"
            stroke="#639374"
            strokeWidth="3"
            strokeDasharray="8 7"
            fill="none"
          />
          {[
            ["Hyderabad", 320, 90],
            ["Mahabubnagar", 172, 210],
          ].map(([name, x, y]) => (
            <g key={name} opacity={name === city ? 1 : 0.45}>
              <circle cx={x} cy={y} r="27" fill="#a9d37b" opacity=".4" />
              <circle
                cx={x}
                cy={y}
                r="12"
                fill="#1e6344"
                stroke="#fff"
                strokeWidth="3"
              />
              <text
                x={Number(x) + 17}
                y={Number(y) + 4}
                fill="currentColor"
                fontSize="15"
                fontWeight="600"
              >
                {name}
              </text>
            </g>
          ))}
        </svg>
        <span className="map-caption">
          Illustrative coverage · Not a navigation map
        </span>
      </div>
    </div>
  );
}
function Home({ user }: { user: User | null }) {
  const [impact, setImpact] = useState<Impact | null>(null);
  const [food, setFood] = useState<Donation[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    Promise.all([api<Impact>("impact"), api<Donation[]>("donations")])
      .then(([i, d]) => {
        setImpact(i);
        setFood(d);
      })
      .catch((e) => setErr(e.message));
  }, []);
  return (
    <main>
      <div className="shell">
        <div className="hero">
          <div className="hero-copy">
            <span className="eyebrow">
              <span className="dot" /> COMMUNITY-LED FOOD REDISTRIBUTION
            </span>
            <h1>
              A little surplus.
              <br />A <em>lot</em> of good.
            </h1>
            <p>
              Connect surplus food with the communities that need it. From
              kitchens to caring hands, make every serving count.
            </p>
            <div className="hero-actions">
              <Go href={user ? "/workspace" : "/donate"}>
                {user ? "Open workspace" : "Donate food"}{" "}
                <ArrowRight size={19} />
              </Go>
              <Go
                href={
                  user?.role === "RECIPIENT"
                    ? "/workspace/discover"
                    : "/discover"
                }
                kind="outline"
              >
                Find food <ArrowUpRight size={18} />
              </Go>
            </div>
            <div className="hero-proof">
              <ShieldCheck size={19} /> Verified organizations <span>·</span>{" "}
              Free redistribution
            </div>
          </div>
          <figure className="hero-photo">
            <img
              src="/hero.jpg"
              alt="Volunteers packing food for community distribution"
            />
            <div className="photo-card">
              <span className="photo-icon">
                <HandHeart size={25} />
              </span>
              <div>
                <b>Food goes further together.</b>
                <small>Every hand makes an impact.</small>
              </div>
            </div>
            <figcaption>
              Illustrative photo in Ghana by{" "}
              <a
                href="https://commons.wikimedia.org/wiki/File:Volunteers_packaging_food.jpg"
                target="_blank"
                rel="noreferrer"
              >
                Esthee2010
              </a>
              ,{" "}
              <a
                href="https://creativecommons.org/licenses/by-sa/4.0/"
                target="_blank"
                rel="noreferrer"
              >
                CC BY-SA 4.0
              </a>
              . No affiliation.
            </figcaption>
          </figure>
        </div>
        <div className="impact-label">
          <span className="tag">DEMO MODE DATA</span>
          <span>Measured from the isolated demonstration database</span>
        </div>
        {err ? <Notice text={err} error /> : <ImpactStats data={impact} />}
      </div>
      <section className="section shell">
        <div className="section-heading">
          <div>
            <span className="eyebrow">THE SHARING LOOP</span>
            <h2>Good food, in good hands.</h2>
          </div>
          <p>
            Three steps from availability to verified delivery. Simple for
            donors, accountable for everyone.
          </p>
        </div>
        <How />
      </section>
      <section className="role-section">
        <div className="shell">
          <div className="section-heading">
            <div>
              <span className="eyebrow">FIND YOUR ROLE</span>
              <h2>Everyone has a part to play.</h2>
            </div>
          </div>
          <div className="role-grid">
            {[
              {
                icon: HandHeart,
                title: "I have surplus food",
                desc: "Restaurants, caterers and households.",
                href: "/donate",
                label: "Become a donor",
              },
              {
                icon: HeartHandshake,
                title: "Our organization needs food",
                desc: "Community kitchens, NGOs and shelters.",
                href: "/request",
                label: "Request food",
              },
              {
                icon: Truck,
                title: "I can lend a hand",
                desc: "Make collections and deliver with care.",
                href: "/volunteer",
                label: "Become a volunteer",
              },
            ].map(({ icon: I, title, desc, href, label }) => (
              <article key={title}>
                <I size={29} />
                <h3>{title}</h3>
                <p>{desc}</p>
                <Link href={href}>
                  {label}
                  <ArrowRight size={18} />
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="section shell">
        <div className="section-heading">
          <div>
            <span className="eyebrow">NEARBY OPPORTUNITIES · DEMO</span>
            <h2>Food available to share.</h2>
          </div>
          <Go href="/discover" kind="outline">
            All opportunities <ArrowRight size={16} />
          </Go>
        </div>
        {food === null ? (
          <div className="skeleton" />
        ) : food.length ? (
          <div className="card-grid">
            {food.slice(0, 3).map((d) => (
              <DonationCard key={d.id} d={d}>
                <Go href="/discover" kind="outline">
                  View opportunity <ArrowRight size={15} />
                </Go>
              </DonationCard>
            ))}
          </div>
        ) : (
          <div className="empty">
            <Package />
            <h3>No eligible food listings</h3>
            <p>New published donations will appear here.</p>
            <Go href="/donate">Share food</Go>
          </div>
        )}
      </section>
      <section className="section shell">
        <Coverage />
      </section>
      <section className="section shell">
        <div className="green-banner">
          <div>
            <span className="eyebrow">BUILT ON TRUST</span>
            <h2>Safety first. Dignity always.</h2>
            <p>
              Declared preparation and storage, collection deadlines and
              accountable delivery. No automatic safety claims.
            </p>
          </div>
          <Go href="/safety" kind="light">
            Food safety guidance <ArrowRight size={17} />
          </Go>
        </div>
      </section>
      <section className="section shell faq">
        <span className="eyebrow">GOOD TO KNOW</span>
        <h2>Frequently asked questions</h2>
        {[
          [
            "Does food cost anything?",
            "No. This platform is designed for free redistribution, not food resale.",
          ],
          [
            "Who can receive food?",
            "Verified recipient organizations. A coordinator reviews eligibility.",
          ],
          [
            "Can I donate food that has already been served?",
            "No. Only eligible unserved surplus food may be offered.",
          ],
          [
            "Can I use this website for actual collections now?",
            "No. This local prototype contains fictional listings and requires regulatory and operational review before any live pilot.",
          ],
        ].map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
    </main>
  );
}

function Discovery() {
  const [items, setItems] = useState<Donation[] | null>(null);
  const [city, setCity] = useState(""),
    [category, setCategory] = useState(""),
    [search, setSearch] = useState(""),
    [err, setErr] = useState("");
  useEffect(() => {
    setItems(null);
    setErr("");
    api<Donation[]>("donations?" + new URLSearchParams({ city, category }))
      .then(setItems)
      .catch((e) => setErr(e.message));
  }, [city, category]);
  const filtered = items?.filter((x) =>
    x.name.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <main className="shell inner-page">
      <span className="eyebrow">DEMO DISCOVERY</span>
      <h1>Find food near you.</h1>
      <p className="lead">
        Browse eligible food listings. Sign in as a verified recipient
        organization to reserve servings.
      </p>
      <div className="filters">
        <div className="search-input">
          <Search size={18} />
          <input
            aria-label="Search food"
            placeholder="Search food..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          aria-label="City"
          value={city}
          onChange={(e) => setCity(e.target.value)}
        >
          <option value="">All cities</option>
          {cities.map(([v, l]) => (
            <option value={v} key={v}>
              {l}
            </option>
          ))}
        </select>
        <select
          aria-label="Food category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </div>
      {err ? (
        <Notice text={err} error />
      ) : items === null ? (
        <div className="skeleton" />
      ) : filtered?.length ? (
        <div className="card-grid">
          {filtered.map((d) => (
            <DonationCard key={d.id} d={d}>
              <Go href={"/workspace/discover/" + d.id} kind="outline">
                Reserve food <ArrowRight size={16} />
              </Go>
            </DonationCard>
          ))}
        </div>
      ) : (
        <div className="empty">
          <Search />
          <h3>No matching donations</h3>
          <p>Try another city or category.</p>
          <Button
            kind="outline"
            onClick={() => {
              setCity("");
              setCategory("");
              setSearch("");
            }}
          >
            Clear filters
          </Button>
        </div>
      )}
      <Coverage />
    </main>
  );
}
const pages: Record<
  string,
  {
    label: string;
    title: string;
    intro: string;
    sections: [string, string][];
    cta?: [string, string];
  }
> = {
  about: {
    label: "ABOUT",
    title: "Connecting care with action.",
    intro:
      "Sharing Surplus is a redesigned student-led social impact platform. Our goal is to make surplus food redistribution transparent, accessible and accountable.",
    sections: [
      [
        "Our origin",
        "An early hackathon project evolved into a complete local prototype with separate donor, recipient, volunteer and administrative workflows.",
      ],
      [
        "Our approach",
        "We connect local surplus with verified recipient organizations using a transparent availability and reservation process.",
      ],
      [
        "Our pilot",
        "Hyderabad and Mahabubnagar are demonstration cities, not established service operations.",
      ],
    ],
    cta: ["See our mission", "/mission"],
  },
  mission: {
    label: "OUR MISSION",
    title: "Every serving matters.",
    intro:
      "Keep edible, untouched surplus food in circulation through a responsible donation lifecycle.",
    sections: [
      ["Reduce waste", "Make surplus visibility and collection timing easier."],
      [
        "Support community organizations",
        "Help organizations plan their food capacity and coordinate pickups.",
      ],
      [
        "Respect dignity and safety",
        "Protect private information and confirm delivery before counting contribution.",
      ],
    ],
  },
  "how-it-works": {
    label: "HOW IT WORKS",
    title: "From surplus to support.",
    intro:
      "A three-role journey with accountable custody and verified delivery.",
    sections: [],
    cta: ["Find food", "/discover"],
  },
  donate: {
    label: "FOR DONORS",
    title: "Give good food a second purpose.",
    intro:
      "List unused surplus portions, provide handling information and coordinate pickup through the donor workspace.",
    sections: [
      [
        "What can be shared?",
        "Unused, eligible food within its declared shelf life. Never list food already served or unsuitable for consumption.",
      ],
      [
        "Simple donation flow",
        "Enter servings, preparation and pickup times, storage, packaging, allergens and location. Track reservations and confirm collection.",
      ],
      [
        "Who can join?",
        "Individual and business donor roles are available for this demo preview. Real eligibility requires review.",
      ],
    ],
    cta: ["Create a donor account", "/register/BUSINESS_DONOR"],
  },
  request: {
    label: "FOR ORGANIZATIONS",
    title: "Find food for your community.",
    intro:
      "Verified recipient organizations can reserve available servings and request food that meets their capacity and dietary needs.",
    sections: [
      [
        "Verification",
        "Register your organization and wait for coordinator review.",
      ],
      [
        "Reserve only what you need",
        "Set your capacity, discover available donations and reserve a partial quantity when appropriate.",
      ],
      [
        "Confirm delivery",
        "Coordinate a volunteer collection and acknowledge receipt. Reject or report unsafe food.",
      ],
    ],
    cta: ["Create recipient account", "/register/RECIPIENT"],
  },
  volunteer: {
    label: "FOR VOLUNTEERS",
    title: "Your time can make a difference.",
    intro:
      "Support food redistribution with organized pickups, clear timelines and confirmed delivery.",
    sections: [
      [
        "Join and verify",
        "Create a volunteer account and wait for coordinator review.",
      ],
      [
        "Choose a collection",
        "Set capacity and availability, accept one active assignment and receive permitted pickup details.",
      ],
      [
        "Deliver with care",
        "The donor confirms collection, you mark departure and arrival, and the recipient confirms receipt.",
      ],
    ],
    cta: ["Join as volunteer", "/register/VOLUNTEER"],
  },
  partner: {
    label: "PARTNERSHIPS",
    title: "Build a more generous city.",
    intro:
      "Restaurants, caterers, community organizations and volunteer networks can help shape a future supervised pilot.",
    sections: [
      [
        "Business donors",
        "Reduce avoidable waste through planned surplus listings.",
      ],
      [
        "Recipient organizations",
        "Coordinate collection with clear capacity and timing.",
      ],
      [
        "No current official partnerships",
        "This is a local development prototype. External partner onboarding is not open.",
      ],
    ],
    cta: ["Explore donor workspace", "/donate"],
  },
  safety: {
    label: "FOOD SAFETY",
    title: "Responsible redistribution comes first.",
    intro:
      "This information supports a prototype workflow. It is not professional food safety advice or proof of safety.",
    sections: [
      [
        "Never donate unsuitable food",
        "List only unused, unserved surplus. Keep original packaging information and declared preparation, pickup and use-by times.",
      ],
      [
        "Prevent contamination",
        "Use suitable clean covered containers and appropriate storage, handling and transport. Disclose allergens and relevant temperatures.",
      ],
      [
        "Decline when unsure",
        "Recipients can reject a delivery and report an incident. The system blocks expired reservations and pickups.",
      ],
      [
        "Regulatory review required",
        "Before any real pilot, obtain qualified review of FSSAI rules, food business licensing, storage limits and training.",
      ],
    ],
  },
  resources: {
    label: "LEARN",
    title: "Small actions, thoughtful systems.",
    intro:
      "Start with reliable guidance and the practical realities of food redistribution.",
    sections: [
      [
        "Understand food surplus",
        "Unused food that can still be responsibly redistributed is distinct from food waste and food already served.",
      ],
      [
        "Traceability and accountability",
        "Store preparation, donor, quantity, dates and delivery information. Confirm receipt before counting contributions.",
      ],
      [
        "Official reference",
        "Read the FSSAI regulation linked below for the applicable Indian surplus food redistribution framework.",
      ],
    ],
    cta: ["Food safety guidelines", "/safety"],
  },
  contact: {
    label: "CONTACT",
    title: "We welcome thoughtful feedback.",
    intro:
      "Sharing Surplus is in local development. No external support inbox is connected and no real requests are being sent.",
    sections: [
      [
        "Account support",
        "Use the workspace incident/report form to record issues in the demonstration database.",
      ],
      [
        "Pilot inquiries",
        "External partner communications will require an approved operational launch.",
      ],
    ],
    cta: ["Open workspace", "/workspace"],
  },
  help: {
    label: "HELP CENTRE",
    title: "How can we help?",
    intro: "Explore the most important actions available in this preview.",
    sections: [
      [
        "Cannot reserve food?",
        "Check that your recipient account is verified, your capacity is sufficient and the listing has not expired.",
      ],
      [
        "Need to cancel?",
        "Recipients and donors can cancel reservations before collection; the quantity becomes available again if still eligible.",
      ],
      [
        "Cannot sign in?",
        "Check your credentials or use the demo quick sign-ins. External password-reset mail is not configured.",
      ],
    ],
    cta: ["Sign in", "/login"],
  },
  privacy: {
    label: "PRIVACY",
    title: "Protecting personal information.",
    intro:
      "Local preview privacy notice. A formal legal review and retention schedule are required before a real deployment.",
    sections: [
      [
        "Sessions and account data",
        "Passwords are hashed. Session tokens are stored as hashes in the database. Account data is limited to the signed-in user and authorized administrators.",
      ],
      [
        "Private locations",
        "Public discovery shows approximate city and area, not private pickup address. Access to exact pickup details follows the active allocation.",
      ],
      [
        "Location tracking",
        "No continuous geolocation, third-party analytics or external messaging is enabled in this preview.",
      ],
    ],
  },
  terms: {
    label: "TERMS",
    title: "Demonstration terms.",
    intro:
      "Do not rely on this site for a real food donation, pickup or consumption decision. All example identities and food are fictional.",
    sections: [
      [
        "Safety",
        "The platform does not certify any food as safe. Participants must follow appropriate regulations and qualified guidance.",
      ],
      [
        "Respect and privacy",
        "Do not enter actual beneficiaries' sensitive records, precise addresses or confidential documents in the preview.",
      ],
      [
        "Future pilot",
        "Production terms, food safety procedures, governance and accountability require expert and legal review before launch.",
      ],
    ],
  },
};
function InfoPage({ page }: { page: string }) {
  const x = pages[page];
  if (!x)
    return (
      <main className="shell inner-page">
        <h1>Page not found.</h1>
        <p>This address is not part of Sharing Surplus.</p>
        <Go href="/">Return home</Go>
      </main>
    );
  return (
    <main className="shell inner-page">
      <span className="eyebrow">{x.label}</span>
      <h1>{x.title}</h1>
      <p className="lead">{x.intro}</p>
      {page === "how-it-works" ? (
        <How />
      ) : (
        <div className="info-grid">
          {x.sections.map(([h, b], i) => (
            <article className="panel" key={h}>
              <span className="index-number">0{i + 1}</span>
              <h3>{h}</h3>
              <p>{b}</p>
            </article>
          ))}
        </div>
      )}
      {["resources", "safety"].includes(page) && (
        <a
          className="source-link"
          target="_blank"
          rel="noreferrer"
          href="https://www.fssai.gov.in/docs/food-law/regulations/Gazette_Notification_Surplus_Food_06_08_2019.pdf"
        >
          Official FSSAI surplus food regulations <ArrowUpRight size={16} />
        </a>
      )}
      {x.cta && (
        <Go href={x.cta[1]}>
          {x.cta[0]} <ArrowRight size={17} />
        </Go>
      )}
    </main>
  );
}
function ImpactPage() {
  const [data, S] = useState<Impact | null>(null),
    [err, E] = useState("");
  useEffect(() => {
    api<Impact>("impact")
      .then(S)
      .catch((e) => E(e.message));
  }, []);
  return (
    <main className="shell inner-page">
      <span className="eyebrow">DEMONSTRATION IMPACT</span>
      <h1>Every confirmed serving counts.</h1>
      <p className="lead">
        Only recipient-confirmed allocations count as completed servings. These
        figures reflect the development database, not actual donations.
      </p>
      {err ? <Notice text={err} error /> : <ImpactStats data={data} />}
      <Coverage />
      <div className="panel">
        <h3>How we measure</h3>
        <p>
          Completed servings sum confirmed allocations. Available servings sum
          eligible published donations. We do not estimate emissions savings
          until a documented methodology and real food weights exist.
        </p>
      </div>
    </main>
  );
}
function GoogleSetup({onUser}:{onUser:(u:User)=>void}){
 const router=useRouter(); const [role,R]=useState("INDIVIDUAL_DONOR"),[busy,B]=useState(false),[error,E]=useState("");
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;B(true);E("");
  try{const f=new FormData(e.currentTarget); const u=await api<User>("auth/google/setup",{name:f.get("name"),role,city:f.get("city"),area:f.get("area")});onUser(u);router.push("/workspace");}
  catch(e){E(errorText(e));}finally{B(false);}
 }
 return <main className="shell auth-layout"><div className="auth-story"><span className="eyebrow">ONE COMMUNITY</span><h1>Make a difference.<br/><em>Your way.</em></h1><p>Choose how you want to participate. This is a one-time setup.</p></div><div className="auth-form panel"><span className="eyebrow">GOOGLE SIGN-IN</span><h2>Choose your role</h2><Notice text="Use a fictional display name and area in this public demo. Google name and email are not stored." />{error&&<Notice error text={error}/>}<form className="form-stack" onSubmit={submit}><Field label="Display name or organization" name="name"/><Field label="Your role" name="role"><select value={role} onChange={e=>R(e.target.value)}>{Object.entries(roles).filter(([r])=>r!=="ADMIN").map(([r,l])=><option key={r} value={r}>{l}</option>)}</select></Field><div className="form-row"><Field label="City" name="city"><Select name="city" options={cities}/></Field><Field label="Local area" name="area"/></div><button type="submit" className="button primary" disabled={busy}>{busy?"Finishing…":"Continue to workspace"}</button></form><a href="/login">Return to sign in</a></div></main>
}
function AuthPage({
  signup,
  initialRole,
  onUser,
  reservationPath,
}: {
  signup: boolean;
  initialRole?: string;
  reservationPath?: string;
  onUser: (u: User) => void;
}) {
  const router = useRouter();
  const [busy, B] = useState(false),
    [error, E] = useState(""),
    [msg, M] = useState(""),
    [show, S] = useState(false);
  const [role, R] = useState(
    roles[initialRole ?? ""] && initialRole !== "ADMIN"
      ? initialRole!
      : "INDIVIDUAL_DONOR",
  );
  const [email, EM] = useState(""),
    [password, P] = useState("");
  const [demoAllowed, SetDemo] = useState(false);
  const [googleAllowed, SetGoogle] = useState(false);
  const [publicDemo, SetPublicDemo] = useState(false);
  useEffect(() => {
    api<{ enabled: boolean }>("auth/google/status").then(x=>SetGoogle(x.enabled)).catch(()=>SetGoogle(false));
    if(new URLSearchParams(window.location.search).get("google")==="failed") E("Google sign-in could not be completed. Try again or sign in with your demo account.");
    api<{ demo: boolean; publicDemo?: boolean }>("health")
      .then((x) => {
        SetDemo(x.demo);
        SetPublicDemo(!!x.publicDemo);
      })
      .catch(() => SetDemo(false));
  }, []);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    B(true);
    E("");
    M("");
    try {
      const f = new FormData(e.currentTarget);
      if (signup) {
        await api("auth/register", {
          name: f.get("name"),
          email,
          password,
          role,
          city: f.get("city"),
          area: f.get("area"),
        });
        router.push("/login");
        M("Account created. Sign in to continue.");
      } else {
        const u = await api<User>("auth/login", { email, password });
        onUser(u);
        router.push(
          u.role === "RECIPIENT" && reservationPath
            ? reservationPath
            : "/workspace",
        );
      }
    } catch (e: unknown) {
      E(errorText(e));
    } finally {
      B(false);
    }
  }
  const demos = [
    ["demo-donor", "Donor"],
    ["demo-individual", "Individual"],
    ["demo-ngo", "Recipient A"],
    ["demo-ngo-b", "Recipient B"],
    ["demo-ngo-c", "Recipient C"],
    ["demo-volunteer", "Volunteer"],
    ["demo-admin", "Coordinator"],
  ];
  return (
    <main className="shell auth-layout">
      <div className="auth-story">
        <span className="eyebrow">THE SHARING COMMUNITY</span>
        <h1>
          Good things
          <br />
          grow when
          <br />
          <em>we share.</em>
        </h1>
        <p>
          One platform. Many helping hands. Join the demo preview and discover
          how transparent redistribution works.
        </p>
        <div className="auth-values">
          <span>
            <ShieldCheck /> Responsible donations
          </span>
          <span>
            <HeartHandshake /> Trusted connections
          </span>
          <span>
            <Truck /> Accountable delivery
          </span>
        </div>
        <span className="tag">DEMO MODE · NOT LIVE FOOD</span>
      </div>
      <div className="auth-form panel">
        <span className="eyebrow">
          {signup ? "GET STARTED" : "WELCOME BACK"}
        </span>
        <h2>{signup ? "Create an account" : "Sign in"}</h2>
        <p className="muted">
          {signup
            ? "Choose the role that fits you."
            : "Access your Sharing Surplus workspace."}
        </p>
        {publicDemo && (
          <Notice text="Hosted demonstration: use only fictional names, email addresses ending @example.invalid, addresses and images. Do not enter real personal information." />
        )}
        {reservationPath && (
          <Notice text="Sign in as a verified recipient organization to reserve the selected food." />
        )}
        {error && <Notice error text={error} />}
        {msg && <Notice text={msg} />}
        {googleAllowed && <><a className="google-login" href="/api/auth/google/start"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.7-.4-4H24v7.6h11a9.5 9.5 0 0 1-4.1 6.2v5h6.6c3.8-3.5 6.1-8.7 6.1-14.8z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.7l-6.6-5c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44z"/><path fill="#FBBC05" d="M12.6 27.8a12 12 0 0 1 0-7.6V15H5.8a20 20 0 0 0 0 18z"/><path fill="#EA4335" d="M24 11.8c3 0 5.6 1 7.7 3l5.8-5.8A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.8 15l6.8 5.2C14.2 15.4 18.7 11.8 24 11.8z"/></svg>Continue with Google</a><p className="small muted">First visit? Choose your role after sign-in. Google profile details are not shared in this public demo.</p></>}
        <form onSubmit={submit} className="form-stack">
          {signup && (
            <>
              <Field label="Full name or organization" name="name" />
              <Field label="Your role" name="role">
                <select value={role} onChange={(e) => R(e.target.value)}>
                  {Object.entries(roles)
                    .filter(([v]) => v !== "ADMIN")
                    .map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                </select>
              </Field>
              <div className="form-row">
                <Field label="City" name="city">
                  <Select name="city" options={cities} />
                </Field>
                <Field label="Local area" name="area" />
              </div>
            </>
          )}
          <Field label="Email" name="email">
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => EM(e.target.value)}
            />
          </Field>
          <Field label="Password" name="password">
            <div className="password-field">
              <input
                type={show ? "text" : "password"}
                autoComplete={signup ? "new-password" : "current-password"}
                required
                minLength={signup ? 10 : 1}
                value={password}
                onChange={(e) => P(e.target.value)}
              />
              <button
                type="button"
                onClick={() => S((x) => !x)}
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Field>
          <Button type="submit" disabled={busy}>
            {busy ? "Please wait..." : signup ? "Create account" : "Sign in"}
            <ArrowRight size={18} />
          </Button>
        </form>
        <p className="auth-switch">
          {signup ? "Already a member?" : "New here?"}{" "}
          <Link href={signup ? "/login" : "/register"}>
            {signup ? "Sign in" : "Create an account"}
          </Link>
        </p>
        {!signup && demoAllowed && (
          <div className="demo-box">
            <span className="eyebrow">DEMO MODE ACCOUNTS</span>
            <p>Choose a role to fill the development login form.</p>
            <div className="demo-buttons">
              {demos.map(([v, l]) => (
                <button
                  key={v}
                  onClick={() => {
                    EM(v + "@example.invalid");
                    P("Demo" + "-local-" + 2026);
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
export function SurplusApp({ path }: { path: string[] }) {
  const [user, U] = useState<User | null>(null),
    [theme, T] = useState(false),
    [ready, R] = useState(false);
  const router = useRouter();
  const page = path[0] ?? "home";
  const reservationPath =
    page === "workspace" &&
    path[1] === "discover" &&
    (!path[2] || /^[0-9a-f-]{36}$/i.test(path[2]))
      ? "/" + path.join("/")
      : undefined;
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const dark = localStorage.getItem("surplus-theme") === "dark";
    T(dark);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    api<User>("me")
      .then(U)
      .catch(() => U(null))
      .finally(() => R(true));
  }, []);
  const toggle = () =>
    T((v) => {
      const next = !v;
      localStorage.setItem("surplus-theme", next ? "dark" : "light");
      document.documentElement.dataset.theme = next ? "dark" : "light";
      return next;
    });
  const logout = async () => {
    await api("auth/logout", {});
    U(null);
    router.push("/");
  };
  if (page === "workspace" && ready && user)
    return (
      <Workspace
        key={path.join("/")}
        initialListingId={reservationPath ? path[2] : undefined}
        initialTab={
          [
            "overview",
            "tracking",
            "notifications",
            "incidents",
            "profile",
            ...(user.role.endsWith("DONOR")
              ? ["create", "donations"]
              : user.role === "RECIPIENT"
                ? ["discover", "requests"]
                : user.role === "VOLUNTEER"
                  ? ["jobs"]
                  : ["donations", "verify", "audit"]),
          ].includes(path[1] ?? "")
            ? path[1]
            : "overview"
        }
        user={user}
        onUser={U}
        logout={logout}
        theme={theme}
        toggle={toggle}
      />
    );
  if (page === "workspace" && !ready)
    return (
      <div className="shell inner-page">
        <Brand />
        <div className="skeleton" />
      </div>
    );
  return (
    <>
      <Header user={user} theme={theme} toggle={toggle} />
      {page === "home" ? (
        <Home user={user} />
      ) : page === "discover" ? (
        <Discovery />
      ) : page === "impact" ? (
        <ImpactPage />
      ) : page === "google-setup" ? <GoogleSetup onUser={U}/> : page === "login" || page === "workspace" || page === "register" ? (
        <AuthPage
          signup={page === "register"}
          initialRole={path[1]}
          reservationPath={reservationPath}
          onUser={U}
        />
      ) : (
        <InfoPage page={page} />
      )}
      <Footer />
    </>
  );
}
