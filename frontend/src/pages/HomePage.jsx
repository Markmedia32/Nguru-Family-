import { useEffect, useState } from "react";
import phoneVideo from "../assets/Nguru Family.mp4";
import desktopVideo from "../assets/Secret SANTA Desktop.mp4";

const CHRISTMAS_DAY = new Date("2026-12-25T00:00:00+03:00").getTime();
const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

async function request(url, body) {
  const response = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    credentials: "same-origin",
    cache: "no-store",
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || "Please try again.");
  return result;
}

function useCountdown() {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = Math.max(0, CHRISTMAS_DAY - now);

  return {
    days: Math.floor(remaining / 86_400_000),
    hours: Math.floor((remaining / 3_600_000) % 24),
    minutes: Math.floor((remaining / 60_000) % 60),
    seconds: Math.floor((remaining / 1000) % 60),
    arrived: remaining === 0,
  };
}

function useResponsiveVideo() {
  const [isPhone, setIsPhone] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)");
    const update = () => setIsPhone(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return isPhone ? phoneVideo : desktopVideo;
}

function useScrollReveal() {
  useEffect(() => {
    document.documentElement.classList.add("motion-ready");

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.18 }
    );

    document.querySelectorAll("[data-reveal]").forEach((item) => {
      observer.observe(item);
    });

    return () => {
      observer.disconnect();
      document.documentElement.classList.remove("motion-ready");
    };
  }, []);
}

function Countdown() {
  const time = useCountdown();

  if (time.arrived) {
    return <p className="clock-arrived">It’s Christmas Day.</p>;
  }

  return (
    <div className="digital-clock" aria-label="Countdown to Christmas Day">
      {[
        ["DAYS", time.days],
        ["HOURS", time.hours],
        ["MINUTES", time.minutes],
        ["SECONDS", time.seconds],
      ].map(([label, value]) => (
        <div className="clock-unit" key={label}>
          <span className="clock-face">{String(value).padStart(2, "0")}</span>
          <span className="clock-label">{label}</span>
        </div>
      ))}
    </div>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  minLength,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input-wrap">
        <input
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={onChange}
          minLength={minLength}
          required
        />
        <button
          className="password-visibility"
          type="button"
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}

function EyeIcon({ crossed = false }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="2.7" />
      {crossed && <path d="m4 4 16 16" />}
    </svg>
  );
}

const confettiColors = ["#a71931", "#d1a64e", "#173c2a", "#fff4d7", "#7a1828"];

function Confetti() {
  return (
    <div className="reveal-confetti" aria-hidden="true">
      {Array.from({ length: 46 }, (_, index) => (
        <i
          key={index}
          style={{
            "--confetti-index": index,
            "--confetti-color": confettiColors[index % confettiColors.length],
          }}
        />
      ))}
    </div>
  );
}

export default function Homepage() {
  useScrollReveal();

  const video = useResponsiveVideo();

  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [mode, setMode] = useState("identify");
  const [revealPhase, setRevealPhase] = useState("idle");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recipient, setRecipient] = useState("");

  async function identifyAttendee(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await request("/api/account/status", { name: name.trim() });
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMode(result.needsSetup ? "setup" : "login");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function createAccount(event) {
    event.preventDefault();
    setError("");

    if (newPassword.length < 10) {
      setError("Choose a password with at least 10 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Those passwords don’t match yet.");
      return;
    }

    setLoading(true);
    setRevealPhase("sealing");

    try {
      await request("/api/account/setup", {
        name: name.trim(),
        password: newPassword,
      });

      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMode("setupComplete");
      setRevealPhase("idle");
    } catch (requestError) {
      setRevealPhase("idle");
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function signIn(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      await request("/api/account/login", {
        name: name.trim(),
        password,
      });

      setPassword("");
      setMode("ready");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function openLockbox() {
    setError("");
    setRecipient("");
    setRevealPhase("shuffling");

    try {
      // Fetches the saved assignment. This does not run the draw again.
      const assignmentPromise = request("/api/draw/my-assignment", {});

      await wait(2200);
      const result = await assignmentPromise;

      if (!result.recipient) {
        throw new Error("Your draw is not ready yet.");
      }

      setRevealPhase("thread");
      await wait(1800);

      setRevealPhase("drumroll");
      await wait(1900);

      setRecipient(result.recipient);
      setMode("revealed");
      setRevealPhase("idle");
    } catch (requestError) {
      setRevealPhase("idle");
      setError(requestError.message);
    }
  }

  async function signOut() {
    setError("");

    try {
      await request("/api/account/logout", {});
    } catch {
      // Clear the page state even if the server session has expired.
    } finally {
      setName("");
      setPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setRecipient("");
      setRevealPhase("idle");
      setMode("identify");
    }
  }

  function hideRecipient() {
    setRecipient("");
    setRevealPhase("idle");
    setMode("ready");
  }

  const isRevealing = ["shuffling", "thread", "drumroll"].includes(revealPhase);

  return (
    <main className="nguru-site">
      <section className="hero" id="home">
        <header className="navbar">
          <a className="brand" href="#home" aria-label="Nguru Family home">
            <span className="brand-mark">N</span>
            <span>NGURU FAMILY</span>
          </a>

          <nav aria-label="Main navigation">
            <a href="#countdown">Christmas Day</a>
            <a href="#how-it-works">How it works</a>
            <a className="nav-lockbox" href="#lockbox">Secret Santa Lockbox</a>
          </nav>
        </header>

        <div className="hero-video-frame">
          <video
            className="hero-video-backdrop"
            key={`backdrop-${video}`}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden="true"
            tabIndex={-1}
          >
            <source src={video} type="video/mp4" />
          </video>

          <video
            className="hero-video"
            key={video}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-label="Nguru Family Christmas video"
          >
            <source src={video} type="video/mp4" />
          </video>
        </div>

        <a className="hero-scroll" href="#countdown" aria-label="Scroll to countdown">
          <span />
        </a>
      </section>

      <section className="countdown-section" id="countdown">
        <div className="countdown-content" data-reveal>
          <p className="eyebrow">MERU · 25 DECEMBER 2026</p>
          <h1>Christmas Day countdown</h1>
          <Countdown />
          <p className="time-note">Kenya time · East Africa Time</p>
        </div>
      </section>

      <section className="steps-section" id="how-it-works">
        <div className="steps-heading" data-reveal>
          <p className="eyebrow">SECRET SANTA</p>
          <h2>How it works</h2>
          <p>Three steps. Your draw stays private.</p>
        </div>

        <div className="steps-list">
          <article className="step" data-reveal>
            <span className="step-number">01</span>
            <div>
              <h3>Set up your account once</h3>
              <p>
                Enter your name and choose a password. You’ll use that password
                when you return to your Lockbox.
              </p>
            </div>
          </article>

          <article className="step" data-reveal>
            <span className="step-number">02</span>
            <div>
              <h3>Open your Lockbox</h3>
              <p>
                Sign in with your name and password. Select “Reveal my person”
                to see who you’re gifting.
              </p>
            </div>
          </article>

          <article className="step" data-reveal>
            <span className="step-number">03</span>
            <div>
              <h3>Keep the surprise</h3>
              <p>
                Your recipient is saved for this year’s draw. It won’t be
                rerolled or changed.
              </p>
            </div>
          </article>
        </div>
      </section>

      <section className="lockbox-section" id="lockbox">
        <div className="lockbox-heading" data-reveal>
          <p className="lockbox-kicker">NGURU FAMILY · 2026</p>
          <h2>
            Secret Santa
            <br />
            Lockbox
          </h2>
          <p>Your assignment is private. Only your own Lockbox can show it.</p>
        </div>

        <div className={`lockbox ${mode === "revealed" ? "lockbox--revealed" : ""}`}>
          {mode !== "revealed" && (
            <div className="lockbox-top">
              <span>PRIVATE FAMILY DRAW</span>
              <span>MERU · CHRISTMAS</span>
            </div>
          )}

          {mode === "identify" && (
            <form className="lockbox-form" onSubmit={identifyAttendee}>
              <label htmlFor="account-name">Your name</label>
              <input
                id="account-name"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Enter your full name"
                required
              />

              <button className="lockbox-button" disabled={loading}>
                {loading ? "Checking your account…" : "Continue"}
              </button>
            </form>
          )}

          {mode === "setup" && (
            <form
              className={`lockbox-form ${loading ? "lockbox-form--sealing" : ""}`}
              onSubmit={createAccount}
            >
              <p className="form-intro">Choose your Lockbox password</p>

              <PasswordField
                id="new-password"
                label="Create password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                minLength={10}
              />

              <PasswordField
                id="confirm-password"
                label="Confirm password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={10}
              />

              <button className="lockbox-button" disabled={loading}>
                {loading ? "Securing your Lockbox…" : "Save password"}
              </button>
            </form>
          )}

          {mode === "setupComplete" && (
            <div className="setup-complete" aria-live="polite">
              <div className="setup-lock" aria-hidden="true">
                <span />
              </div>
              <p className="setup-kicker">PASSWORD SAVED</p>
              <h3>Your Lockbox<br />is ready.</h3>
              <button
                className="lockbox-button"
                type="button"
                onClick={() => setMode("ready")}
              >
                Continue to my Lockbox
              </button>
            </div>
          )}

          {mode === "login" && (
            <form className="lockbox-form" onSubmit={signIn}>
              <p className="form-intro">Enter your password to access your Lockbox</p>

              <PasswordField
                id="login-password"
                label="Password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />

              <button className="lockbox-button" disabled={loading}>
                {loading ? "Unlocking…" : "Unlock my Lockbox"}
              </button>
            </form>
          )}

          {mode === "ready" && (
            <div className="lockbox-ready">
              <p>Signed in as <strong>{name}</strong></p>

              {isRevealing ? (
                <div className={`reveal-process reveal-process--${revealPhase}`} aria-live="polite">
                  <div className="shuffle-stage" aria-hidden="true">
                    {Array.from({ length: 9 }, (_, index) => (
                      <span key={index} style={{ "--shuffle-index": index }}>
                        ✦
                      </span>
                    ))}
                    <i className="shuffle-thread" />
                  </div>

                  <p className="process-title">
                    {revealPhase === "shuffling" && "Shuffling the names"}
                    {revealPhase === "thread" && "The golden thread has chosen"}
                    {revealPhase === "drumroll" && "Drumroll, please"}
                  </p>

                  <p className="process-caption">
                    Your saved match is being prepared.
                  </p>
                </div>
              ) : (
                <>
                  <button
                    className="lockbox-button"
                    type="button"
                    onClick={openLockbox}
                  >
                    Reveal my person
                  </button>
                  <p className="lockbox-draw-note">
                    Your result is saved and won’t be changed.
                  </p>
                </>
              )}

              <button
                className="text-button"
                type="button"
                onClick={signOut}
                disabled={isRevealing}
              >
                Sign out
              </button>
            </div>
          )}

          {mode === "revealed" && (
            <div className="assignment-card" aria-live="polite">
              <Confetti />

              <span className="assignment-seal" aria-hidden="true" />
              <p className="assignment-script">You are gifting...</p>
              <h3>{recipient}</h3>
              <span className="assignment-rule" />
              <p className="assignment-secret">Shhh! It’s a secret</p>

              <button
                className="hide-giftee"
                type="button"
                onClick={hideRecipient}
              >
                <EyeIcon crossed />
                Hide my giftee
              </button>
            </div>
          )}

          {error && (
            <p className="lockbox-error" role="alert">
              {error}
            </p>
          )}

          {mode !== "revealed" && (
            <p className="lockbox-footnote">
              One assignment per person · Saved securely · No rerolls
            </p>
          )}
        </div>
      </section>

      <footer className="footer">
        <span>THE NGURU FAMILY</span>
        <a href="#home">Back to the video ↑</a>
        <span>24—28 DECEMBER 2026 · MERU</span>
      </footer>
    </main>
  );
}