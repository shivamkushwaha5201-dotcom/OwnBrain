const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { _electron: electron } = require(process.env.OWNBRAIN_PLAYWRIGHT_MODULE);

const executablePath = path.join(process.env.LOCALAPPDATA, "Programs", "OwnBrain", "OwnBrain.exe");
const storage = path.join(process.env.LOCALAPPDATA, "OwnBrain", "runtime", "server", "storage");
const root = "http://127.0.0.1:3001";
const memory = "My release checklist color is Copper Jade.";
const env = { ...process.env };
delete env.OWNBRAIN_MODEL_ORIGIN;

async function close(application) {
  if (application) await application.close();
}

async function recall(page) {
  // A fresh thread must use the saved database record, without previous chat context.
  const base = root + "/api/workspace/my-personal-ai/thread";
  const opts = { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" };
  const threadResponse = await fetch(base + "/new", opts);
  assert(threadResponse.ok);
  const { thread } = await threadResponse.json();
  await page.goto(root + "/workspace/my-personal-ai/t/" + thread.slug);
  const composer = page.getByRole("textbox", { name: "Send a message" });
  await composer.fill("What is my release checklist color?");
  await page.getByRole("button", { name: "Send prompt message to workspace" }).click();
  await page.getByText(memory, { exact: true }).last().waitFor({ timeout: 15000 });
}

async function verifyDocument() {
  const url = root + "/api/workspace/my-personal-ai";
  const filename = "windows-smoke.txt";
  const data = new FormData();
  data.append("file", new Blob(["The fictional Windows installer demo meeting is at Cedar Hall."]), filename);
  const upload = await fetch(url + "/upload", { method: "POST", body: data });
  assert((await upload.json()).success);
  const json = { "Content-Type": "application/json" };
  const file = (await fs.readdir(path.join(storage, "documents", "custom-documents"))).find(name => name.startsWith("windows-smoke"));
  assert(file);
  const indexed = await fetch(url + "/update-embeddings", { method: "POST", headers: json,
    body: JSON.stringify({ adds: ["custom-documents/" + file], deletes: [] }) });
  assert(indexed.ok, await indexed.text());
  const reply = await fetch(url + "/stream-chat", { method: "POST", headers: json,
    body: JSON.stringify({message:"What venue does the uploaded document name for the installer demo meeting?"}) });
  const chunks = (await reply.text()).split("\n").filter(line=>line.startsWith("data:")).map(line=>JSON.parse(line.slice(5)));
  assert(chunks.some(chunk => chunk.sources?.some(source => source.title === filename)));
  assert.match(chunks.map(chunk => chunk.textResponse ?? "").join(""), /Cedar Hall/i);
}

async function main() {
  await fs.access(executablePath);
  await assert.rejects(fs.access(path.join(storage, "anythingllm.db")));
  let application;
  try {
    application = await electron.launch({ executablePath, env });
    const page = await application.firstWindow();
    await page.waitForURL("**/onboarding", { timeout: 600000 });
    const text = page.getByRole("textbox");
    for (const [i, value] of ["Editor", "Plan reading guides", "Use plain language", "Draft book club questions"].entries())
      await text.nth(i).fill(value);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("textbox", { name: "Your answer" }).fill("The guides are for a local library.", { timeout: 90000 });
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Create my AI" }).waitFor({ timeout: 90000 });
    await page.getByRole("textbox", { name: "Your answer" }).fill("Use three questions per guide.");
    await page.getByRole("button", { name: "Create my AI" }).click();
    await page.getByRole("button", { name: "Teach", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox").fill(memory);
    await page.getByRole("button", { name: "Approve and save" }).click();
    await dialog.getByText("Saved for future chats in this workspace.").waitFor();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();
    await recall(page);
    console.log("Clean installer, model setup, onboarding, workspace creation, teacher mode, and fresh-thread recall passed.");
    await close(application);
    application = null;

    application = await electron.launch({ executablePath, env: { ...env, OWNBRAIN_MODEL_ORIGIN: "http://127.0.0.1:1" } });
    const restarted = await application.firstWindow();
    await restarted.waitForURL(/^http:\/\/127\.0\.0\.1:3001\//, { timeout: 90000 });
    await recall(restarted);
    await verifyDocument();
    console.log("Restart with cached models and unavailable download origin, persisted memory, local generation, embedding and cited retrieval passed.");
  } catch (error) {
    const page = application?.windows()?.[0];
    if (page) {
      console.error("App URL:", page.url());
      console.error((await page.locator("body").innerText().catch(() => "")).slice(-2500));
    }
    throw error;
  } finally {
    await close(application);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
