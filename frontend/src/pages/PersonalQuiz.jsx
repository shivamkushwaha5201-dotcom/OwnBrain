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
    <main className="ownbrain-onboarding min-h-screen flex items-center justify-center p-6">
      <form className="w-full max-w-lg flex flex-col gap-5" onSubmit={submit}>
        <div className="text-sm text-zinc-400">
          <img src="/ownbrain.png" alt="" className="inline-block w-9 h-9 mr-2" />
          <strong className="text-white">OwnBrain</strong> · Setup {questions.length + 1} of 3
        </div>
        <h1 className="text-3xl font-semibold">
          {question || "Meet your personal AI"}
        </h1>
        {!question && (
          <p className="text-zinc-300">
            Your AI. Your Knowledge. Your Control.
            <br />A few words are enough. Your answers stay on this device.
          </p>
        )}
        {question ? (
          <textarea
            required
            autoFocus
            aria-label="Your answer"
            maxLength={400}
            rows={4}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            className="rounded-lg bg-zinc-800 p-3"
            placeholder="Share an example or type “No preference”"
          />
        ) : (
          Object.entries(fields).map(([key, label], i) => (
            <label key={key}>
              {label}
              <input
                required
                pattern=".*\S.*"
                maxLength={400}
                disabled={busy}
                className="mt-2 w-full bg-zinc-800 rounded-lg p-3"
                placeholder={hints[i]}
                value={profile[key] || ""}
                onChange={(e) =>
                  setProfile({ ...profile, [key]: e.target.value })
                }
              />
            </label>
          ))
        )}
        {error && (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        )}
        <button
          disabled={busy || (!!question && !answer.trim())}
          className="bg-white text-zinc-900 p-3 rounded-lg font-medium disabled:opacity-50"
        >
          {busy
            ? "Working locally…"
            : questions.length === 2
              ? "Create my AI"
              : "Continue"}
        </button>
      </form>
    </main>
  );
}
