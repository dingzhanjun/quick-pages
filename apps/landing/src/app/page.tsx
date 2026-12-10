import Image from "next/image";
import Link from "next/link";

const APP_URL = "https://app.levrapage.com";
const SIGN_UP = `${APP_URL}/sign-up`;
const SIGN_IN = `${APP_URL}/sign-in`;

// Example addresses that take turns in the hero (CSS animation, see globals.css).
const EXAMPLE_SLUGS = ["your-page", "lisa-cv", "bake-sale", "trip-2026"];

const STEPS = [
  {
    title: "Upload",
    body: (
      <>
        A ZIP with an <code>index.html</code> at the top, or one HTML file. Add a short description
        and choose your address.
      </>
    ),
  },
  {
    title: "Review",
    body: "Every page is checked by a person before it goes public. You can preview it at its real address while you wait.",
  },
  {
    title: "Live",
    body: "Share the link. Upload a new version any time; the current one stays online until the new one is approved.",
  },
];

const FACTS = [
  {
    term: "Your address",
    detail: (
      <>
        You choose the part after <code>go.levrapage.com/</code>, and you can rename it later.
      </>
    ),
  },
  {
    term: "How long it stays up",
    detail: "24 hours, 7 days, 30 days or for good. Change it whenever you like.",
  },
  { term: "Password", detail: "Optional. Visitors enter it once to see the page." },
  {
    term: "What's allowed",
    detail:
      "HTML, CSS, images and fonts, all inside your upload. Scripts are removed, and links to files on other sites don't load. YouTube and Google Maps embeds work.",
  },
  { term: "Size", detail: "Up to 50 MB per upload." },
  {
    term: "Page footer",
    detail: "Every page ends with a small “Powered by levrapage.com” line.",
  },
];

function Brand() {
  return (
    <Link className="brand" href="/">
      <Image
        className="logo"
        src="/logo.png"
        alt=""
        width={106}
        height={108}
        priority
        unoptimized
      />
      levrapage
    </Link>
  );
}

export default function Home() {
  return (
    <>
      <header className="site-header">
        <div className="wrap bar">
          <Brand />
          <nav className="site-nav" aria-label="Main">
            <a className="section-link" href="#steps-title">
              How it works
            </a>
            <a className="section-link" href="#facts-title">
              Good to know
            </a>
            <a href={SIGN_IN}>Sign in</a>
            <a className="button primary small" href={SIGN_UP}>
              Create your page
            </a>
          </nav>
        </div>
      </header>

      <main className="wrap">
        <section className="hero" aria-labelledby="hero-title">
          <h1 id="hero-title" className="address">
            <span className="host">go.levrapage.com/</span>
            <span className="slug" aria-hidden="true">
              {EXAMPLE_SLUGS.map((slug) => (
                <span key={slug}>{slug}</span>
              ))}
            </span>
            <span className="visually-hidden">{EXAMPLE_SLUGS[0]}</span>
          </h1>
          <p className="lede">
            Put a website online at its own address. Upload a ZIP of your site or a single HTML
            file, pick the address, and it goes live once it&apos;s been checked.
          </p>
          <div className="actions">
            <a className="button primary" href={SIGN_UP}>
              Create your page
            </a>
            <a className="button" href={SIGN_IN}>
              Sign in
            </a>
          </div>
        </section>

        <section className="steps" aria-labelledby="steps-title">
          <h2 id="steps-title">How it works</h2>
          <ol>
            {STEPS.map((step) => (
              <li key={step.title}>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="facts" aria-labelledby="facts-title">
          <h2 id="facts-title">Good to know</h2>
          <dl>
            {FACTS.map((fact) => (
              <div key={fact.term}>
                <dt>{fact.term}</dt>
                <dd>{fact.detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="closing">
          <p>Have a page ready?</p>
          <a className="button primary" href={SIGN_UP}>
            Create your page
          </a>
        </section>
      </main>

      <footer className="site-footer">
        <div className="wrap foot">
          <div className="foot-brand">
            <Brand />
            <p>Publish a static website at its own address.</p>
          </div>
          <nav className="foot-links" aria-label="Footer">
            <a href="#steps-title">How it works</a>
            <a href="#facts-title">Good to know</a>
            <a href={SIGN_UP}>Create your page</a>
            <a href={SIGN_IN}>Sign in</a>
            <a href={`${APP_URL}/report`}>Report a page</a>
          </nav>
          <p className="foot-note">
            Published pages live at <code>go.levrapage.com</code>.
          </p>
        </div>
      </footer>
    </>
  );
}
