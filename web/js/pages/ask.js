"use strict";
const IDEAS = [
  "Should I wait for the VIX to drop before investing $50,000?",
  "What happened to people who bought SPY when fear was high?",
  "How bad could QQQ get in one year?",
  "What does your forecast say for 2031, and can I trust it?",
];
const NO_SERVER = "The AI needs the project's server. Run python web/server.py, then open http://localhost:8000/ask.html.";
let conversation = [];

function addMessage(kind, text) {
  const body = el("p", {}), message = el("div", { className: `message ${kind}` }, body);
  rich(body, text);
  $("messages").append(message);
  message.scrollIntoView({ block: "nearest" });
  return message;
}

/** Results as indented "name: value" lines, so a reader can check the answer against them. */
function readable(value, indent = "") {
  return Object.entries(value).map(([name, v]) => indent + name.replaceAll("_", " ") + ": "
    + (v && typeof v === "object" ? "\n" + readable(v, indent + "   ") : v)).join("\n");
}

function lookupDetails(lookups) {
  const names = [...new Set(lookups.map(l => l.label))].join(", ");
  return el("details", {}, el("summary", {}, `Numbers from: ${names}`), ...lookups.map(l => el("pre", {}, readable(l.result))));
}

async function request(question) {
  let response;
  try {
    response = await fetch("api/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history: conversation }) });
  } catch { throw new Error(NO_SERVER); }
  const data = await response.json().catch(() => ({ error: NO_SERVER }));
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function send(question) {
  $("question").value = "";
  $("send").disabled = true;
  $("ideas").hidden = true;
  addMessage("user", question);
  const waiting = addMessage("ai", "Looking up the results…");
  try {
    const data = await request(question);
    conversation = data.history;
    const message = addMessage("ai", data.answer);
    if (data.lookups.length) message.append(lookupDetails(data.lookups));
  } catch (problem) {
    addMessage("error", problem.message);
    $("question").value = question;
    $("ideas").hidden = conversation.length > 0;
  }
  waiting.remove();
  $("send").disabled = false;
  $("question").focus();
}

$("ideas").replaceChildren(...IDEAS.map(text => el("button", { type: "button", onclick: () => send(text) }, text)));
$("ask-form").addEventListener("submit", e => {
  e.preventDefault();
  const question = $("question").value.trim();
  if (question && !$("send").disabled) send(question);
});
