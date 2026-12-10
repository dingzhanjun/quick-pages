import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ContactForm } from "./contact-form";
import { CopyButton } from "./copy-button";

const APP_URL = "https://app.levrapage.com";
// A live page made from an AI prompt, shown as an example.
const EXAMPLE_PAGE = { title: "Birthday Party", url: "https://go.levrapage.com/party/" };
const SIGN_UP = `${APP_URL}/sign-up`;
const SIGN_IN = `${APP_URL}/sign-in`;

// Example addresses that take turns in the hero (CSS animation, see globals.css).
const EXAMPLE_SLUGS = ["your-page", "lisa-cv", "bake-sale", "trip-2026"];

// Prompts for AI assistants that already fit the rules for hosted pages: one HTML file with the
// CSS inside, no JavaScript, nothing loaded from other websites.
const PROMPTS = [
  {
    title: "A personal page",
    text: "Make a one-page personal website for me in a single HTML file, with the CSS inside it. Include my name, a short bio, my skills and a way to contact me by email. Use a clean, modern design. No JavaScript, and no images or fonts from other websites.",
  },
  {
    title: "An event invitation",
    text: "Make a one-page invitation for my birthday party in a single HTML file, with the CSS inside it. Include the date, time, address, a short welcome message and what to bring. Make it bright and fun. No JavaScript, and no images or fonts from other websites.",
  },
  {
    title: "A small business",
    text: "Make a one-page website for my bakery in a single HTML file, with the CSS inside it. Include what we sell with prices, opening hours, the address and a phone number. Make it warm and inviting. No JavaScript, and no images or fonts from other websites.",
  },
];

const STEPS: { title: string; body: ReactNode }[] = [
  {
    title: "Make",
    body: (
      <>
        No website yet? Ask ChatGPT, or any AI assistant, with a simple prompt (see the examples
        below). Save its answer as <code>index.html</code>.
      </>
    ),
  },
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
            <a className="section-link" href="#contact-title">
              Contact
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
          <p className="tagline">Put your page online for free and quickly.</p>
          <p className="lede">
            Upload a ZIP of your site or a single HTML file, pick the address, and it goes live at
            its own address once it&apos;s been checked.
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

        <section className="make" aria-labelledby="make-title">
          <h2 id="make-title">How to make a page</h2>
          <p className="make-intro">
            Copy one of these prompts into ChatGPT or another AI assistant, change the details to
            yours, and save the answer as <code>index.html</code>. Then upload it.
          </p>
          <div className="prompts">
            {PROMPTS.map((prompt) => (
              <figure key={prompt.title} className="prompt">
                <figcaption>
                  {prompt.title}
                  <CopyButton text={prompt.text} label={`Copy prompt: ${prompt.title}`} />
                </figcaption>
                <blockquote>{prompt.text}</blockquote>
              </figure>
            ))}
          </div>
          <p className="example">
            See one live:{" "}
            <a href={EXAMPLE_PAGE.url} target="_blank" rel="noopener">
              {EXAMPLE_PAGE.title}
            </a>
            , a page made from a prompt like these and published at{" "}
            <code>go.levrapage.com/party/</code>.
          </p>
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

        <section className="contact" aria-labelledby="contact-title">
          <h2 id="contact-title">Contact us</h2>
          <p className="contact-intro">
            Questions, problems or ideas? Send us a message and we&apos;ll reply by email.
          </p>
          <ContactForm />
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
            <a href="#contact-title">Contact</a>
            <a href={EXAMPLE_PAGE.url} target="_blank" rel="noopener">
              Example page
            </a>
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
