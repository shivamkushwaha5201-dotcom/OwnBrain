import { BookOpenText, GraduationCap } from "@phosphor-icons/react";
import "./Teach.css";
import React, { useRef, useState } from "react";
import { API_BASE } from "@/utils/constants";
import { baseHeaders } from "@/utils/request";

import Memory from "@/models/memory";

export default function Teach({ slug }) {
  const dialog = useRef(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedNotes, setSavedNotes] = useState([]);
  const [deleteId, setDeleteId] = useState(null);
  const [replaceId, setReplaceId] = useState("");
  const endpoint = `${API_BASE}/workspaces/${encodeURIComponent(slug)}/teach`;

  async function loadSavedNotes() {
    setStatus("");
    setSavedNotes([]);
    try {
      const response = await fetch(endpoint, { headers: baseHeaders() });
      const { notes, error } = await response.json();
      if (!response.ok) throw Error(error || "Could not load saved notes.");
      setSavedNotes(notes);
    } catch (error) {
      setStatus(error.message);
    }
  }

  function open() {
    setReplaceId("");
    setDeleteId(null);
    setNote("");
    if (!dialog.current.open) dialog.current.showModal();
    void loadSavedNotes();
  }

  async function remove(id) {
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch(`${endpoint}/${id}`, {
        method: "DELETE",
        headers: baseHeaders(),
      });
      const { deleted, error } = await response.json();
      if (!response.ok || !deleted)
        throw Error(error || "Could not delete memory.");
      setSavedNotes((notes) => notes.filter((entry) => entry.id !== id));
      if (replaceId === String(id)) {
        setReplaceId("");
        setNote("");
      }
      setStatus("Memory deleted.");
    } catch (error) {
      setStatus(error.message);
    } finally {
      setBusy(false);
      setDeleteId(null);
    }
  }

  async function save() {
    setBusy(true);
    setStatus("");
    try {
      const memory = await Memory.saveTaught(
        slug,
        note,
        replaceId ? Number(replaceId) : undefined
      );
      setSavedNotes((notes) => [
        memory,
        ...notes.filter(({ id }) => id !== memory.id),
      ]);
      setReplaceId("");
      setNote("");
      setStatus("Saved for future chats in this workspace.");
    } catch (e) {
      setStatus(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="ob-memory-button ob-teach-button"
        onClick={() => open()}
      >
        <GraduationCap size={17} aria-hidden="true" />
        <span>Teach</span>
      </button>
      <button type="button" className="ob-memory-button" onClick={() => open()}>
        <BookOpenText size={16} aria-hidden="true" />
        <span>Saved Memories</span>
      </button>
      <dialog
        ref={dialog}
        className="ob-teach-dialog teach-dialog m-auto bg-zinc-800 rounded-xl p-6 text-white w-full max-w-md"
        onKeyDown={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-semibold">Teacher Mode</h2>
        <p className="my-3 text-sm text-zinc-300">
          Approve a fact here to remember it across threads. Sending it in chat
          only shares it with that conversation.
        </p>
        <section aria-label="Saved Memories" className="mb-4">
          <h3 className="mb-2 font-medium">Saved Memories</h3>
          {savedNotes.length === 0 ? (
            <p className="text-sm text-zinc-300">No saved memories.</p>
          ) : (
            <ul className="max-h-48 overflow-auto space-y-2">
              {savedNotes.map(({ id, content }) => (
                <li key={id} className="rounded bg-zinc-900 p-2 text-sm">
                  <p className="break-words whitespace-pre-wrap">{content}</p>
                  <div className="mt-2 flex gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setReplaceId(String(id));
                        setNote(content);
                        setStatus("");
                      }}
                    >
                      Edit
                    </button>
                    {deleteId === id ? (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => remove(id)}
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDeleteId(id)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        {replaceId && (
          <p className="text-sm mb-2">
            Editing a saved memory.{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setReplaceId("");
                setNote("");
              }}
            >
              Cancel edit
            </button>
          </p>
        )}
        <textarea
          aria-label="Correction or example"
          className="w-full bg-zinc-900 p-3 rounded-lg"
          rows={4}
          disabled={busy}
          maxLength={500}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setStatus("");
          }}
          placeholder="For lesson plans, always include a materials list."
        />
        <p role="status" className="text-sm my-2">
          {status}
        </p>
        <div className="flex justify-end gap-4">
          <button type="button" onClick={() => dialog.current.close()}>
            Close
          </button>
          <button
            type="button"
            className="ob-primary"
            disabled={busy || !note.trim()}
            onClick={save}
          >
            {replaceId ? "Save changes" : "Approve and save"}
          </button>
        </div>
      </dialog>
    </>
  );
}
