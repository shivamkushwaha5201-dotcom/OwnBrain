const fields = ["Profession", "Goal", "Requirements", "Tasks"];
function profile(data) {
  return fields
    .map((key) => {
      const value = data?.[key];
      if (typeof value !== "string" || !value.trim() || value.length > 400)
        throw Error("Please complete " + key);
      return key + ": " + value.trim();
    })
    .join("\n");
}

async function followUp(req, res) {
  try {
    const response = await fetch("http://127.0.0.1:11434/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "qwen",
        stream: false,
        messages: [
          {
            role: "system",
            content:
              "Ask one short, specific follow-up question to personalize an assistant for this person. Refer to their work. Ask about a missing detail, such as an example or output format. Return only the question.",
          },
          {
            role: "user",
            content:
              profile(req.body) +
              "\n" +
              String(req.body.details || "").slice(0, 1000),
          },
        ],
        max_tokens: 80,
        temperature: 0.35,
      }),
      signal: AbortSignal.timeout(90000),
    });
    const answer = (await response.json()).choices?.[0]?.message?.content;
    const question = answer?.trim().split("?")[0];
    if (!response.ok || !question || !answer.includes("?")) throw Error();
    res.json({ question: question + "?" });
  } catch {
    res.status(503).json({
      message:
        "Could not generate a question. Check the local model and try again.",
    });
  }
}

function instructions(data) {
  return {
    chatMode: "chat",
    openAiPrompt: [
      "You are a private assistant specializing in the user's work. Help them accomplish their goal by doing the tasks below. Follow their requirements. Ask for missing information and flag uncertainty.",
      profile(data),
      String(data.details || "").slice(0, 1800),
      "Apply approved corrections across conversations. Newer corrections override conflicting older preferences.",
    ].join("\n"),
  };
}
module.exports = { followUp, instructions };
