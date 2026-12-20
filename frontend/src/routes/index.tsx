import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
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
import { VoiceOrb } from "@/components/VoiceOrb";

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
  const [open, setOpen] = useState(false);
  return (
    <main
      className="aurora-page landing"
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <div className="landing-intro">
        <header className="nav-glass page-width">
          <Brand />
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
          <button
            className="menu-toggle"
            aria-controls="home-nav"
            aria-expanded={open}
            aria-label="Toggle navigation"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </header>

        <section className="hero">
          <VoiceOrb landscape />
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
