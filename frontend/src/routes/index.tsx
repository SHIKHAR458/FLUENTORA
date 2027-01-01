import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  Mic,
  FileChartColumn,
  Upload,
  ArrowUpRight,
  AudioLines,
  BookOpen,
  SpellCheck,
  Plus,
  Menu,
  X,
  ArrowRight,
} from "lucide-react";
import { Brand } from "@/components/Brand";
import { Waveform } from "@/components/Waveform";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "FLUENTORA — Practice speaking English with AI" },
      {
        name: "description",
        content:
          "Practice English out loud with an AI conversation partner and get personalized feedback on fluency, grammar, and vocabulary.",
      },
      { property: "og:title", content: "FLUENTORA — Speak with confidence" },
    ],
  }),
  component: Landing,
});

const skills = [
  {
    icon: AudioLines,
    name: "Fluency",
    text: "Find your natural pace and spot long pauses and filler words.",
  },
  {
    icon: SpellCheck,
    name: "Grammar",
    text: "See your own sentences corrected with clear explanations.",
  },
  {
    icon: BookOpen,
    name: "Vocabulary",
    text: "Discover fresh alternatives to words you use too often.",
  },
];

const steps = [
  [
    "Pick a topic",
    "Talk about your day, rehearse an interview, or share a story. Start with one sentence.",
  ],
  [
    "Take turns",
    "FLUENTORA replies out loud and asks follow-up questions. Read along in the transcript.",
  ],
  ["Review your English", "End the conversation to see what went well and what to practice next."],
];

const questions = [
  [
    "Do I need an account?",
    "You can start a session without signing up. Keep your report link private. Anyone with the link can access the conversation.",
  ],
  [
    "Can I practice without a microphone?",
    "Yes. Type a message to practice grammar and vocabulary. For a fluency score, speak at least one turn so the coach can measure your timing.",
  ],
  [
    "How long should I practice?",
    "Start with a few minutes. A five-minute conversation gives your coach more examples to work with than a single answer.",
  ],
  [
    "What happens to my recordings?",
    "Live practice saves recordings, transcripts and feedback. For uploaded files, FLUENTORA keeps the transcript, word timings and feedback, and discards the media. Groq processes audio and text. Keep report links private.",
  ],
];

function Landing() {
  const menuButton = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <main
      className="aurora-page landing"
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          setOpen(false);
          menuButton.current?.focus();
        }
      }}
    >
      <div className="landing-intro">
        <header className="nav-glass page-width">
          <Brand />
          <button
            ref={menuButton}
            className="menu-toggle"
            aria-controls="home-nav"
            aria-expanded={open}
            aria-label="Toggle navigation"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
          <nav
            id="home-nav"
            className={open ? "nav-links open" : "nav-links"}
            aria-label="Main navigation"
            onClick={() => setOpen(false)}
          >
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <a href="#faq">FAQ</a>
          </nav>
          <Link to="/conversation" className="glass-button nav-cta">
            Get started <ArrowUpRight size={16} />
          </Link>
        </header>

        <section className="hero">
          <div className="hero-art" aria-hidden="true">
            <svg viewBox="0 0 480 360" fill="none">
              <path
                fill="var(--secondary)"
                d="M70 245C-4 142 108 31 241 34c123 2 217 69 193 180-28 125-268 165-364 31Z"
              />
              <g stroke="var(--sage)" strokeWidth="3" strokeLinecap="round">
                <path d="M86 202Q58 150 34 130M393 291q24-55 61-79" />
                <path
                  fill="var(--sage)"
                  d="M57 154Q17 148 18 110Q50 115 57 154M68 170Q42 181 22 159Q42 153 68 170M69 167Q49 129 69 112Q81 136 69 167M418 249Q393 213 422 192Q434 208 418 249M409 266Q438 238 468 250Q447 280 409 266M436 231Q439 191 468 185Q472 214 436 231"
                />
              </g>
              <path
                fill="var(--card)"
                stroke="var(--sage)"
                strokeWidth="2"
                d="M140 54h142a65 65 0 0 1 65 65v66a65 65 0 0 1-65 65h-99l-64 38 10-39a65 65 0 0 1-54-64v-66a65 65 0 0 1 65-65Z"
              />
              <path
                fill="var(--primary)"
                d="M297 196h62a55 55 0 0 1 55 55v1a55 55 0 0 1-35 51l7 27-43-23h-46a55 55 0 0 1 0-111Z"
              />
              <g fill="var(--card)">
                {[300, 328, 356].map((cx) => (
                  <circle key={cx} cx={cx} cy="252" r="7" />
                ))}
              </g>
              <path
                stroke="var(--primary)"
                strokeWidth="5"
                strokeLinecap="round"
                d="m352 67 13-23m7 39 22-13m-13 36 22-1"
              />
            </svg>
            <Waveform />
          </div>
          <div className="hero-copy">
            <h1>
              Speak with <em>confidence.</em>
            </h1>
            <p>
              Your AI English speaking coach. Practice real conversations and get personalized
              feedback on every session.
            </p>
            <div className="hero-actions">
              <Link to="/conversation" className="action-button">
                <Mic size={20} /> Start speaking
              </Link>
              <Link to="/upload" className="glass-button">
                <Upload size={19} /> Upload recording
              </Link>
            </div>
            <Link to="/insights" className="text-link sample-link">
              <FileChartColumn /> View sample report <ArrowRight />
            </Link>
          </div>
        </section>

        <section id="features" aria-label="What you can practice" className="skill-row page-width">
          {skills.map(({ icon: Icon, name, text }) => (
            <article key={name}>
              <div className="skill-icon">
                <Icon size={24} strokeWidth={1.7} />
              </div>
              <div>
                <h2>{name}</h2>
                <p>{text}</p>
              </div>
            </article>
          ))}
        </section>
      </div>
      <section id="how-it-works" className="page-width explainer">
        <div>
          <p className="eyebrow">How it works</p>
          <h2>
            From first word
            <br />
            to <em>feedback.</em>
          </h2>
          <Link className="text-link" to="/insights">
            Explore a sample report <ArrowRight size={16} />
          </Link>
        </div>
        <ol>
          {steps.map(([title, text], i) => (
            <li key={title}>
              <span>0{i + 1}</span>
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="faq" className="page-width explainer">
        <div>
          <p className="eyebrow">FAQ</p>
          <h2>
            Before you <em>start.</em>
          </h2>
        </div>
        <div>
          {questions.map(([title, text]) => (
            <details key={title}>
              <summary>
                {title}
                <Plus size={19} />
              </summary>
              <p>{text}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className="page-width">
        <Brand />
        <Link className="text-link" to="/conversation">
          Start speaking <ArrowRight size={16} />
        </Link>
      </footer>
    </main>
  );
}
