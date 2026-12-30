"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import "./welcome.css";

// Must match the stops along the table in components/landing/film.ts.
const GIFT_START = 0.27;
const GIFT_STEP = 0.098;
const GIFT_REST = 0.053;

const NAV = [
  { href: "#nature", label: "Our Nature" },
  { href: "#box", label: "The Box" },
  { href: "#garden", label: "The Garden" },
];

const PILLARS = [
  {
    seal: "/landing/seal-sprig.webp",
    title: "Plants",
    copy: "Dried flowers in the box, fresh ones down the table",
    at: [0.345, 0.515],
    side: "left",
  },
  {
    seal: "/landing/seal-window.webp",
    title: "Spaces",
    copy: "A long table, candles, clay bowls. Rooms that are hard to leave.",
    at: [0.592, 0.758],
    side: "right",
  },
  {
    seal: "/landing/seal-glasses.webp",
    title: "People",
    copy: "Ten guests. Each one brings someone.",
    at: [0.832, 0.965],
    side: "left",
  },
];

const BOX_ITEMS = [
  { title: ["Embossed", "postcards"], copy: "Hand drawn, pressed into cream paper, made to be mailed" },
  { title: ["Dried", "flowers"], copy: "A small bouquet from the season, dried to last" },
  { title: ["A poem"], copy: "Something short enough to memorize, good enough to want to" },
  { title: ["Song of", "the month"], copy: "One song, and the playlist that goes with it" },
  { title: ["Flash", "tattoo", "ideas"], copy: "Small designs, in case you’re feeling brave" },
  { title: ["Things", "to try"], copy: "Draw this, write that, plant something" },
];

type FormState = "idle" | "saving" | "done" | "error";
// loading: curtain down · 3d: scroll drives the scenes · flat: plain page with
// stills, for reduced motion or when the scenes cannot run
type Mode = "loading" | "3d" | "flat";

// how long a beat's words take to come and go, in section progress
const fade = (a: number, z: number) => Math.min(0.05, (z - a) * 0.3);
const wallAt = (T: number) => {
  const i = WALL.findIndex(([t]) => t > T);
  const [a, b] = i < 0 ? [WALL.at(-1)!, WALL.at(-1)!] : i ? [WALL[i - 1], WALL[i]] : [WALL[0], WALL[0]];
  const k = b[0] > a[0] ? (T - a[0]) / (b[0] - a[0]) : 0;
  return `rgb(${a[1].map((v, c) => Math.round(v + (b[1][c] - v) * k)).join(" ")})`;
};
// the candlelit tables, where the words turn cream: the seat, and on phones the clay after it
const DUSK = [3.315, 3.615, 3.93];

// Words that rise one after another as their beat arrives (--p, set per frame).
function Rise({ lines }: { lines: string[] }) {
  const words = lines.flatMap((l, row) => l.split(" ").map((w) => ({ w, row })));
  return (
    <>
      <span className="sr-only">{lines.join(" ")}</span>
      {lines.map((l, row) => (
        <span key={l} aria-hidden className="block">
          {words.map(({ w, row: r }, i) =>
            r === row ? (
              <span key={i}>
                <span className="wl-word" style={{ "--i": i / words.length } as React.CSSProperties}>
                  {w}
                </span>{" "}
              </span>
            ) : null
          )}
        </span>
      ))}
    </>
  );
}

function Beat({ at, className = "", children }: { at: number[]; className?: string; children: React.ReactNode }) {
  return (
    <div data-beat={at.join(",")} className={`wl-beat ${className}`}>
      {children}
    </div>
  );
}

// One picture per beat for the plain page; hidden (and never fetched) otherwise.
function Still({ clip, frame, side }: { clip: string; frame: number; side?: "left" | "right" }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/landing/d/${clip}/${String(frame).padStart(3, "0")}.webp`}
      alt=""
      loading="lazy"
      className="wl-still"
      style={{ objectPosition: side ? `${side} center` : undefined }}
    />
  );
}

const PILLAR_CLIPS = ["plants", "spaces", "people"];

// The wall behind the words through the day, as [T, colour]; phones fade the picture into it.
// Below zero is the dawn, while the lily opens. Measured from the renders by look-test/blender/wall.py;
// the seat and clay tables are taken down into shadow so cream words read on them.
const WALL: [number, number[]][] = [
  [-1, [146, 152, 156]],
  [-0.63, [166, 171, 171]],
  [-0.26, [185, 192, 190]],
  [0, [189, 197, 194]],
  [0.77, [185, 192, 189]],
  [1.33, [201, 208, 208]],
  [1.53, [198, 205, 204]],
  [1.58, [188, 178, 159]],
  [1.76, [176, 163, 140]],
  [1.83, [190, 160, 125]],
  [1.97, [191, 162, 128]],
  [2.03, [170, 181, 151]],
  [2.395, [168, 178, 145]],
  [2.689, [164, 173, 137]],
  [2.93, [163, 169, 134]],
  [3.36, [124, 83, 45]],
  [3.9, [124, 85, 48]],
  [3.99, [223, 222, 209]],
];

export default function LandingPage() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drift = useRef<HTMLCanvasElement>(null);
  const [mode, setMode] = useState<Mode>("loading");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [interest, setInterest] = useState<"box" | "garden" | "both">("both");
  const [note, setNote] = useState("");
  const [form, setForm] = useState<FormState>("idle");
  const [seated, setSeated] = useState(false);

  useEffect(() => {
    const el = root.current!;
    let dead = false;
    let stop = () => {};

    (async () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setMode("flat");
      try {
        const [{ Film }, { Petals }, THREE] = await Promise.all([
          import("@/components/landing/film"),
          import("@/components/landing/petals"),
          import("three"),
        ]);
        if (dead) return;
        const film = new Film(canvas.current!);
        const small = Math.min(window.innerWidth, window.innerHeight) < 700;
        const petals = new Petals(drift.current!, await new THREE.TextureLoader().loadAsync("/landing/petals.webp"), small ? 5 : 9);

        const sections = [...el.querySelectorAll<HTMLElement>("[data-scene]")];
        const beats = sections.map((s) =>
          [...s.querySelectorAll<HTMLElement>("[data-beat]")].map((b) => {
            const [a, z] = b.dataset.beat!.split(",").map(Number);
            return { b, a, z, on: false, links: !!b.querySelector("a"), words: [...b.querySelectorAll<HTMLElement>("h1, h2, h3, p, a, .wl-seal")] };
          })
        );
        const form = [...document.querySelectorAll<HTMLElement>(".wl-card, .wl footer")];
        let spans: { top: number; len: number }[] = [];
        const measure = () => {
          // not innerHeight: that changes as a phone's browser bar slides away
          const vh = el.querySelector<HTMLElement>(".wl-stage")!.offsetHeight;
          film.resize(window.innerWidth, vh);
          petals.resize(window.innerWidth, vh);
          spans = sections.map((s) => {
            const top = s.getBoundingClientRect().top + window.scrollY;
            // the last section scrolls in like an ordinary page
            return s.dataset.scene === "flow" ? { top: top - vh, len: vh } : { top, len: s.offsetHeight - vh };
          });
        };
        measure();
        await film.ready();
        if (dead) return film.dispose();

        const ease = (x: number) => {
          const t = Math.min(1, Math.max(0, x));
          return t * t * (3 - 2 * t);
        };
        let scroll = window.scrollY;
        let last = performance.now();
        let seen = scroll;
        let still = last;
        let wall = "";
        const stages = [...el.querySelectorAll<HTMLElement>(".wl-stage")];
        // where every word of a scene is fully in, in T
        const rests = beats.flatMap((bs, i) => bs.map(({ a, z }) => [i + (a <= 0 ? 0 : a + fade(a, z)), i + (z >= 1 ? 1 : z - fade(a, z))]));
        // stopping between two scenes glides on to the nearer one, so nobody is left looking at a blur
        const settle = (y: number) => {
          const i = spans.findLastIndex((s) => y >= s.top);
          if (i < 0 || i >= spans.length - 1 || y > spans[i].top + spans[i].len) return y;
          const px = (T: number) => spans[Math.floor(T)].top + (T % 1) * spans[Math.floor(T)].len;
          if (rests.some(([a, z]) => y >= px(a) && y <= px(z))) return y;
          const near = rests.flat().map(px).reduce((m, v) => (Math.abs(v - y) < Math.abs(m - y) ? v : m));
          return Math.abs(near - y) < 0.32 * window.innerHeight ? near : y;
        };
        const born = last;
        let raf = 0;
        const tick = (now: number) => {
          raf = requestAnimationFrame(tick);
          const dt = Math.min((now - last) / 1000, 0.05);
          last = now;
          const t = (now - born) / 1000;
          if (window.scrollY !== seen) still = now;
          seen = window.scrollY;
          const goal = now - still > 260 ? settle(seen) : seen;
          const step = (goal - scroll) * (1 - Math.exp(-dt * 7));
          scroll += step;
          let T = 0;
          spans.forEach((s, i) => {
            const p = Math.min(1, Math.max(0, (scroll - s.top) / s.len));
            if (scroll >= s.top) T = i + p;
            beats[i].forEach((beat) => {
              const { b, a, z, links } = beat;
              const f = fade(a, z);
              const on = a <= 0 ? 1 : ease((p - a) / f);
              const off = z >= 1 ? 0 : ease((p - (z - f)) / f);
              b.style.setProperty("--p", on.toFixed(3));
              b.style.setProperty("--q", off.toFixed(3));
              beat.on = on * (1 - off) > 0.002;
              // links must leave the tab order when faded; plain copy stays readable to screen readers
              if (links) b.style.visibility = beat.on ? "visible" : "hidden";
            });
          });
          const tone = wallAt(T || ease(t / 3) - 1);
          if (tone !== wall) stages.forEach((s) => s.style.setProperty("--wall", tone));
          wall = tone;
          el.toggleAttribute("data-dusk", T > DUSK[0] && T < DUSK[window.innerWidth > window.innerHeight ? 1 : 2]);
          film.frame(T, ease(t / 3));
          const words = beats.flat().filter((x) => x.on).flatMap((x) => x.words.map((n) => n.getBoundingClientRect()));
          if (T >= 3.9) words.push(...form.map((n) => n.getBoundingClientRect()));
          petals.frame(t, dt, step, words);
        };
        window.addEventListener("resize", measure);
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        raf = requestAnimationFrame(tick);
        setMode("3d");
        stop = () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          window.removeEventListener("resize", measure);
          film.dispose();
          petals.dispose();
        };
      } catch (e) {
        console.error("Scenes unavailable, showing the plain page", e);
        if (!dead) setMode("flat");
      }
    })();

    return () => {
      dead = true;
      stop();
    };
  }, []);

  // on a phone the floating header would sit on the form, so it steps aside there
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => setSeated(e.isIntersecting), { rootMargin: "0px 0px -50% 0px" });
    seen.observe(root.current!.querySelector(".wl-card")!);
    return () => seen.disconnect();
  }, []);

  const submit = async () => {
    if (!name.trim() || !email.trim()) return;
    if (!supabase) {
      setForm("error");
      return;
    }
    setForm("saving");
    const interestLabel =
      interest === "both" ? "the box + the garden" : `the ${interest}`;
    const { error } = await supabase.from("people").insert({
      name: name.trim(),
      email: email.trim(),
      phone: "",
      tags: `landing, interest: ${interestLabel}`,
      notes: note.trim()
        ? `Via landing page: "${note.trim()}"`
        : "Via landing page",
    });
    setForm(error ? "error" : "done");
  };

  return (
    <div ref={root} data-mode={mode} className="wl text-ink">
      <canvas ref={canvas} aria-hidden className="wl-canvas" />
      <canvas ref={drift} aria-hidden className="wl-canvas" />
      <div aria-hidden className="wl-curtain">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" className="h-28 w-28 object-contain" />
      </div>
      <noscript>
        <style>{".wl-curtain{display:none}"}</style>
      </noscript>

      {/* ——— Nav ——— */}
      <header className="wl-nav" data-seated={seated || undefined}>
        <a href="#top" className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="2N botanical monogram" className="h-9 w-9 object-contain" />
          <span className="hidden font-display text-lg font-semibold tracking-[0.18em] lg:inline">SECOND NATURE</span>
        </a>
        <nav className="ml-auto hidden items-center gap-7 md:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="wl-link">
              {n.label}
            </a>
          ))}
        </nav>
        <a href="#rsvp" className="wl-btn wl-btn-fill ml-auto px-5 py-2.5 md:ml-0">
          <span>Save my seat</span>
        </a>
      </header>

      <main>
        {/* ——— Hero ——— words left, flower right */}
        <section id="top" data-scene="hero" className="wl-scene" style={{ "--len": 2.4 } as React.CSSProperties}>
          <div className="wl-stage">
            <Beat at={[0, 0.4]} className="wl-hero">
              <p className="wl-enter label-caps" style={{ color: "var(--color-ink)", animationDelay: "0.4s" }}>
                Plants · Spaces · People
              </p>
              <h1 className="wl-h1" aria-label="A more natural tomorrow">
                {["A more natural", "tomorrow"].map((line, row) => (
                  <span key={line} aria-hidden className="block whitespace-nowrap">
                    {[...line].map((ch, i) => (
                      <span key={i} className="wl-char" style={{ animationDelay: `${0.5 + (row * 9 + i) * 0.055}s` }}>
                        {ch === " " ? "\u00a0" : ch}
                      </span>
                    ))}
                  </span>
                ))}
              </h1>
              <p className="wl-enter wl-lead" style={{ animationDelay: "1.7s" }}>
                A box of handmade things in the mail each month, and a long
                dinner in San Diego
              </p>
              <div className="wl-enter wl-actions" style={{ animationDelay: "2.1s" }}>
                <a href="#rsvp" className="wl-btn wl-btn-fill px-7 py-3">
                  <span>Save my seat</span>
                </a>
                <a href="#nature" className="wl-btn wl-btn-line px-7 py-3">
                  <span>Look around</span>
                </a>
              </div>
              <Still clip="hero" frame={43} side="right" />
              <a href="#nature" aria-label="Scroll to learn more" className="wl-down">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12 4v16m-6-6 6 6 6-6" />
                </svg>
              </a>
            </Beat>
          </div>
        </section>

        {/* ——— Our Nature ——— */}
        <section data-scene="nature" className="wl-scene" style={{ "--len": 6 } as React.CSSProperties}>
          <span id="nature" className="wl-anchor" style={{ "--at": 0.1 } as React.CSSProperties} />
          <div className="wl-stage">
            <Beat at={[0.02, 0.255]} className="wl-center">
              <p className="wl-label">Our Nature</p>
              <h2 className="wl-h2 mt-5">
                <Rise lines={["It was always", "second nature"]} />
              </h2>
              <p className="wl-body mx-auto mt-7 max-w-xl">
                Letters in the mailbox, flowers on the table, a dinner that runs
                late. We make the things that bring those back, by hand, one
                month at a time.
              </p>
              <Still clip="nature" frame={20} />
            </Beat>
            {PILLARS.map((p, i) => (
              <Beat key={p.title} at={p.at} className={`wl-aside wl-item wl-${p.side} ${p.title === "People" ? "wl-high" : ""}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.seal} alt="" width={360} height={482} loading="lazy" className="wl-seal" />
                <h3 className="wl-h3 mt-5">
                  <Rise lines={[p.title]} />
                </h3>
                <p className="wl-body mt-4">{p.copy}</p>
                <Still clip={PILLAR_CLIPS[i]} frame={14} side={i % 2 ? "left" : "right"} />
              </Beat>
            ))}
          </div>
        </section>

        {/* ——— The Box ——— */}
        <section data-scene="box" className="wl-scene" style={{ "--len": 9.4 } as React.CSSProperties}>
          <span id="box" className="wl-anchor" style={{ "--at": 0.09 } as React.CSSProperties} />
          <div className="wl-stage">
            <Beat at={[0.032, 0.21]} className="wl-top">
              <p className="wl-label">The Box</p>
              <h2 className="wl-h2 mt-4">
                <Rise lines={["A box of small handmade", "things, once a month"]} />
              </h2>
              <p className="wl-body mx-auto mt-5 max-w-xl">
                Every month has a theme, and everything inside follows it.
                Printed, pressed, dried and packed by hand.
              </p>
              <Still clip="table" frame={35} />
            </Beat>
            {BOX_ITEMS.map((item, i) => (
              <Beat
                key={item.copy}
                at={[GIFT_START + i * GIFT_STEP - 0.01, GIFT_START + i * GIFT_STEP + GIFT_REST + 0.006]}
                className={`wl-aside wl-item wl-${i % 2 ? "right" : "left"}`}
              >
                <p className="wl-label">Fig. {i + 1}</p>
                <h3 className="wl-h3 mt-2">
                  <Rise lines={item.title} />
                </h3>
                <p className="wl-body mt-4">{item.copy}</p>
                <Still clip="table" frame={53 + i * 21} side={i % 2 ? "left" : "right"} />
              </Beat>
            ))}
            <Beat at={[0.855, 0.965]} className="wl-top">
              <p className="wl-quote">
                Or send one to someone who needs to go outside
              </p>
              <Still clip="table" frame={185} />
            </Beat>
          </div>
        </section>

        {/* ——— The Garden ——— */}
        <section data-scene="garden" className="wl-scene" style={{ "--len": 5.6 } as React.CSSProperties}>
          <span id="garden" className="wl-anchor" style={{ "--at": 0.14 } as React.CSSProperties} />
          <div className="wl-stage">
            <Beat at={[0.05, 0.265]} className="wl-top">
              <p className="wl-label">The Garden</p>
              <h2 className="wl-h2 mt-4">
                <Rise lines={["Every month ends", "at a long table"]} />
              </h2>
              <Still clip="garden" frame={18} />
            </Beat>
            <Beat at={[0.365, 0.565]} className="wl-aside wl-left wl-high wl-wide">
              <h3 className="wl-h3">
                <Rise lines={["Arrive knowing one person,", "leave knowing the whole table"]} />
              </h3>
              <p className="wl-body mt-4">
                Our monthly dinner party. Twenty people, and a menu built around
                the month&rsquo;s theme.
              </p>
              <Still clip="seat" frame={14} side="right" />
            </Beat>
            <Beat at={[0.665, 0.85]} className="wl-aside wl-right wl-high">
              <h3 className="wl-h3">
                <Rise lines={["Clay and wine are next"]} />
              </h3>
              <p className="wl-body mt-4">
                Ceramics lessons, wine tastings, and other excuses to be
                somewhere real
              </p>
              <Still clip="clay" frame={14} side="left" />
            </Beat>
          </div>
        </section>

        {/* ——— RSVP ——— the garland is a picture sized to the card */}
        <section id="rsvp" data-scene="flow" className="wl-rsvp">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/landing/rsvp.webp" alt="" width={1400} height={1820} loading="lazy" fetchPriority="high" className="wl-garland" />
          <div className="arch wl-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="2N botanical monogram" className="mx-auto h-16 w-16 object-contain" />

              {form === "done" ? (
                <>
                  <h2 className="wl-h3 mt-4">
                    You&rsquo;re on the list
                  </h2>
                  <p className="wl-form-lead">
                    We&rsquo;ll write soon, on paper probably. Until then,
                    keep an evening free and an appetite ready.
                  </p>
                </>
              ) : (
                <>
                  <h2 className="wl-h3 mt-4">
                    Save your seat
                  </h2>
                  <p className="wl-form-lead">
                    Tell us what you&rsquo;re here for, and we&rsquo;ll write
                    about the next box and the next table.
                  </p>

                  <form
                    className="mt-7 space-y-3 text-left"
                    onSubmit={(e) => {
                      e.preventDefault();
                      submit();
                    }}
                  >
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Name"
                      aria-label="Name"
                      autoComplete="name"
                      required
                      pattern=".*\S.*"
                      title="Your name"
                      className="w-full rounded-lg border border-earth/40 bg-white/80 px-3 py-2.5 outline-none placeholder:text-ink-muted focus:border-olive-deep"
                    />
                    <input
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      type="email"
                      placeholder="Email"
                      aria-label="Email"
                      autoComplete="email"
                      required
                      className="w-full rounded-lg border border-earth/40 bg-white/80 px-3 py-2.5 outline-none placeholder:text-ink-muted focus:border-olive-deep"
                    />
                    <div className="flex rounded-full border border-earth/40 bg-cream p-1">
                      {(
                        [
                          ["box", "The Box"],
                          ["garden", "The Garden"],
                          ["both", "Both"],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setInterest(val)}
                          aria-pressed={interest === val}
                          className={`flex-auto rounded-full px-2 py-2.5 transition-colors ${
                            interest === val
                              ? "bg-olive-deep text-cream"
                              : "hover:bg-sage/60"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <textarea
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Anything we should know (optional)"
                      aria-label="Anything we should know (optional)"
                      rows={3}
                      className="w-full resize-none rounded-lg border border-earth/40 bg-white/80 px-3 py-2.5 outline-none placeholder:text-ink-muted focus:border-olive-deep"
                    />
                    <button
                      type="submit"
                      disabled={form === "saving"}
                      className="gh-press w-full rounded-full bg-olive-deep py-2.5 text-cream transition-colors hover:bg-ink disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {form === "saving" ? "Planting…" : "Save my seat"}
                    </button>
                    {form === "error" && (
                      <p role="alert" className="text-center">
                        Something wilted. Please try again.
                      </p>
                    )}
                  </form>
                </>
              )}
          </div>
        </section>
      </main>

      {/* ——— Footer ——— */}
      <footer className="border-t border-earth/25 relative z-[3] px-6 py-10 text-center">
        <p className="wl-label">
          a more natural tomorrow
        </p>
        <p className="label-caps mt-3">
          Plants · Spaces · People
        </p>
        <a
          href="/gate"
          aria-label="Studio door"
          className="mt-5 inline-block text-sm text-ink/25 transition-colors hover:text-olive-deep"
        >
          ✳
        </a>
      </footer>
    </div>
  );
}
