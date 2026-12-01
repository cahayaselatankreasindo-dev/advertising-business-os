#!/usr/bin/env node
/**
 * One-time mobile helper for clasp OAuth in GitHub Codespaces.
 * OAuth URLs/callbacks stay in memory only and are never logged.
 * Keep forwarded port 4173 PRIVATE.
 */
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = 4173;
const TOKEN = randomBytes(24).toString("hex");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PROJECT_DIR = path.join(ROOT, "apps-script-lab");

const available = spawnSync("bash", ["-lc", "command -v script && command -v clasp"], { encoding: "utf8" });
if (available.status !== 0) {
  console.error("Required commands not found: util-linux script and Google clasp are required.");
  process.exit(1);
}

let authorizationUrl = null;
let expectedState = null;
let callbackAccepted = false;
let statusText = "Starting a fresh Clasp authorization session…";
let childExited = false;
let child = null;
let outputBuffer = "";

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname !== "/" + TOKEN &&
      url.pathname !== "/status/" + TOKEN &&
      url.pathname !== "/callback/" + TOKEN) {
    res.writeHead(404, { "Cache-Control": "no-store" });
    res.end("Not found");
    return;
  }

  if (req.method === "GET" && url.pathname === "/" + TOKEN) {
    const html = [
      "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">",
      "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"referrer\" content=\"no-referrer\">",
      "<title>CSK Clasp Mobile Login</title>",
      "<style>body{font:16px system-ui;background:#10151d;color:#f4f7fb;margin:0;padding:22px;line-height:1.5}main{max-width:620px;margin:auto}section{background:#1b2430;border:1px solid #394657;border-radius:14px;padding:18px;margin:16px 0}h1{font-size:22px}p{color:#c4cfdb}.btn{display:block;background:#238636;color:white;text-decoration:none;text-align:center;padding:14px;border-radius:10px;font-weight:700;margin:14px 0}input{box-sizing:border-box;width:100%;padding:14px;border-radius:9px;border:1px solid #64748b;background:#0b1118;color:white;font-size:14px}button{width:100%;padding:14px;border:0;border-radius:10px;background:#2563eb;color:white;font-weight:700;font-size:16px;margin-top:12px}button:disabled{opacity:.45}small{color:#aab7c7}.status{font-weight:700;color:#9fe2b0}</style></head>",
      "<body><main><h1>CSK · Google Clasp Login</h1>",
      "<section><p class=\"status\" id=\"status\">Preparing a fresh authorization link…</p>",
      "<a class=\"btn\" id=\"login\" href=\"#\" target=\"_blank\" rel=\"noopener\" hidden>Open Google authorization</a>",
      "<p id=\"instructions\" hidden>Sign in with the Google Owner account and approve access. Google will redirect to a localhost address. A localhost connection error is expected in this mobile flow.</p></section>",
      "<section><h2>Return the Google callback</h2>",
      "<p>After approval, copy the complete address from Safari's address bar. It starts with <b>http://localhost:8888/</b>. Return here, paste it below, and submit. The helper checks the state against this exact login attempt.</p>",
      "<input id=\"callback\" type=\"url\" autocomplete=\"off\" autocapitalize=\"off\" spellcheck=\"false\" placeholder=\"http://localhost:8888/?code=…&amp;state=…\">",
      "<button id=\"submit\" disabled>Validate and finish login</button>",
      "<p><small>Do not share or screenshot the callback URL. It contains a one-time authorization code.</small></p></section>",
      "<section><p id=\"result\">Waiting for Clasp to create the login link…</p></section></main>",
      "<script>const token=\"__TOKEN__\";const s=document.getElementById('status'),a=document.getElementById('login'),i=document.getElementById('instructions'),b=document.getElementById('submit'),r=document.getElementById('result');",
      "async function refresh(){try{const x=await fetch('/status/'+token,{cache:'no-store'});const d=await x.json();s.textContent=d.status;if(d.ready&&d.url){a.href=d.url;a.hidden=false;i.hidden=false;b.disabled=d.accepted||d.exited;}if(d.accepted)r.textContent='Callback state verified and sent to Clasp. Wait for terminal confirmation.';if(d.exited){r.textContent=d.status;b.disabled=true;}}catch(e){s.textContent='Connection to the private Codespaces helper was interrupted.';}}",
      "b.addEventListener('click',async()=>{b.disabled=true;r.textContent='Checking callback state…';try{const x=await fetch('/callback/'+token,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({callbackUrl:document.getElementById('callback').value.trim()})});const d=await x.json();r.textContent=d.message;if(!d.ok)b.disabled=false;}catch(e){r.textContent='Could not reach helper. Keep this Codespaces port private and try again.';b.disabled=false;}});refresh();setInterval(refresh,1500);",
      "</script></body></html>"
    ].join("\n").replace("__TOKEN__", JSON.stringify(TOKEN));
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    res.end(html);
    return;
  }

  if (req.method === "GET" && url.pathname === "/status/" + TOKEN) {
    sendJson(res, 200, {
      ready: Boolean(authorizationUrl),
      url: authorizationUrl,
      accepted: callbackAccepted,
      exited: childExited,
      status: statusText,
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/callback/" + TOKEN) {
    let body = "";
    req.on("data", chunk => {
      body += chunk.toString("utf8");
      if (body.length > 12000) req.destroy();
    });
    req.on("end", () => {
      try {
        if (!authorizationUrl || !expectedState || !child || childExited) {
          return sendJson(res, 409, { ok: false, message: "Clasp is not waiting for a callback. Start a fresh helper session." });
        }
        if (callbackAccepted) {
          return sendJson(res, 409, { ok: false, message: "This callback has already been submitted." });
        }
        const parsed = JSON.parse(body);
        const raw = String(parsed.callbackUrl || "").trim();
        if (!raw || /[\r\n]/.test(raw) || raw.length > 10000) {
          return sendJson(res, 400, { ok: false, message: "Paste the complete Safari callback address." });
        }
        const callback = new URL(raw);
        if (callback.protocol !== "http:" || callback.hostname !== "localhost" || callback.port !== "8888") {
          return sendJson(res, 400, { ok: false, message: "Use the final Safari address beginning http://localhost:8888/ . Do not paste the original Google login link." });
        }
        if (!callback.searchParams.get("code")) {
          return sendJson(res, 400, { ok: false, message: "No authorization code found. Complete Google approval first." });
        }
        if (callback.searchParams.get("state") !== expectedState) {
          return sendJson(res, 400, { ok: false, message: "State mismatch. This callback belongs to another login attempt. Do not submit it." });
        }
        callbackAccepted = true;
        statusText = "Callback state verified. Finishing Google login…";
        child.stdin.write(raw + "\n");
        return sendJson(res, 200, { ok: true, message: "Callback state verified and sent to Clasp. Wait for terminal confirmation." });
      } catch {
        return sendJson(res, 400, { ok: false, message: "Invalid callback address. Copy the complete Safari address bar URL and try again." });
      }
    });
    return;
  }

  res.writeHead(405, { "Cache-Control": "no-store" });
  res.end("Method not allowed");
});

server.on("error", error => {
  console.error("Helper server could not start: " + error.message);
  process.exit(1);
});

server.listen(PORT, "0.0.0.0", () => {
  const name = process.env.CODESPACE_NAME;
  const domain = process.env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || "app.github.dev";
  const pageUrl = name
    ? "https://" + name + "-" + PORT + "." + domain + "/" + TOKEN
    : "http://localhost:" + PORT + "/" + TOKEN;
  console.log("");
  console.log("CSK mobile Clasp helper is running.");
  console.log("Open this private Codespaces page: " + pageUrl);
  console.log("Keep port 4173 PRIVATE. The page contains a one-time OAuth link.");
  console.log("Starting a fresh Clasp login session…");

  child = spawn("script", ["-qefc", "clasp login --no-localhost", "/dev/null"], {
    cwd: PROJECT_DIR,
    stdio: ["pipe", "pipe", "pipe"],
    env: process.env,
  });

  const consume = chunk => {
    const text = chunk.toString("utf8").replace(/\u001b\[[0-9;]*m/g, "");
    outputBuffer += text;
    const match = outputBuffer.match(/https:\/\/accounts\.google\.com\/[^\s]+/);
    if (match && !authorizationUrl) {
      const candidate = match[0].replace(/[)\]}>,]+$/, "");
      try {
        const parsed = new URL(candidate);
        const state = parsed.searchParams.get("state");
        const redirect = parsed.searchParams.get("redirect_uri");
        if (parsed.hostname === "accounts.google.com" && state && redirect === "http://localhost:8888") {
          authorizationUrl = candidate;
          expectedState = state;
          statusText = "Fresh Google authorization link is ready. Tap the button on the helper page.";
          console.log("Google authorization link is ready on the private helper page.");
        }
      } catch {}
    }
    if (/You are logged in as|You are logged in/i.test(text)) {
      statusText = "Google login succeeded. Verify with clasp show-authorized-user.";
      console.log("Clasp reports that Google login succeeded.");
    }
    if (/Authorization rejected|Authorization failed|Missing authorization code/i.test(text)) {
      statusText = "Clasp rejected the callback. Do not reuse this callback.";
      console.log("Clasp rejected the authorization callback.");
    }
  };

  child.stdout.on("data", consume);
  child.stderr.on("data", consume);
  child.on("error", error => {
    childExited = true;
    statusText = "Could not start Clasp helper: " + error.message;
    console.error(statusText);
  });
  child.on("close", code => {
    childExited = true;
    if (code === 0) {
      statusText = "Clasp login process completed successfully.";
      console.log("Clasp login process completed successfully.");
    } else if (!callbackAccepted) {
      statusText = "Clasp login stopped before completion (exit " + code + "). Start a fresh helper session.";
      console.log(statusText);
    } else {
      statusText = "Clasp login did not complete (exit " + code + "). Do not reuse this callback.";
      console.log(statusText);
    }
    setTimeout(() => server.close(), 180000).unref();
  });
});

process.on("SIGINT", () => {
  if (child && !childExited) child.kill("SIGINT");
  server.close(() => process.exit(130));
});
