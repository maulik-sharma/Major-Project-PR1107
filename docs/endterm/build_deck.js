// ModelMesh end-term deck generator.
// Usage: node build_deck.js [out.pptx] [bench.json]
// Without bench.json every benchmark value is a visible [[BENCH: ...]] chip.
const fs = require("fs");
const pptxgen = require("pptxgenjs");

const OUT = process.argv[2] || "ModelMesh_EndTerm.pptx";
const BENCH = process.argv[3] && fs.existsSync(process.argv[3])
  ? JSON.parse(fs.readFileSync(process.argv[3], "utf-8")) : null;

const P = {
  forest: "33432F", sage: "8FA27E", sageL: "CBD5BD", cream: "F4EFE3",
  cream2: "EAE3D0", terra: "A4502D", text: "2A3326", chip: "FFE45C",
  muted: "5E6A58", darkMuted: "CBD5BD", forest2: "3E5039",
};
const HF = "Fraunces", BF = "DM Sans", MF = "Courier New";
const W = 13.333, H = 7.5, M = 0.6;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.title = "ModelMesh: End-term review";
pres.author = "Bobby Sharma, Maulik Sharma";
pres.theme = { headFontFace: HF, bodyFontFace: BF };

const report = [];      // per-slide word counts
const placeholders = []; // every [[...]] chip
let cur = null;
let slideNo = 0;

function countWords(t) {
  return t.replace(/\[\[[^\]]*\]\]/g, " ").split(/\s+/)
    .filter((w) => /[A-Za-z0-9$]/.test(w)).length;
}

function newSlide(kind, label) {
  const s = pres.addSlide();
  slideNo += 1;
  const bg = { dark: P.forest, cream: P.cream, sage: P.sageL }[kind];
  s.background = { color: bg };
  cur = { s, kind, label, body: 0, notes: 0, dark: kind === "dark" };
  report.push(cur);
  if (slideNo > 1) {
    s.addText(String(slideNo), {
      x: W - 1.0, y: H - 0.5, w: 0.5, h: 0.3, fontFace: BF, fontSize: 10,
      color: cur.dark ? P.darkMuted : P.muted, align: "right", margin: 0, isTextBox: true,
    });
  }
  return s;
}

// One large rounded blob, partly off the slide, in the given corner.
function blob(s, corner, d = 4.2) {
  const off = d * 0.42;
  const pos = {
    tr: [W - d + off, -off], br: [W - d + off, H - d + off],
    bl: [-off, H - d + off], tl: [-off, -off],
  }[corner];
  const color = cur.kind === "dark" ? P.forest2 : cur.kind === "sage" ? P.sage : P.sageL;
  s.addShape(pres.shapes.OVAL, {
    x: pos[0], y: pos[1], w: d, h: d, fill: { color },
    line: { color, width: 0 }, objectName: "blob",
  });
}

function eyebrow(s, text, y = 0.5) {
  s.addText(text, {
    x: M, y, w: 9.5, h: 0.35, fontFace: BF, fontSize: 13, italic: true,
    color: cur.dark ? P.sageL : P.terra, margin: 0, isTextBox: true,
  });
}

function title(s, text, o = {}) {
  s.addText(text, {
    x: M, y: 0.85, w: o.w || 10.4, h: o.h || 1.25, fontFace: HF, fontSize: o.size || 32,
    bold: true, color: cur.dark ? P.cream : P.text, valign: "top", margin: 0,
    fit: "none", isTextBox: true, ...o.extra,
  });
}

// Counted body text. `t` is a string or an array of runs.
function txt(s, t, o) {
  const str = Array.isArray(t) ? t.map((r) => r.text).join(" ") : t;
  cur.body += countWords(str);
  s.addText(t, {
    fontFace: BF, fontSize: 15, color: cur.dark ? P.cream : P.text, margin: 0,
    valign: "top", isTextBox: true, ...o,
  });
}

// Yellow placeholder chip. Not counted as body words.
function chip(s, label, x, y, w, h = 0.34, size = 10) {
  placeholders.push({ slide: slideNo, label });
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: 0.08, fill: { color: P.chip }, line: { color: "C9A800", width: 0.75 },
  });
  s.addText(label, {
    x, y, w, h, fontFace: MF, fontSize: size, color: P.text, align: "center",
    valign: "middle", margin: 2, isTextBox: true,
  });
}

function card(s, x, y, w, h, color, o = {}) {
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: o.r || 0.14, fill: { color },
    line: o.line ? { color: o.line, width: 1, dashType: o.dash || "solid" } : { color, width: 0 },
  });
}

function arrow(s, x1, y1, x2, y2, color = P.terra) {
  const o = {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
    line: { color, width: 1.75, endArrowType: "triangle" },
  };
  if (x2 < x1) o.flipH = true;
  if (y2 < y1) o.flipV = true;
  s.addShape(pres.shapes.LINE, o);
}

function line(s, x1, y1, x2, y2, color = P.terra) {
  s.addShape(pres.shapes.LINE, {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1),
    line: { color, width: 1.75 },
  });
}

function notes(s, t) {
  cur.notes = countWords(t);
  s.addNotes(t);
}

function source(s, t, y = H - 0.55) {
  s.addText(t, {
    x: M, y, w: 10.5, h: 0.3, fontFace: BF, fontSize: 10, italic: true,
    color: cur.dark ? P.darkMuted : P.muted, margin: 0, isTextBox: true,
  });
}

// Small status pill.
function pill(s, label, x, y, w, style) {
  const st = {
    done: { fill: P.forest, color: P.cream, line: P.forest },
    min: { fill: P.sage, color: P.text, line: P.sage },
    part: { fill: P.cream2, color: P.terra, line: P.terra },
    not: { fill: P.cream, color: P.terra, line: P.terra },
  }[style];
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h: 0.38, rectRadius: 0.19, fill: { color: st.fill }, line: { color: st.line, width: 1 },
  });
  txt(s, label, { x, y, w, h: 0.38, fontSize: 12, bold: true, color: st.color, align: "center", valign: "middle" });
}

// ---------------------------------------------------------------- 1 Title
{
  const s = newSlide("dark", "Title");
  blob(s, "tr", 7.2);
  eyebrow(s, "Major project · End-term review", 1.55);
  s.addText("ModelMesh: End-term review", {
    x: M, y: 2.0, w: 8.8, h: 1.9, fontFace: HF, fontSize: 46, bold: true,
    color: P.cream, margin: 0, valign: "top", isTextBox: true,
  });
  txt(s, "A router that picks the model, remembers the answer and speaks the OpenAI API.", {
    x: M, y: 4.05, w: 8.2, h: 1.0, fontFace: HF, fontSize: 22, italic: true, color: P.sageL,
  });
  txt(s, [
    { text: "Bobby Sharma (2023BTech023)  ·  Maulik Sharma (2023BTech047)", options: { breakLine: true } },
    { text: "Guide: Gaurav Raj  ·  IET, JK Lakshmipat University  ·  November 2026" },
  ], { x: M, y: 5.5, w: 9, h: 0.8, fontSize: 14, color: P.cream, paraSpaceAfter: 4 });
  notes(s, "Good morning. We are Bobby and Maulik, and this is the end-term review of ModelMesh, guided by Gaurav Raj. At mid-term we showed a router: a desktop app that picks a model for each prompt from several providers. Today's story has three parts. We made it cheaper to run with a response cache, we made it usable by any app through an OpenAI-compatible gateway with private keys, and we measured it honestly, including the places where it did not work.");
}

// ---------------------------------------------------------------- 2 Promises
{
  const s = newSlide("cream", "Promises");
  blob(s, "br", 3.2);
  eyebrow(s, "What we promised at mid-term");
  title(s, "Of five mid-term promises, two are done, one is partial and two are not");
  const rows = [
    ["MCP connectors and Router Lab", "Not done", "not"],
    ["Our own trained router", "Not done", "not"],
    ["Response caching", "Done", "done"],
    ["OpenAI-compatible gateway with private keys", "Done, minimal", "min"],
    ["Testing, evaluation and report", "Partial", "part"],
  ];
  rows.forEach((r, i) => {
    const y = 2.45 + i * 0.78;
    const done = r[2] === "done" || r[2] === "min";
    s.addShape(pres.shapes.OVAL, {
      x: M, y: y + 0.06, w: 0.32, h: 0.32,
      fill: { color: done ? P.forest : P.cream }, line: { color: done ? P.forest : P.terra, width: 1.5 },
    });
    if (done) s.addText("✓", { x: M, y: y + 0.06, w: 0.32, h: 0.32, fontSize: 13, color: P.cream, align: "center", valign: "middle", margin: 0, isTextBox: true });
    txt(s, r[0], { x: M + 0.55, y, w: 6.2, h: 0.45, fontSize: 17, valign: "middle" });
    pill(s, r[1], 7.55, y + 0.03, 1.75, r[2]);
  });
  txt(s, "Done for the cache and gateway; partial overall.", {
    x: 9.5, y: 2.45 + 4 * 0.78, w: 1.9, h: 0.5, fontSize: 11, italic: true, color: P.muted, valign: "middle",
  });
  notes(s, "At mid-term we promised five things, and we want to be direct about them. MCP connectors and the Router Lab screen were not built, and neither was a router we trained ourselves. Response caching is done. The OpenAI-compatible gateway with private keys is done, in a minimal form. Testing and evaluation are done for the cache and the gateway, but only partial for the project overall. We put the cache and the gateway first because they make the router we already had cheaper to run and usable from other apps.");
}

// ---------------------------------------------------------------- 3 Changes
{
  const s = newSlide("cream", "Since mid-term");
  blob(s, "tr", 3.8);
  eyebrow(s, "What changed since mid-term");
  title(s, "The routing core got sturdier while the cache and gateway were built");
  const colY = 2.35, colH = 4.35;
  card(s, M, colY, 6.35, colH, P.cream2);
  card(s, 7.25, colY, 5.0, colH, P.forest);
  txt(s, "Routing core hardening (Maulik)", { x: M + 0.35, y: colY + 0.3, w: 5.0, h: 0.4, fontFace: HF, fontSize: 18, bold: true });
  chip(s, "[[CONFIRM: Maulik]]", M + 4.0, colY + 0.85 + 7 * 0.39 + 0.15, 1.95, 0.32, 9);
  const items = [
    "Recoverable cooldowns", "Decision service fails open", "One metric per task",
    "LMArena scores", "Catalog sync, review screen", "Stop ends stalled streams",
    "Content escaped, keys scrubbed",
  ];
  txt(s, items.map((t, i) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: i < items.length - 1 } })),
    { x: M + 0.35, y: colY + 0.85, w: 5.6, h: 7 * 0.39, fontSize: 14, paraSpaceAfter: 5 });
  txt(s, [{ text: "124 → 226", options: { fontFace: HF, fontSize: 26, bold: true, color: P.terra } }, { text: "  tests", options: { fontSize: 13 } }],
    { x: M + 0.35, y: colY + colH - 0.75, w: 3.4, h: 0.55, valign: "bottom" });
  txt(s, "Cache and gateway (Bobby)", { x: 7.6, y: colY + 0.3, w: 4.4, h: 0.4, fontFace: HF, fontSize: 18, bold: true, color: P.cream });
  const b = ["Response cache", "Gateway, private keys", "Cache evaluation"];
  txt(s, b.map((t, i) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: i < b.length - 1 } })),
    { x: 7.6, y: colY + 0.85, w: 4.3, h: 1.4, fontSize: 14, color: P.cream, paraSpaceAfter: 5 });
  txt(s, [{ text: "226 → 368", options: { fontFace: HF, fontSize: 26, bold: true, color: P.sageL } }, { text: "  tests", options: { fontSize: 13, color: P.cream } }],
    { x: 7.6, y: colY + colH - 0.75, w: 3.4, h: 0.55, valign: "bottom" });
  notes(s, "Since mid-term the work split into two tracks. Maulik hardened the routing core: failing endpoints now cool down and recover, the decision service always fails open, each task is ranked on one benchmark metric with unscored models excluded, LMArena was added as a second score source, provider catalogs sync through a review screen, Stop now works on stalled streams, and chat content is escaped with keys scrubbed from errors. Tests went from 124 to 226. Bobby built the response cache, the gateway, private keys and the evaluation, taking tests to 368.");
}

// ---------------------------------------------------------------- 5 Two caches
{
  const s = newSlide("cream", "Two caches");
  blob(s, "tr", 4.0);
  eyebrow(s, "Part 1 · Never pay twice for the same answer");
  title(s, "Two caches do two different jobs");
  const y = 2.4, h = 2.75;
  card(s, 1.6, y, 5.0, h, P.cream2);
  card(s, 7.0, y, 5.0, h, P.forest);
  txt(s, "Mid-term", { x: 1.95, y: y + 0.3, w: 4, h: 0.3, fontSize: 12, italic: true, color: P.terra });
  txt(s, "Decision cache", { x: 1.95, y: y + 0.62, w: 4.3, h: 0.5, fontFace: HF, fontSize: 24, bold: true });
  txt(s, "Saves the router's classification call. The model is still called.", { x: 1.95, y: y + 1.35, w: 4.3, h: 1.0, fontSize: 16 });
  txt(s, "New", { x: 7.35, y: y + 0.3, w: 4, h: 0.3, fontSize: 12, italic: true, color: P.sageL });
  txt(s, "Response cache", { x: 7.35, y: y + 0.62, w: 4.3, h: 0.5, fontFace: HF, fontSize: 24, bold: true, color: P.cream });
  txt(s, "Saves the whole model call. The stored answer is replayed.", { x: 7.35, y: y + 1.35, w: 4.3, h: 1.0, fontSize: 16, color: P.cream });
  card(s, 1.6, 5.55, 10.4, 0.85, P.cream, { line: P.terra, dash: "dash" });
  txt(s, [
    { text: "Not provider prompt caching. ", options: { bold: true, color: P.terra } },
    { text: "That only discounts tokens on a call you still make. We skip the call." },
  ], { x: 1.9, y: 5.55, w: 9.9, h: 0.85, fontSize: 15, valign: "middle" });
  notes(s, "Part one is about never paying twice for the same answer. We already had one cache at mid-term, the decision cache. It remembers how the router classified a prompt, so the classification call is saved, but the model is still called. The new response cache stores the final answer itself, so a repeat skips the model call entirely. This is not the prompt caching that providers sell. That only discounts input tokens on a call you still make and still pay for. We skip the call.");
}

// ---------------------------------------------------------------- 6 Life of a request
{
  const s = newSlide("cream", "Request flow");
  blob(s, "bl", 3.6);
  eyebrow(s, "The life of a request");
  title(s, "A cache hit skips the router as well as the model");
  const bw = 1.95, bh = 0.95, gap = 0.3, x0 = M;
  const cx = (i) => x0 + i * (bw + gap);
  const r1 = 2.35, r2 = 3.95, r3 = 5.45;
  const steps = ["Prompt", "Normalise", "Build key", "Exact lookup", "Semantic lookup (optional)"];
  steps.forEach((t, i) => {
    const opt = i === 4;
    card(s, cx(i), r1, bw, bh, opt ? P.cream : P.cream2, opt ? { line: P.sage, dash: "dash" } : {});
    txt(s, t, { x: cx(i), y: r1, w: bw, h: bh, fontSize: 15, bold: true, align: "center", valign: "middle" });
    if (i < 4) arrow(s, cx(i) + bw + 0.03, r1 + bh / 2, cx(i + 1) - 0.03, r1 + bh / 2);
  });
  // hit lane
  card(s, cx(2), r2, cx(4) + bw - cx(2), bh, P.forest);
  txt(s, [
    { text: "HIT  ", options: { bold: true, color: P.sageL } },
    { text: "Replay stored text  ·  cost $0  ·  routing skipped", options: { color: P.cream } },
  ], { x: cx(2) + 0.3, y: r2, w: 6.0, h: bh, fontSize: 15, valign: "middle" });
  arrow(s, cx(4) + bw / 2, r1 + bh + 0.03, cx(4) + bw / 2, r2 - 0.03);
  // miss lane (right to left)
  const miss = ["Route", "Provider", "Store answer"];
  miss.forEach((t, i) => {
    const xi = cx(4 - i);
    card(s, xi, r3, bw, bh, P.cream2, { line: P.terra });
    txt(s, t, { x: xi, y: r3, w: bw, h: bh, fontSize: 15, bold: true, align: "center", valign: "middle" });
    if (i < 2) arrow(s, xi - 0.03, r3 + bh / 2, cx(3 - i) + bw + 0.03, r3 + bh / 2);
  });
  const ex = cx(4) + bw, vx = ex + 0.35;
  line(s, ex + 0.03, r1 + bh / 2, vx, r1 + bh / 2);
  line(s, vx, r1 + bh / 2, vx, r3 + bh / 2);
  arrow(s, vx, r3 + bh / 2, ex + 0.03, r3 + bh / 2);
  txt(s, "MISS", { x: vx - 0.75, y: (r2 + r3) / 2 + 0.38, w: 0.65, h: 0.3, fontSize: 11, bold: true, color: P.terra, align: "right" });
  txt(s, "Lookup runs before routing, so a hit also skips the router's decision call.", {
    x: M + 0.1, y: r2 + 0.05, w: 3.9, h: 1.4, fontFace: HF, fontSize: 17, italic: true, color: P.terra,
  });
  notes(s, "Here is one request. The prompt is normalised, then we build a key and look it up exactly. If semantic matching is turned on, there is a second, fuzzy lookup. On a hit we replay the stored text, the cost is zero and routing never runs. On a miss, the router picks a model, the provider answers, and we store that answer for next time. The important detail is the order: lookup comes before routing, so a hit also saves the router's own decision call.");
}

// ---------------------------------------------------------------- 7 Key
{
  const s = newSlide("cream", "Cache key");
  blob(s, "tr", 3.8);
  eyebrow(s, "What goes into the key, and why");
  title(s, "The key holds everything that can change the answer");
  card(s, M, 2.35, 5.2, 3.0, P.cream2);
  txt(s, "In the key", { x: M + 0.35, y: 2.6, w: 4, h: 0.4, fontFace: HF, fontSize: 19, bold: true });
  const k = ["Normalised last prompt", "Earlier conversation", "System prompt, date line removed", "Generation parameters", "Pinned model"];
  txt(s, k.map((t, i) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: i < k.length - 1 } })),
    { x: M + 0.35, y: 3.1, w: 4.6, h: 2.1, fontSize: 15, paraSpaceAfter: 5 });
  card(s, M, 5.6, 5.2, 0.95, P.cream, { line: P.terra, dash: "dash" });
  txt(s, [{ text: "Not in the key:  ", options: { bold: true, color: P.terra } }, { text: "routing strategy" }],
    { x: M + 0.35, y: 5.6, w: 4.6, h: 0.95, fontSize: 15, valign: "middle" });
  const calls = [
    ["Date removed", "otherwise every entry dies at midnight"],
    ["Conversation included", "a follow-up never gets another chat's answer"],
    ["Strategy excluded", "more hits"],
  ];
  calls.forEach((c, i) => {
    const y = 2.35 + i * 1.42;
    card(s, 6.3, y, 5.95, 1.2, i === 0 ? P.forest : P.cream2);
    const dark = i === 0;
    txt(s, c[0], { x: 6.6, y: y + 0.18, w: 5.4, h: 0.4, fontFace: HF, fontSize: 18, bold: true, color: dark ? P.cream : P.text });
    txt(s, c[1], { x: 6.6, y: y + 0.62, w: 5.4, h: 0.45, fontSize: 14, italic: true, color: dark ? P.sageL : P.terra });
  });
  notes(s, "The key decides what counts as the same question. It holds the normalised last prompt, the earlier conversation, the system prompt, the generation parameters and any pinned model. Three choices matter. Our system prompt carries today's date, so we remove that line, or every entry would expire at midnight. We include the conversation, because a follow-up like \"what about the second one?\" must never receive another chat's answer. And we leave the routing strategy out, so the same question asked under a different strategy still hits.");
}

// ---------------------------------------------------------------- 8 Never cache / safety
{
  const s = newSlide("cream", "Safety");
  blob(s, "bl", 3.4);
  eyebrow(s, "What we never cache, and how it stays safe");
  title(s, "Some turns are never cached, and a cache fault never breaks a chat");
  txt(s, "Never cached", { x: M, y: 2.35, w: 5, h: 0.4, fontFace: HF, fontSize: 19, bold: true });
  const nc = ["Tools enabled", "Attachments", "Tool history", "Errors", "Cancelled turns", "Retry reads"];
  nc.forEach((t, i) => {
    const x = M + (i % 2) * 2.75, y = 2.95 + Math.floor(i / 2) * 0.78;
    card(s, x, y, 2.5, 0.58, P.cream, { line: P.terra, r: 0.29 });
    txt(s, t, { x, y, w: 2.5, h: 0.58, fontSize: 14, align: "center", valign: "middle", color: P.terra });
  });
  // stat tiles
  card(s, 6.75, 2.35, 2.6, 1.6, P.forest);
  txt(s, "24 h", { x: 6.95, y: 2.5, w: 2.2, h: 0.75, fontFace: HF, fontSize: 36, bold: true, color: P.cream });
  txt(s, "TTL, checked on read", { x: 6.95, y: 3.3, w: 2.3, h: 0.4, fontSize: 12, color: P.sageL });
  card(s, 9.6, 2.35, 2.65, 1.6, P.forest);
  txt(s, "2,000", { x: 9.8, y: 2.5, w: 2.3, h: 0.75, fontFace: HF, fontSize: 36, bold: true, color: P.cream });
  txt(s, "entries, then LRU eviction", { x: 9.8, y: 3.3, w: 2.4, h: 0.4, fontSize: 12, color: P.sageL });
  const sf = [
    ["Fails open: ", "a cache error never breaks a chat"],
    ["Startup purge: ", "expired rows removed"],
    ["store_answers: ", "privacy switch"],
  ];
  txt(s, sf.map((r, i) => [
    { text: r[0], options: { bold: true, fontFace: i === 2 ? MF : BF } },
    { text: r[1], options: { breakLine: i < sf.length - 1 } },
  ]).flat(), { x: 6.75, y: 4.3, w: 5.5, h: 1.6, fontSize: 15, paraSpaceAfter: 8 });
  notes(s, "Some turns are never cached: anything with tools enabled, attachments or tool history, because the answer depends on the outside world or on files; errors and cancelled turns, because they are not real answers; and Retry, because the user explicitly wants a fresh one. For safety, the cache fails open, so a cache error never breaks a chat. Entries live for 24 hours, checked when read, and expired rows are purged at startup. The table is capped at 2,000 entries with least-recently-used eviction, and store_answers switches it off.");
}

// ---------------------------------------------------------------- 9 Semantic
{
  const s = newSlide("cream", "Semantic");
  blob(s, "tr", 3.8);
  eyebrow(s, "Semantic matching");
  title(s, "Semantic matching was built, measured and switched off");
  const g = [
    ["Embedder", "hashing, no dependencies"],
    ["Scope", "same context and system prompt only"],
    ["Gate", "numbers and negations must be identical"],
    ["Length", "ratio 0.5 to 2"],
    ["Audit", "near misses are logged"],
  ];
  g.forEach((r, i) => {
    const y = 2.4 + i * 0.78;
    card(s, M, y, 7.0, 0.62, i % 2 ? P.cream : P.cream2);
    txt(s, r[0], { x: M + 0.3, y, w: 1.6, h: 0.62, fontSize: 13, italic: true, color: P.terra, valign: "middle" });
    txt(s, r[1], { x: M + 2.0, y, w: 4.9, h: 0.62, fontSize: 15, valign: "middle" });
  });
  card(s, 8.15, 2.4, 4.1, 2.6, P.forest);
  txt(s, "Off by default", { x: 8.5, y: 2.75, w: 3.5, h: 0.6, fontFace: HF, fontSize: 26, bold: true, color: P.cream });
  txt(s, "Opt-in only, because of the threshold sweep shown later.", { x: 8.5, y: 3.55, w: 3.45, h: 1.3, fontSize: 15, color: P.sageL });
  notes(s, "We also built semantic matching, so a reworded question could reuse an answer. It uses a hashing embedder with no extra dependencies. It only compares entries with the same conversation context and system prompt, it requires numbers and negations to be identical, it requires the prompt lengths to be within a ratio of 0.5 to 2, and it logs near misses so we can study them. We measured it, and the results, which we show in a few minutes, were not good enough. So it ships switched off, as an opt-in.");
}

// ---------------------------------------------------------------- 10 Demo cache
function demoSlide(label, eb, ttl, steps, notesText, extra) {
  const s = newSlide("dark", label);
  blob(s, "br", 3.8);
  eyebrow(s, eb);
  title(s, ttl);
  const n = steps.length, gap = 0.3;
  const w = (W - 2 * M - gap * (n - 1)) / n;
  steps.forEach((st, i) => {
    const x = M + i * (w + gap), y = 2.45;
    card(s, x, y, w, 2.5, P.forest2);
    txt(s, String(i + 1), { x: x + 0.3, y: y + 0.25, w: 0.8, h: 0.7, fontFace: HF, fontSize: 34, bold: true, color: P.sage });
    txt(s, st, { x: x + 0.3, y: y + 1.05, w: w - 0.5, h: 1.3, fontSize: 15, color: P.cream });
  });
  if (extra) extra(s);
  notes(s, notesText);
  return s;
}
demoSlide("Demo cache", "Demo 1", "Live demo: the cache", [
  "New chat, Tools off, ask once: real model, cost and latency in the footer",
  "New chat, ask again: \"cached\" badge, $0",
  "Retry: a fresh call, no badge",
  [{ text: "modelmesh-cli cache stats", options: { fontFace: MF, fontSize: 14 } }],
], "Now a live demo. First, a new chat with Tools off, and we ask a question once. The footer shows the real model, the cost and the latency. Second, a new chat with exactly the same question: the answer arrives at once with a cached badge and a cost of zero. Third, we press Retry, which always makes a fresh call, so there is no badge. Finally, modelmesh-cli cache stats shows the stored entries and hits from the command line. Please watch the footer at each step.");

// ---------------------------------------------------------------- 12 Gateway
{
  const s = newSlide("cream", "Gateway");
  blob(s, "tr", 3.6);
  eyebrow(s, "Part 2 · Any app can use it");
  title(s, "Any OpenAI client can talk to ModelMesh unchanged");
  const boxes = [
    ["Client", "any OpenAI SDK", P.cream2, P.text],
    ["Gateway", "auth, validation", P.forest, P.cream],
    ["ModelMesh engine", "cache, router, failover", P.forest, P.cream],
    ["Providers", "", P.cream2, P.text],
  ];
  const bw = 2.75, gap = 0.33, y = 2.35, bh = 1.15;
  boxes.forEach((b, i) => {
    const x = M + i * (bw + gap);
    card(s, x, y, bw, bh, b[2]);
    txt(s, b[0], { x: x + 0.2, y: y + 0.18, w: bw - 0.4, h: 0.4, fontFace: HF, fontSize: 16, bold: true, color: b[3], align: "center" });
    if (b[1]) txt(s, b[1], { x: x + 0.2, y: y + 0.62, w: bw - 0.4, h: 0.35, fontSize: 13, color: b[3] === P.cream ? P.sageL : P.muted, align: "center" });
    if (i < 3) arrow(s, x + bw + 0.04, y + bh / 2, x + bw + gap - 0.04, y + bh / 2);
  });
  // endpoints code card
  card(s, M, 3.9, 5.3, 2.05, P.forest);
  txt(s, "Endpoints", { x: M + 0.3, y: 4.05, w: 3, h: 0.3, fontSize: 12, italic: true, color: P.sageL });
  const ep = ["GET  /health", "GET  /v1/models", "POST /v1/chat/completions"];
  txt(s, ep.map((t, i) => ({ text: t, options: { breakLine: i < ep.length - 1 } })),
    { x: M + 0.3, y: 4.45, w: 4.8, h: 1.3, fontFace: MF, fontSize: 14, color: P.cream, paraSpaceAfter: 6 });
  card(s, 6.3, 3.9, 5.95, 2.05, P.forest);
  txt(s, "Every response adds", { x: 6.6, y: 4.05, w: 4, h: 0.3, fontSize: 12, italic: true, color: P.sageL });
  txt(s, "\"modelmesh\": { strategy, endpoint,\n  cost, latency, cache }", { x: 6.6, y: 4.45, w: 5.5, h: 1.1, fontFace: MF, fontSize: 14, color: P.cream });
  txt(s, [
    { text: "model", options: { fontFace: MF, bold: true, color: P.terra } },
    { text: " field:  " },
    { text: "\"auto\"", options: { fontFace: MF } },
    { text: ", a strategy name, or a model id" },
  ], { x: M, y: 6.25, w: 11, h: 0.4, fontSize: 15 });
  notes(s, "Part two: any app can use ModelMesh. The gateway speaks the OpenAI API, so any OpenAI SDK works by changing the base URL and the key. Requests pass through authentication and validation, then into the same engine the desktop app uses, with the cache, the router and failover, and out to the providers. There are three endpoints: health, models and chat completions. The model field accepts auto, a strategy name or a model id. Each response carries an extra modelmesh block with the strategy, endpoint, cost, latency and cache status.");
}

// ---------------------------------------------------------------- 13 Keys
{
  const s = newSlide("cream", "Keys");
  blob(s, "bl", 3.4);
  eyebrow(s, "Private keys");
  title(s, "A private key is shown once and stored only as a hash");
  const st = [
    ["Create", "shown once"],
    ["Store", "only the SHA-256 hash"],
    ["Use", "Bearer header, requests counted"],
    ["Revoke", "401 afterwards"],
  ];
  const bw = 2.6, gap = 0.45, y = 2.4;
  st.forEach((r, i) => {
    const x = M + i * (bw + gap);
    card(s, x, y, bw, 1.55, i === 3 ? P.terra : P.forest);
    txt(s, r[0], { x: x + 0.25, y: y + 0.22, w: bw - 0.5, h: 0.45, fontFace: HF, fontSize: 20, bold: true, color: P.cream });
    txt(s, r[1], { x: x + 0.25, y: y + 0.75, w: bw - 0.5, h: 0.7, fontSize: 14, color: P.cream });
    if (i < 3) arrow(s, x + bw + 0.05, y + 0.78, x + bw + gap - 0.05, y + 0.78);
  });
  txt(s, "Errors use the OpenAI error shape, so client libraries handle them normally.", {
    x: M, y: 4.3, w: 5.6, h: 1.0, fontFace: HF, fontSize: 17, italic: true, color: P.terra,
  });
  card(s, 6.75, 4.3, 5.5, 1.95, P.cream2);
  txt(s, "Honest limits", { x: 7.05, y: 4.45, w: 4, h: 0.4, fontFace: HF, fontSize: 18, bold: true });
  const lim = ["No streaming", "No per-key quotas", "No rate limiting"];
  txt(s, lim.map((t, i) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: i < lim.length - 1 } })),
    { x: 7.05, y: 4.95, w: 5, h: 1.2, fontSize: 15, paraSpaceAfter: 4 });
  notes(s, "Keys are handled the way a real service would handle them. A new key is shown exactly once, at creation. We store only its SHA-256 hash, never the key itself. Clients send it as a Bearer header and we count requests per key. Revoking a key makes every later request return 401. Errors follow OpenAI's error shape, so client libraries handle them normally. We are also honest about the limits: there is no streaming yet, no per-key quota and no rate limiting. This is a minimal gateway, not a production one.");
}

// ---------------------------------------------------------------- 13b Demo gateway
demoSlide("Demo gateway", "Demo 2", "Live demo: the gateway", [
  "curl twice: miss, then hit at cost 0",
  "Wrong or revoked key: 401",
  "OpenAI Python SDK, unchanged",
  [{ text: "gateway_smoke.py", options: { fontFace: MF, fontSize: 14 } }, { text: ": 5 of 5 pass" }],
], "The second demo. We call the gateway with curl twice: the first call is a miss, the second a hit with cost zero in the modelmesh block. A wrong key gets 401, and so does a revoked key. Then the standard OpenAI Python SDK, pointed at our server, works unchanged. Finally gateway_smoke.py runs five checks and all five pass. One real measurement on Groq, at configured prices: a 574-token answer took 1.2 seconds and cost $0.000057, and repeating the request was served from the cache.",
(s) => {
  txt(s, "Groq, configured price: 574-token answer, 1.2 s, $0.000057; repeat served from the cache.", {
    x: M, y: 5.7, w: 10.3, h: 0.7, fontSize: 13, italic: true, color: P.sageL,
  });
});

// ---------------------------------------------------------------- 14 Normal vs ModelMesh (sage)
{
  const s = newSlide("sage", "Comparison");
  blob(s, "tr", 3.6);
  eyebrow(s, "Normal model vs ModelMesh");
  title(s, "Switching to ModelMesh changes the base URL, the key and the model name");
  card(s, M, 2.45, 7.55, 3.3, P.forest);
  const code = [
    [{ text: "direct", options: { color: P.sageL } }, { text: " = OpenAI(base_url=\"https://api.groq.com/openai/v1\", api_key=GROQ_KEY)" }],
    [{ text: "mesh", options: { color: P.sageL } }, { text: "   = OpenAI(base_url=\"http://127.0.0.1:8000/v1\",       api_key=MODELMESH_KEY)" }],
    [{ text: " " }],
    [{ text: "ask(direct, \"openai/gpt-oss-120b\")" }, { text: "   # always the strongest model", options: { color: P.sage, italic: true } }],
    [{ text: "ask(mesh,   \"auto\")" }, { text: "                  # router picks, cache answers repeats", options: { color: P.sage, italic: true } }],
  ];
  const runs = [];
  code.forEach((ln, i) => ln.forEach((r, j) => runs.push({ text: r.text, options: { ...(r.options || {}), breakLine: j === ln.length - 1 && i < code.length - 1 } })));
  txt(s, runs, { x: M + 0.25, y: 2.7, w: 7.1, h: 2.85, fontFace: MF, fontSize: 10.5, color: P.cream, paraSpaceAfter: 6, valign: "middle" });
  card(s, 8.45, 2.45, 3.8, 3.3, P.cream, { line: P.forest, dash: "dash" });
  chip(s, "[[SCREENSHOT: compare_demo]]", 8.65, 3.9, 3.4, 0.4, 10);
  txt(s, "compare_demo.py output", { x: 8.65, y: 4.45, w: 3.4, h: 0.35, fontSize: 12, italic: true, color: P.muted, align: "center" });
  txt(s, "Same client library, same call. Only three values change.", { x: M, y: 6.05, w: 10.5, h: 0.4, fontSize: 15 });
  notes(s, "This is the comparison a developer would see. The same OpenAI client is built twice: once pointed straight at Groq, once at ModelMesh. The direct client always asks the strongest model. The ModelMesh client says auto, so the router picks a model for each prompt and the cache answers repeats. Only the base URL, the key and the model name change. On the right is the output of our comparison script, which runs the same prompts through both clients side by side.");
}

// ---------------------------------------------------------------- 15 Benchmark table
{
  const s = newSlide("cream", "Benchmark");
  blob(s, "br", 3.0);
  eyebrow(s, "Benchmark");
  title(s, "Benchmark: what it cost and what it got right");
  const cols = ["Arm", "Setup", "Accuracy", "Mean latency", "p95 latency", "Tokens", "Cost / 100 req.", "Errors"];
  const keys = ["setup", "accuracy", "mean_latency", "p95", "tokens", "cost_per_100", "errors"];
  const hdr = cols.map((c) => ({ text: c, options: { bold: true, color: P.cream, fill: { color: P.forest }, fontSize: 12 } }));
  const rows = [hdr];
  ["A", "B", "C", "D", "E"].forEach((a, ri) => {
    const row = [{ text: a, options: { bold: true, fontFace: HF, fontSize: 14, fill: { color: ri % 2 ? P.cream : P.cream2 } } }];
    const data = BENCH && BENCH.arms && BENCH.arms.find((r) => r.arm === a);
    keys.forEach((k) => {
      if (data && data[k] !== undefined && data[k] !== null) {
        row.push({ text: String(data[k]), options: { fill: { color: ri % 2 ? P.cream : P.cream2 } } });
      } else {
        const label = `[[BENCH: arm ${a} ${k.replace(/_/g, " ")}]]`;
        placeholders.push({ slide: slideNo, label });
        row.push({ text: label, options: { fill: { color: P.chip }, fontFace: MF, fontSize: 8 } });
      }
    });
    rows.push(row);
  });
  s.addTable(rows, {
    x: M, y: 2.3, w: W - 2 * M, colW: [0.6, 2.13, 1.35, 1.35, 1.35, 1.35, 1.5, 1.5],
    fontFace: BF, fontSize: 12, color: P.text, valign: "middle", align: "center",
    border: { type: "solid", pt: 0.75, color: P.sageL }, rowH: [0.5, 0.62, 0.62, 0.62, 0.62, 0.62],
  });
  txt(s, [
    { text: "Assumptions: ", options: { bold: true } },
    { text: "models " },
    { text: BENCH && BENCH.models ? BENCH.models : "[[BENCH: models]]" },
    { text: "; temperature 0; 24 prompts; configured list prices, not billed; free tier." },
  ], { x: M, y: 6.05, w: 11.6, h: 0.4, fontSize: 13 });
  if (!(BENCH && BENCH.models)) placeholders.push({ slide: slideNo, label: "[[BENCH: models]]" });
  const src = BENCH && BENCH.source ? BENCH.source : "[[BENCH: benchmark file]]";
  if (!(BENCH && BENCH.source)) placeholders.push({ slide: slideNo, label: src });
  source(s, `Source: ${src}`, 6.55);
  notes(s, "Now the benchmark. Each row is one configuration, arm A to arm E. For each we report accuracy, mean and p95 latency, tokens, cost per hundred requests and errors. Please read the assumptions line with the table: temperature zero, 24 prompts, and the costs are the configured list prices, not amounts we were billed, on free-tier accounts. Once the numbers are in, the point to make is simple: name the cheapest arm that keeps accuracy, and compare its cost with the always-strongest arm.");
}

// ---------------------------------------------------------------- 16 Cache worth
{
  const s = newSlide("cream", "Cache worth");
  blob(s, "tr", 3.4);
  eyebrow(s, "What the cache is worth");
  title(s, "The cache is worth only as much as people repeat themselves");
  const e = BENCH && BENCH.armE;
  const labels = ["0%", "30%", "60%"];
  const axis = { catAxisLabelColor: P.muted, valAxisLabelColor: P.muted, catAxisLabelFontFace: BF, valAxisLabelFontFace: BF,
    catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, valGridLine: { color: P.sageL, size: 0.5 }, catGridLine: { style: "none" },
    showLegend: false, showValue: true, dataLabelPosition: "t", dataLabelFontFace: BF, dataLabelFontSize: 11, dataLabelColor: P.text,
    titleFontFace: BF, titleFontSize: 14, titleColor: P.text, showTitle: true, lineSize: 2.5, lineDataSymbolSize: 9,
    showCatAxisTitle: true, catAxisTitle: "Repeat rate (assumed)", catAxisTitleFontSize: 11, catAxisTitleColor: P.muted };
  if (e && e.hit_rate && e.cost_per_request) {
    s.addChart(pres.charts.LINE, [{ name: "Hit rate (%)", labels, values: e.hit_rate }],
      { x: M, y: 2.3, w: 5.8, h: 3.6, ...axis, title: "Hit rate (%)", chartColors: [P.forest], dataLabelFormatCode: "0.0" });
    s.addChart(pres.charts.LINE, [{ name: "Cost per request ($)", labels, values: e.cost_per_request }],
      { x: 6.85, y: 2.3, w: 5.8, h: 3.6, ...axis, title: "Cost per request ($)", chartColors: [P.terra], dataLabelFormatCode: "0.000000" });
  } else {
    [["Hit rate vs repeat rate", "hit rate"], ["Cost per request vs repeat rate", "cost per request"]].forEach((c, i) => {
      const x = M + i * 6.25;
      card(s, x, 2.3, 5.8, 3.6, P.cream, { line: P.sage, dash: "dash" });
      txt(s, c[0] + " (native line chart)", { x: x + 0.3, y: 2.5, w: 5.2, h: 0.4, fontSize: 14, bold: true });
      labels.forEach((l, j) => chip(s, `[[BENCH: arm E ${c[1]} at ${l} repeats]]`, x + 0.5, 3.2 + j * 0.62, 4.8, 0.4, 10));
    });
  }
  txt(s, "The repeat rate is an assumption, not a measurement of real usage.", { x: M, y: 6.1, w: 10.5, h: 0.4, fontSize: 15, italic: true, color: P.terra });
  const src = e && e.source ? e.source : "[[BENCH: arm E]]";
  if (!(e && e.source)) placeholders.push({ slide: slideNo, label: src });
  source(s, `Source: ${src}`, 6.6);
  notes(s, "This slide asks what the cache is worth. We ran the benchmark with 0, 30 and 60 percent of prompts repeated, and plotted the hit rate and the cost per request at each level. Please note the caption: the repeat rate is our assumption, not a measurement of how real users behave. So these charts show how savings depend on repetition, not what a real deployment would save. That would need real usage data, which we do not have.");
}

// ---------------------------------------------------------------- 17 Semantic result
{
  const s = newSlide("cream", "Semantic result");
  blob(s, "tr", 3.0);
  eyebrow(s, "The honest result: semantic matching");
  title(s, "Word-based matching cannot tell same words from same meaning");
  s.addChart(pres.charts.BAR, [
    { name: "Paraphrases served (should hit)", labels: ["0.80", "0.90", "0.92 (default)", "0.95"], values: [10.0, 0, 0, 0] },
    { name: "Near misses wrongly served (should not hit)", labels: ["0.80", "0.90", "0.92 (default)", "0.95"], values: [40.0, 33.3, 20.0, 6.7] },
  ], {
    x: M, y: 2.25, w: 7.6, h: 4.1, barDir: "col", barGrouping: "clustered", barGapWidthPct: 60,
    chartColors: [P.sage, P.terra], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.0\"%\"",
    dataLabelFontFace: BF, dataLabelFontSize: 11, dataLabelColor: P.text,
    catAxisLabelColor: P.muted, valAxisLabelColor: P.muted, catAxisLabelFontFace: BF, valAxisLabelFontFace: BF,
    catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, valAxisMaxVal: 50, valAxisLabelFormatCode: "0\"%\"",
    valGridLine: { color: P.sageL, size: 0.5 }, catGridLine: { style: "none" },
    showLegend: true, legendPos: "b", legendFontFace: BF, legendFontSize: 11, legendColor: P.text,
    showTitle: true, title: "Threshold sweep: hit rate by similarity threshold", titleFontFace: BF, titleFontSize: 14, titleColor: P.text,
    showCatAxisTitle: true, catAxisTitle: "Similarity threshold", catAxisTitleFontSize: 11, catAxisTitleColor: P.muted,
  });
  card(s, 8.55, 2.35, 3.7, 3.9, P.forest);
  txt(s, "At 0.92, no paraphrase hit and 3 of 15 near misses still got a wrong answer.", { x: 8.85, y: 2.6, w: 3.15, h: 1.5, fontFace: HF, fontSize: 17, color: P.cream });
  txt(s, "So it stays off. A neural embedder is next.", { x: 8.85, y: 4.4, w: 3.15, h: 1.2, fontSize: 15, color: P.sageL });
  source(s, "Source: results/cache_eval.md · mock provider · 30 paraphrases, 15 near misses", 6.55);
  notes(s, "This is the honest result. We swept the semantic threshold over 30 paraphrases, which should hit, and 15 near misses, which should not. At 0.80, only 3 of 30 paraphrases hit while 6 of 15 near misses were wrongly served. At the default 0.92, no paraphrase hit and 3 near misses still got a wrong answer. Even at 0.95 one near miss slipped through. A word-based embedder sees shared words, not shared meaning, so semantic matching stays off, and a neural embedder is next. All of this used a mock provider.");
}

// ---------------------------------------------------------------- 18 Lessons
{
  const s = newSlide("cream", "Lessons");
  blob(s, "tr", 3.4);
  eyebrow(s, "What went wrong and what we learned");
  title(s, "Four things went wrong, and each one now has a fix");
  const L = [
    ["Date in prompt", "Keys would die at midnight.", "Date line kept out of key."],
    ["Hit counter", "Hit updated the wrong entry.", "Updates the matched entry."],
    ["Dashboard", "Hits inflated token totals.", "Hits count as saved."],
    ["Retired model", "Groq run returned 404.", "Example uses a current model."],
  ];
  L.forEach((r, i) => {
    const x = M + (i % 2) * 6.1, y = 2.35 + Math.floor(i / 2) * 2.15;
    card(s, x, y, 5.85, 1.9, P.cream2);
    txt(s, r[0], { x: x + 0.3, y: y + 0.2, w: 5.2, h: 0.42, fontFace: HF, fontSize: 18, bold: true });
    txt(s, r[1], { x: x + 0.3, y: y + 0.72, w: 5.2, h: 0.4, fontSize: 14, color: P.muted });
    txt(s, [{ text: "→  ", options: { bold: true, color: P.terra } }, { text: r[2] }], { x: x + 0.3, y: y + 1.17, w: 5.2, h: 0.45, fontSize: 15 });
  });
  notes(s, "Four things went wrong, and each taught us something. Our system prompt contains the current date, which would have made every cache key expire at midnight; we now leave that line out of the key. A semantic hit was updating the counter of the wrong entry; it now updates the entry it actually matched. Cache hits were inflating the dashboard's token totals; hits now count as saved, not spent. And Groq retired the model in our example, so the first run returned 404; the example now uses a current model.");
}

// ---------------------------------------------------------------- 19 Summary
{
  const s = newSlide("dark", "Summary");
  blob(s, "br", 4.2);
  eyebrow(s, "Limits and what is next");
  title(s, "The router, cache and gateway work; a trained router is next");
  const cols = [
    ["Done", ["Routing core and baselines", "Smart routing", "Desktop app", "Response cache", "Gateway with private keys", "368 tests"], P.sageL],
    ["Not done", ["MCP connectors", "Router Lab UI", "Our own trained router", "Per-user quotas", "Adversarial testing"], P.sage],
    ["Next", ["Trained router on RouteLLM data", "Neural embedder", "Streaming in the gateway"], P.cream],
  ];
  cols.forEach((c, i) => {
    const x = M + i * 4.05, y = 2.4;
    card(s, x, y, 3.75, 4.1, P.forest2);
    txt(s, c[0], { x: x + 0.3, y: y + 0.25, w: 3.2, h: 0.45, fontFace: HF, fontSize: 21, bold: true, color: c[2] });
    txt(s, c[1].map((t, j) => ({ text: t, options: { bullet: { indent: 14 }, breakLine: j < c[1].length - 1 } })),
      { x: x + 0.3, y: y + 0.9, w: 3.25, h: 3.0, fontSize: 15, color: P.cream, paraSpaceAfter: 6 });
  });
  notes(s, "To close. Done: the routing core with its baselines, smart routing, the desktop app, the response cache and the gateway with private keys, with 368 tests passing. Not done: MCP connectors, the Router Lab screen, our own trained router, per-user quotas and adversarial testing. Next, we would train a router on the RouteLLM data, replace the hashing embedder with a neural one so semantic matching can earn its place, and add streaming to the gateway. Thank you.");
}

// ---------------------------------------------------------------- Q&A
{
  const s = newSlide("dark", "Q&A");
  blob(s, "tr", 6.4);
  eyebrow(s, "Questions", 2.4);
  s.addText("Thank you. We are happy to take questions", {
    x: M, y: 2.8, w: 8.5, h: 1.8, fontFace: HF, fontSize: 40, bold: true, color: P.cream, margin: 0, valign: "top", isTextBox: true,
  });
  txt(s, "Bobby Sharma  ·  Maulik Sharma  ·  Guide: Gaurav Raj", { x: M, y: 5.2, w: 8, h: 0.4, fontSize: 15, color: P.sageL });
  notes(s, "Thank you for listening. We are happy to take questions. We have three backup slides ready: how expiry and eviction work in SQLite, the semantic gate rules and the embedder choices, and how the test suite grew and how each cache step was verified. If a question touches on benchmark numbers, we will point back to the table and the assumptions under it rather than quote figures from memory.");
}

// ---------------------------------------------------------------- B1
{
  const s = newSlide("cream", "B1");
  blob(s, "br", 3.0);
  eyebrow(s, "Backup B1 · TTL and eviction in SQLite");
  title(s, "Expiry is checked on read and swept at startup");
  const t = [
    ["Lazy expiry", "every read checks age; expired means miss"],
    ["Startup purge", "expired rows removed in one sweep"],
    ["TTL from creation", "a popular answer still expires after 24 h"],
    ["LRU at 2,000", "oldest last hit is evicted first"],
  ];
  t.forEach((r, i) => {
    const x = M + i * 3.05, y = 2.5;
    card(s, x, y, 2.8, 2.6, i % 2 ? P.cream2 : P.forest);
    const dk = i % 2 === 0;
    txt(s, r[0], { x: x + 0.25, y: y + 0.3, w: 2.3, h: 0.9, fontFace: HF, fontSize: 19, bold: true, color: dk ? P.cream : P.text });
    txt(s, r[1], { x: x + 0.25, y: y + 1.3, w: 2.3, h: 1.1, fontSize: 14, color: dk ? P.sageL : P.text });
  });
  notes(s, "This backup covers expiry. Expiry is lazy: every read checks the entry's age, and an expired entry simply counts as a miss. At startup we purge expired rows in one sweep. The TTL counts from creation, not from the last hit, so even a popular answer goes stale after 24 hours and is fetched fresh. When the table passes 2,000 entries, the least recently used row, judged by its last hit time, is evicted first. All of this lives in the local SQLite database, which is never committed.");
}

// ---------------------------------------------------------------- B2
{
  const s = newSlide("cream", "B2");
  blob(s, "tr", 3.4);
  eyebrow(s, "Backup B2 · Semantic gate and embedders");
  title(s, "A stored answer is reused only when it passes every gate");
  const g = ["Same context, system prompt and parameters", "Identical numbers", "Same negations", "Length ratio 0.5 to 2", "Similarity above threshold"];
  g.forEach((t, i) => {
    const y = 2.35 + i * 0.75;
    s.addShape(pres.shapes.OVAL, { x: M, y: y + 0.08, w: 0.42, h: 0.42, fill: { color: P.forest }, line: { color: P.forest, width: 0 } });
    s.addText(String(i + 1), { x: M, y: y + 0.08, w: 0.42, h: 0.42, fontFace: HF, fontSize: 13, bold: true, color: P.cream, align: "center", valign: "middle", margin: 0, isTextBox: true });
    txt(s, t, { x: M + 0.65, y, w: 5.5, h: 0.58, fontSize: 15, valign: "middle" });
  });
  card(s, 7.1, 2.35, 5.15, 1.75, P.forest);
  txt(s, "Hashing (default)", { x: 7.4, y: 2.55, w: 4.6, h: 0.4, fontFace: HF, fontSize: 18, bold: true, color: P.cream });
  txt(s, "No dependencies, fast, but lexical.", { x: 7.4, y: 3.05, w: 4.6, h: 0.8, fontSize: 14, color: P.sageL });
  card(s, 7.1, 4.35, 5.15, 1.75, P.cream2);
  txt(s, "sentence-transformers (optional)", { x: 7.4, y: 4.55, w: 4.6, h: 0.4, fontFace: HF, fontSize: 18, bold: true });
  txt(s, "Neural, needs an extra install. Not yet evaluated.", { x: 7.4, y: 5.05, w: 4.6, h: 0.8, fontSize: 14 });
  notes(s, "This backup covers the semantic gate. A stored entry is only a candidate if its conversation context, system prompt and parameters match exactly. Then the two prompts must have identical numbers and the same negations, their lengths must be within a ratio of 0.5 to 2, and the similarity must clear the threshold. The default embedder is hashing: no dependencies and fast, but lexical. A sentence-transformers backend is supported as an option; it is the neural embedder the sweep suggests we need, but we have not evaluated it yet.");
}

// ---------------------------------------------------------------- B3
{
  const s = newSlide("cream", "B3");
  blob(s, "tr", 3.0);
  eyebrow(s, "Backup B3 · Test growth and verification");
  title(s, "Tests grew from 124 to 368, and each cache step was checked");
  s.addChart(pres.charts.BAR, [{ name: "Passing tests", labels: ["Mid-term", "Routing hardening", "End-term"], values: [124, 226, 368] }], {
    x: M, y: 2.25, w: 5.6, h: 4.0, barDir: "col", chartColors: [P.forest], barGapWidthPct: 70,
    showValue: true, dataLabelPosition: "outEnd", dataLabelFontFace: BF, dataLabelFontSize: 11, dataLabelColor: P.text,
    catAxisLabelColor: P.muted, valAxisLabelColor: P.muted, catAxisLabelFontFace: BF, valAxisLabelFontFace: BF,
    catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, valGridLine: { color: P.sageL, size: 0.5 }, catGridLine: { style: "none" },
    showLegend: false, showTitle: true, title: "Passing tests (pytest)", titleFontFace: BF, titleFontSize: 14, titleColor: P.text,
  });
  const st = ["Config and storage", "Key and eligibility helpers", "Engine wiring", "Desktop UI", "Invalidation and observability", "Semantic matching"];
  txt(s, "Cache built in small steps, each with its own tests", { x: 6.75, y: 2.35, w: 5.5, h: 0.7, fontFace: HF, fontSize: 17, bold: true });
  txt(s, st.map((t, i) => ({ text: `${i + 1}   ${t}`, options: { breakLine: i < st.length - 1 } })),
    { x: 6.75, y: 3.15, w: 5.5, h: 2.4, fontSize: 14, paraSpaceAfter: 3 });
  txt(s, [{ text: "Then end to end: ", options: { bold: true, color: P.terra } }, { text: "cache_eval.py", options: { fontFace: MF } }, { text: " (mock) and " }, { text: "gateway_smoke.py", options: { fontFace: MF } }],
    { x: 6.75, y: 5.65, w: 5.5, h: 0.6, fontSize: 13 });
  source(s, "Source: pytest runs at mid-term, after routing hardening, and at end-term", 6.55);
  notes(s, "This backup covers testing. The suite went from 124 passing tests at mid-term to 226 after the routing-core hardening and 368 at the end. The cache was built in small steps: config and storage, pure key and eligibility helpers, engine wiring, the desktop interface, invalidation and observability, and then semantic matching. Each step landed with its own tests before the next began. On top of that, cache_eval.py measures the cache end to end with a mock provider, and gateway_smoke.py checks the running gateway.");
}

pres.writeFile({ fileName: OUT }).then(() => {
  fs.writeFileSync(OUT.replace(/\.pptx$/, ".report.json"), JSON.stringify({
    slides: report.map((r, i) => ({ n: i + 1, label: r.label, body: r.body, notes: r.notes })),
    placeholders,
  }, null, 1));
  console.log("wrote", OUT);
});
