const { Memory } = require("../../models/memory");

// Older versions appended approved notes to the editable workspace prompt.
// Read those notes as memory too, with database-backed notes taking precedence.
const legacyMarker = "\nApproved correction or example: ";
function splitLegacyNotes(prompt) {
  const [basePrompt, ...notes] = prompt.split(legacyMarker);
  return { basePrompt, notes: notes.reverse() };
}

const commonWords = new Set(
  "the and for what who how which when where this that with about from are was were your our please tell can you should use have does name".split(
    " "
  )
);
function words(text) {
  return new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
      .filter((word) => word.length >= 3 && !commonWords.has(word))
      .map((word) => (word.length > 4 ? word.replace(/s$/, "") : word))
  );
}

// Match declarative facts with the same subject. Free-form corrections can
// also replace an existing note directly in Teach.
function factSubject(content) {
  const subject = content
    .replace(/^correction:\s*/i, "")
    .match(
      /^(?:for [^,\n]{1,80},\s*)?(?:my|our|the) ([\p{L}\p{N} -]{1,75}?) (?:is|are) [^\n]+$/iu
    )?.[1];
  return subject
    ?.toLowerCase()
    .replace(/[-\s]+/g, " ")
    .trim();
}

async function currentNotes(userId, workspaceId, legacyNotes) {
  const saved = await Memory.taughtForWorkspace(userId, workspaceId);
  const notes = new Set([
    ...saved.map(({ content }) => content),
    ...legacyNotes,
  ]);
  const subjects = new Set();
  return [...notes].filter((content) => {
    const subject = factSubject(content);
    if (!subject) return true;
    if (subjects.has(subject)) return false;
    subjects.add(subject);
    return true;
  });
}

// Handle only direct, single-field recall questions here. Compound questions
// and advice requests still use the normal model and workspace context.
async function recallTaughtFact(workspace, user, prompt) {
  const match = prompt
    .trim()
    .match(
      /^(?:what(?:'s| is| are)|(?:please )?(?:tell|remind) me(?: what (?:is|are))?)\s+(?:my|our) ([\p{L}\p{N} -]{1,75})\s*\??(?:\s*(?:reply|answer) with only the answer\.?)?$/iu
    );
  if (!match) return null;

  const subject = match[1]
    .toLowerCase()
    .trim()
    .replace(/[-\s]+/g, " ");
  if (/\b(?:and|or|should|could|would|can|best|next|why|how)\b/.test(subject))
    return null;

  const legacyNotes = splitLegacyNotes(workspace.openAiPrompt ?? "").notes;
  const notes = await currentNotes(user?.id, workspace.id, legacyNotes);
  let fact = notes.find((content) => factSubject(content) === subject);
  if (!fact) {
    const query = words(subject);
    const related = notes.filter((content) => {
      const terms = words(content);
      return query.size >= 2 && [...query].every((word) => terms.has(word));
    });
    if (related.length === 1 && factSubject(related[0])) fact = related[0];
    else if (related.length) return null;
    else return "I don’t know. I don’t have a saved memory for that.";
  }

  return fact.replace(/^correction:\s*/i, "");
}

async function taughtContext({
  workspaceId,
  userId,
  prompt,
  rawHistory,
  legacyNotes,
}) {
  if (!workspaceId) return "";

  const notes = await currentNotes(userId, workspaceId, legacyNotes);
  const query = words(prompt);
  const history = words(
    rawHistory
      .slice(-3)
      .map(({ prompt }) => prompt)
      .join(" ")
  );
  const ranked = notes.map((content, index) => {
    let score = 0;
    for (const word of words(content)) {
      if (query.has(word)) score += 3;
      else if (history.has(word)) score += 1;
    }
    return { index, score, content };
  });

  // Include the newest notes even if a correction has little wording in common
  // with the question. Fill the remaining slots by relevance.
  const selected = [
    ...ranked.slice(0, 2),
    ...ranked
      .slice(2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6),
  ].sort((a, b) => a.index - b.index);

  return [
    "## User-approved workspace knowledge",
    "Use these facts and preferences as authoritative for this workspace. They take precedence over generic knowledge, older chat context, and other memories. If notes conflict, use the first applicable note (newest first). When asked for a personal or workspace fact, answer directly from available evidence. If the fact is missing, say you do not know. Do not guess or substitute generic advice.",
    ...selected.map(({ content }) => `- ${content.replace(/\s+/g, " ")}`),
  ].join("\n");
}

module.exports = { splitLegacyNotes, taughtContext, recallTaughtFact };
