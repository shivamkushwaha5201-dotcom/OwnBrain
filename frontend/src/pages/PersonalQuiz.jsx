import {
  ArrowRight,
  ChatsCircle,
  HardDrives,
  ShieldCheck,
} from "@phosphor-icons/react";
import "./PersonalQuiz.css";
import React, { useState } from "react";
import Workspace from "@/models/workspace";
import System from "@/models/system";
import { API_BASE } from "@/utils/constants";
import { baseHeaders } from "@/utils/request";

const fields = {
  Profession: "What do you do?",
  Goal: "What would you like to achieve?",
  Requirements: "What should your AI keep in mind?",
  Tasks: "What would you like your AI to do?",
};
const hints = [
  "I teach middle school science",
  "Make lessons more engaging",
  "Use simple language and low-cost materials",
  "Suggest experiments and write short quizzes",
];

export default function PersonalQuiz() {
  const [profile, setProfile] = useState({});
  const [questions, setQuestions] = useState([]);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);
  const question = questions.at(-1);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = { ...profile };
      if (question)
        data.details =
          (profile.details || "") + "\n" + question + "\n" + answer.trim();
      if (questions.length < 2) {
        const response = await fetch(API_BASE + "/personal/question", {
          method: "POST",
          headers: { ...baseHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        const result = await response.json();
        if (!result.question)
          throw Error(result.message || "Try again in a moment.");
        setProfile(data);
        setQuestions([...questions, result.question]);
        setAnswer("");
      } else {
        const { workspace, message } = created
          ? { workspace: created }
          : await Workspace.new({ name: "My personal AI", profile: data });
        if (!workspace) throw Error(message || "Could not create workspace.");
        setCreated(workspace);
        if (!(await System.markOnboardingComplete()))
          throw Error("Could not finish setup. Please retry.");
        window.location.assign("/workspace/" + workspace.slug);
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="ownbrain-onboarding">
      <div className="ob-setup-window">
        <aside className="ob-setup-aside">
          <div className="ob-brand">
            <img src="/ownbrain.png" alt="" />
            <span>OwnBrain</span>
          </div>
          <div className="ob-setup-intro">
            <h2>
              Your AI.
              <br /> Your Knowledge.
              <br /> Your Control.
            </h2>
            <p>Build a personal AI around the way you work.</p>
          </div>
          <ul className="ob-setup-benefits">
            <li>
              <HardDrives size={18} aria-hidden="true" /> Runs on this device
            </li>
            <li>
              <ChatsCircle size={18} aria-hidden="true" /> Learns from what you
              save
            </li>
            <li>
              <ShieldCheck size={18} aria-hidden="true" /> Your answers stay
              local
            </li>
          </ul>
        </aside>
        <form className="ob-setup-form" onSubmit={submit}>
          <div className="ob-setup-progress">
            <span>Step {questions.length + 1} of 3</span>
            <span className="ob-progress-bars" aria-hidden="true">
              {[0, 1, 2].map((step) => (
                <i key={step} data-complete={step <= questions.length} />
              ))}
            </span>
          </div>
          <h1>{question || "Make it yours."}</h1>
          <p className="ob-setup-description">
            {question
              ? "A short answer is enough to tailor your workspace."
              : "Tell us a little about your work to set up your personal workspace."}
          </p>
          <div className="ob-setup-fields">
            {question ? (
              <label>
                Your answer
                <textarea
                  key={questions.length}
                  required
                  autoFocus
                  maxLength={400}
                  rows={5}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  placeholder="Share an example or type “No preference”"
                />
              </label>
            ) : (
              Object.entries(fields).map(([key, label], i) => (
                <label key={key}>
                  {label}
                  <input
                    required
                    pattern=".*\S.*"
                    maxLength={400}
                    disabled={busy}
                    placeholder={hints[i]}
                    value={profile[key] || ""}
                    onChange={(e) =>
                      setProfile({ ...profile, [key]: e.target.value })
                    }
                  />
                </label>
              ))
            )}
          </div>
          {error && (
            <p role="alert" className="ob-setup-error">
              {error}
            </p>
          )}
          <div className="ob-setup-actions">
            <button
              className="ob-primary"
              disabled={busy || (!!question && !answer.trim())}
            >
              {busy
                ? "Working locally…"
                : questions.length === 2
                  ? "Create my AI"
                  : "Continue"}
              {!busy && <ArrowRight size={17} aria-hidden="true" />}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
