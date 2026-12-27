"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import "./welcome.css";

// Must match GIFT_START / GIFT_STEP in components/landing/world.ts; that module
// is loaded lazily so three.js never blocks first paint.
const GIFT_START = 0.27;
const GIFT_STEP = 0.096;

const NAV = [
  { href: "#nature", label: "Our Nature" },
  { href: "#box", label: "The Box" },
  { href: "#garden", label: "The Garden" },
];

const PILLARS = [
  {
    ornament: "sprig",
    title: "Plants",
    copy: "Living things in your hands. Dried blooms, seeds of ideas, the slow rhythm of things that grow.",
    at: [0.37, 0.57],
    side: "left",
  },
  {
    ornament: "cameo-sprig",
    title: "Spaces",
    copy: "Rooms and tables worth lingering in. Candlelight, paper, clay, and places that ask you to stay a while.",
    at: [0.6, 0.78],
    side: "right",
  },
  {
    ornament: "seal-blooms",
    title: "People",
    copy: "Ten strangers become dinner companions. Community built the old way: in person, on purpose.",
    at: [0.8, 0.97],
    side: "left",
  },
];

const BOX_ITEMS = [
  { ornament: "seal-moth", title: "Embossed postcards", copy: "Hand drawn, pressed into cream paper, made to be mailed." },
  { ornament: "cameo-tulip", title: "Dried flowers", copy: "A small bouquet from the season, preserved at its best." },
  { ornament: "acanthus", title: "A poem", copy: "Something short enough to memorize, good enough to want to." },
  { ornament: "flourish", title: "Song of the month", copy: "One song, one playlist. The month's soundtrack." },
  { ornament: "star", title: "Flash tattoo ideas", copy: "Whimsical little designs, in case you're feeling brave." },
  { ornament: "sprig", title: "Prompts to create", copy: "Invitations to draw, write, plant, and make with your hands." },
];

const ART = ["seal-moth", "cameo-tulip", "cameo-sprig", "seal-blooms", "acanthus", "flourish", "star", "sprig"];

type FormState = "idle" | "saving" | "done" | "error";
// loading: curtain down · 3d: scroll drives the scene · flat: plain page for
// reduced motion or no WebGL
type Mode = "loading" | "3d" | "flat";

function Ornament({ name, className = "" }: { name: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/ornaments/${name}.svg`} alt="" aria-hidden className={`inline-block object-contain ${className}`} />
  );
}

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

async function loadArt() {
  const files: Record<string, string> = { logo: "/logo.png", arch: "/brand/logo-arch-badge.png" };
  ART.forEach((n) => (files[n] = `/ornaments/${n}.svg`));
  const art: Record<string, HTMLImageElement> = {};
  await Promise.all(
    Object.entries(files).map(async ([k, src]) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      art[k] = img;
    })
  );
  return art;
}

export default function LandingPage() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>("loading");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [interest, setInterest] = useState<"box" | "garden" | "both">("both");
  const [note, setNote] = useState("");
  const [form, setForm] = useState<FormState>("idle");

  useEffect(() => {
    const el = root.current!;
    const cv = canvas.current!;
    let dead = false;
    let stop = () => {};

    (async () => {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setMode("flat");
      try {
        const css = getComputedStyle(document.documentElement);
        const fonts = {
          display: css.getPropertyValue("--font-cormorant").trim(),
          body: css.getPropertyValue("--font-karla").trim(),
        };
        const [{ World }, art] = await Promise.all([
          import("@/components/landing/world"),
          loadArt(),
          document.fonts.load(`600 40px ${fonts.display}`),
          document.fonts.load(`italic 400 40px ${fonts.display}`),
          document.fonts.load(`500 40px ${fonts.body}`),
        ]);
        if (dead) return;
        const world = new World(cv, art, fonts, Math.min(window.innerWidth, window.innerHeight) < 700);

        const sections = [...el.querySelectorAll<HTMLElement>("[data-scene]")];
        const beats = sections.map((s) =>
          [...s.querySelectorAll<HTMLElement>("[data-beat]")].map((b) => {
            const [a, z] = b.dataset.beat!.split(",").map(Number);
            return { b, a, z, links: !!b.querySelector("a") };
          })
        );
        let spans: { top: number; len: number }[] = [];
        const measure = () => {
          const vh = window.innerHeight;
          world.resize(window.innerWidth, vh);
          spans = sections.map((s) => {
            const top = s.getBoundingClientRect().top + window.scrollY;
            // the last section scrolls in like an ordinary page
            return s.dataset.scene === "flow" ? { top: top - vh, len: vh } : { top, len: s.offsetHeight - vh };
          });
        };
        measure();
        await world.warm();
        if (dead) return world.dispose();

        const ease = (x: number) => {
          const t = Math.min(1, Math.max(0, x));
          return t * t * (3 - 2 * t);
        };
        let scroll = window.scrollY;
        let last = performance.now();
        const born = last;
        let raf = 0;
        const tick = (now: number) => {
          raf = requestAnimationFrame(tick);
          const dt = Math.min((now - last) / 1000, 0.05);
          last = now;
          const t = (now - born) / 1000;
          scroll += (window.scrollY - scroll) * (1 - Math.exp(-dt * 7));
          let T = 0;
          spans.forEach((s, i) => {
            const p = Math.min(1, Math.max(0, (scroll - s.top) / s.len));
            if (scroll >= s.top) T = i + p;
            beats[i].forEach(({ b, a, z, links }) => {
              const f = Math.min(0.05, (z - a) * 0.3);
              const on = a <= 0 ? 1 : ease((p - a) / f);
              const off = z >= 1 ? 0 : ease((p - (z - f)) / f);
              b.style.setProperty("--p", on.toFixed(3));
              b.style.setProperty("--q", off.toFixed(3));
              // links must leave the tab order when faded; plain copy stays readable to screen readers
              if (links) b.style.visibility = on * (1 - off) > 0.002 ? "visible" : "hidden";
            });
          });
          const sky = world.frame(T, Math.min(1, t / 3.4), t, dt, card.current?.getBoundingClientRect() ?? null);
          el.style.setProperty("--sky", `#${sky.getHexString()}`);
        };
        const onMove = (e: PointerEvent) => world.point(e.clientX, e.clientY);
        window.addEventListener("resize", measure);
        window.addEventListener("pointermove", onMove, { passive: true });
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        raf = requestAnimationFrame(tick);
        setMode("3d");
        stop = () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          window.removeEventListener("resize", measure);
          window.removeEventListener("pointermove", onMove);
          world.dispose();
        };
      } catch (e) {
        console.error("3D scene unavailable, showing the plain page", e);
        if (!dead) setMode("flat");
      }
    })();

    return () => {
      dead = true;
      stop();
    };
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
      <div aria-hidden className="wl-grain" />
      <div aria-hidden className="wl-curtain">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" className="h-28 w-28 object-contain" />
      </div>
      <noscript>
        <style>{".wl-curtain{display:none}"}</style>
      </noscript>

      {/* ——— Nav ——— */}
      <header className="wl-nav">
        <a href="#top" className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="2N botanical monogram" className="h-9 w-9 object-contain" />
          <span className="hidden font-display text-lg font-semibold tracking-[0.18em] sm:inline">SECOND NATURE</span>
        </a>
        <nav className="ml-auto hidden items-center gap-7 text-sm sm:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="wl-link">
              {n.label}
            </a>
          ))}
        </nav>
        <a href="#rsvp" className="wl-btn wl-btn-fill ml-auto px-5 py-1.5 sm:ml-0">
          <span>RSVP</span>
        </a>
      </header>

      <main>
        {/* ——— Hero ——— the headline sits behind the canvas so petals pass in front of it */}
        <section id="top" data-scene="hero" className="wl-scene" style={{ "--len": 2.4 } as React.CSSProperties}>
          <div className="wl-stage wl-behind">
            <Beat at={[0, 0.4]} className="wl-hero">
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
            </Beat>
          </div>
          <div className="wl-stage wl-over">
            <Beat at={[0, 0.34]} className="wl-hero">
              <p className="wl-enter label-caps wl-hero-top" style={{ color: "var(--color-ink)", animationDelay: "0.4s" }}>
                Plants · Spaces · People
              </p>
              <div className="wl-hero-low">
                <p className="wl-enter max-w-md font-display text-xl italic leading-relaxed sm:text-2xl" style={{ animationDelay: "1.7s" }}>
                  A San Diego studio reconnecting people with real life. Nature,
                  art, ritual, and one another.
                </p>
                <div className="wl-enter mt-7 flex flex-wrap items-center gap-3" style={{ animationDelay: "2.1s" }}>
                  <a href="#rsvp" className="wl-btn wl-btn-fill px-7 py-3">
                    <span>Save me a seat ❀</span>
                  </a>
                  <a href="#nature" className="wl-btn wl-btn-line px-7 py-3">
                    <span>Look around</span>
                  </a>
                </div>
              </div>
              <a href="#nature" aria-label="Scroll to learn more" className="wl-down">
                ↓
              </a>
            </Beat>
          </div>
        </section>

        {/* ——— Our Nature ——— */}
        <section data-scene="nature" className="wl-scene" style={{ "--len": 5.4 } as React.CSSProperties}>
          <span id="nature" className="wl-anchor" style={{ "--at": 0.1 } as React.CSSProperties} />
          <div className="wl-stage wl-over">
            <Beat at={[0.01, 0.27]} className="wl-center">
              <p className="label-caps">Our Nature</p>
              <h2 className="wl-h2 mt-5">
                <Rise lines={["Connection to nature isn’t a trend.", "It’s in your biology."]} />
              </h2>
              <p className="wl-body mx-auto mt-7 max-w-xl">
                In an ever digitalizing world, Second Nature is a quiet
                counterweight. Tangible things made by hand, evenings spent at
                long tables, and small rituals that make life whimsical again.
                It&rsquo;s not an app. It arrives in the mail, and it ends at
                dinner.
              </p>
            </Beat>
            {PILLARS.map((p) => (
              <Beat key={p.title} at={p.at} className={`wl-aside wl-${p.side}`}>
                <Ornament name={p.ornament} className="wl-orn" />
                <h3 className="wl-h3 mt-5">
                  <Rise lines={[p.title]} />
                </h3>
                <p className="wl-body mt-4">{p.copy}</p>
              </Beat>
            ))}
          </div>
        </section>

        {/* ——— The Box ——— */}
        <section data-scene="box" className="wl-scene" style={{ "--len": 8.4 } as React.CSSProperties}>
          <span id="box" className="wl-anchor" style={{ "--at": 0.09 } as React.CSSProperties} />
          <div className="wl-stage wl-over">
            <Beat at={[0.03, 0.2]} className="wl-top">
              <p className="label-caps">The Box</p>
              <h2 className="wl-h2 mt-4">
                <Rise lines={["A monthly mailer that makes", "life whimsical again"]} />
              </h2>
              <p className="wl-body mx-auto mt-5 max-w-xl">
                Each month carries a theme, and each box carries it to your
                door. Printed, pressed, dried, and assembled by hand. No two
                months are the same.
              </p>
            </Beat>
            {BOX_ITEMS.map((item, i) => (
              <Beat
                key={item.title}
                at={[GIFT_START + i * GIFT_STEP - 0.005, GIFT_START + (i + 1) * GIFT_STEP - 0.005]}
                className={`wl-aside wl-${i % 2 ? "right" : "left"}`}
              >
                <Ornament name={item.ornament} className="wl-orn" />
                <h3 className="wl-h3 mt-5">
                  <Rise lines={[item.title]} />
                </h3>
                <p className="wl-body mt-4">{item.copy}</p>
              </Beat>
            ))}
            <Beat at={[0.885, 0.99]} className="wl-top">
              <p className="wl-quote">
                It also makes a lovely gift, a box that says
                <span className="block text-olive-deep"> &ldquo;go outside, make something.&rdquo;</span>
              </p>
            </Beat>
          </div>
        </section>

        {/* ——— The Garden ——— */}
        <section data-scene="garden" className="wl-scene" style={{ "--len": 5 } as React.CSSProperties}>
          <span id="garden" className="wl-anchor" style={{ "--at": 0.14 } as React.CSSProperties} />
          <div className="wl-stage wl-over">
            <Beat at={[0.05, 0.28]} className="wl-top">
              <p className="label-caps">The Garden</p>
              <h2 className="wl-h2 mt-4">
                <Rise lines={["Every month ends", "at a long table"]} />
              </h2>
            </Beat>
            <Beat at={[0.33, 0.58]} className="wl-aside wl-left">
              <p className="wl-body">
                The Garden is our monthly dinner party. Ten invited guests, each
                with a plus one. Twenty people, flowers down the table, a menu
                built around the month&rsquo;s theme. You arrive knowing one
                person and leave knowing twenty.
              </p>
            </Beat>
            <Beat at={[0.62, 0.84]} className="wl-aside wl-right">
              <p className="wl-body">
                And it&rsquo;s only the beginning. Ceramics lessons, wine
                tastings, and other excuses to be somewhere real are on the way.
              </p>
            </Beat>
          </div>
        </section>

        {/* ——— RSVP ——— the garland is hung around this card by the scene */}
        <section id="rsvp" data-scene="flow" className="wl-rsvp">
          <div ref={card} className="arch wl-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="2N botanical monogram" className="mx-auto h-16 w-16 object-contain" />
              <p className="label-caps mt-4">Join us</p>

              {form === "done" ? (
                <>
                  <h2 className="mt-5 font-display text-3xl font-semibold">
                    You&rsquo;re on the list.
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                    We&rsquo;ll write soon, on paper probably. Until then,
                    keep an evening free and an appetite ready.
                  </p>
                  <div className="mt-6 text-2xl text-olive">❀</div>
                </>
              ) : (
                <>
                  <h2 className="mt-5 font-display text-3xl font-semibold tracking-tight">
                    Save your seat
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                    Tell us who you are and what calls to you. We&rsquo;ll be
                    in touch about the next box and the next table.
                  </p>

                  <div className="mt-7 space-y-3 text-left">
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="your name"
                      className="w-full rounded-lg border border-earth/40 bg-white/80 px-3 py-2 text-sm outline-none placeholder:text-ink-muted focus:border-olive-deep"
                    />
                    <input
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      type="email"
                      placeholder="your email"
                      className="w-full rounded-lg border border-earth/40 bg-white/80 px-3 py-2 text-sm outline-none placeholder:text-ink-muted focus:border-olive-deep"
                    />
                    <div className="flex rounded-full border border-earth/40 bg-cream p-1">
                      {(
                        [
                          ["box", "The Box"],
                          ["garden", "The Garden"],
                          ["both", "Both ❀"],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          onClick={() => setInterest(val)}
                          className={`flex-1 rounded-full py-1.5 text-sm transition-colors ${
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
                      placeholder="anything you'd like us to know (optional)"
                      rows={3}
                      className="w-full resize-none rounded-lg border border-earth/40 bg-white/80 px-3 py-2 text-sm outline-none placeholder:text-ink-muted focus:border-olive-deep"
                    />
                    <button
                      onClick={submit}
                      disabled={
                        form === "saving" || !name.trim() || !email.trim()
                      }
                      className="gh-press w-full rounded-full bg-olive-deep py-2.5 text-sm text-cream transition-colors hover:bg-ink disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {form === "saving" ? "Planting…" : "Count me in"}
                    </button>
                    {form === "error" && (
                      <p className="text-center text-xs text-ink-muted">
                        Something wilted. Please try again, or write to us
                        directly.
                      </p>
                    )}
                  </div>
                </>
              )}
          </div>
        </section>
      </main>

      {/* ——— Footer ——— */}
      <footer className="border-t border-earth/25 relative z-[3] px-6 py-10 text-center">
        <p className="font-display text-lg italic text-ink-muted">
          a more natural tomorrow
        </p>
        <p className="label-caps mt-3">
          Second Nature · San Diego · Plants · Spaces · People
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
