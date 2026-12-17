// Autoriza a leitura do Google Ads e do GA4 e grava GOOGLE_REFRESH_TOKEN no .env.local.
// Uso: npm run google-token
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const ENV_FILE = new URL("../.env.local", import.meta.url);
const SCOPES = ["https://www.googleapis.com/auth/adwords", "https://www.googleapis.com/auth/analytics.readonly"];
const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = process.env;

if (!clientId || !clientSecret) {
  console.error("Preencha GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET no .env.local e rode de novo.");
  process.exit(1);
}

const state = randomBytes(16).toString("hex");
const verifier = randomBytes(48).toString("base64url");

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname !== "/" || url.searchParams.get("state") !== state) return void res.writeHead(404).end();
  let message;
  try {
    if (url.searchParams.get("error")) throw new Error(`O Google recusou: ${url.searchParams.get("error")}`);
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: url.searchParams.get("code") ?? "",
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirect,
        code_verifier: verifier,
      }),
    });
    const body = await response.json();
    if (!body.refresh_token) throw new Error(body.error_description ?? body.error ?? "O Google não devolveu o token.");
    const missing = SCOPES.filter((scope) => !body.scope?.split(" ").includes(scope));
    if (missing.length) throw new Error("Marque as duas permissões (Google Ads e Analytics) e tente de novo.");
    save(body.refresh_token);
    message = "Pronto. GOOGLE_REFRESH_TOKEN foi gravado no .env.local.";
  } catch (error) {
    message = error.message;
    process.exitCode = 1;
  }
  console.log(message);
  res.writeHead(200, { "content-type": "text/plain; charset=utf-8", connection: "close" });
  res.end(`${message}\nPode fechar esta aba.`);
  server.close();
});

function save(token) {
  const text = readFileSync(ENV_FILE, "utf8");
  const line = `GOOGLE_REFRESH_TOKEN=${token}`;
  writeFileSync(
    ENV_FILE,
    /^GOOGLE_REFRESH_TOKEN=.*$/m.test(text) ? text.replace(/^GOOGLE_REFRESH_TOKEN=.*$/m, () => line) : `${text.trimEnd()}\n${line}\n`,
  );
}

let redirect;
server.listen(0, "127.0.0.1", () => {
  redirect = `http://127.0.0.1:${server.address().port}`;
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: "code",
    scope: SCOPES.join(" "),
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
  })}`;
  console.log(`Entre com a conta que acessa a Pittol. Se o navegador não abrir, use este endereço:\n\n${url}\n`);
  const [command, ...args] =
    process.platform === "win32" ? ["rundll32", "url.dll,FileProtocolHandler", url] : [process.platform === "darwin" ? "open" : "xdg-open", url];
  spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
});
