// Autoriza a leitura do Google Ads e do GA4, testa as duas e grava tudo no .env.local.
// Uso: npm run google-token         (se já houver acesso no .env.local, só testa e copia)
//      npm run google-token -- --novo  (pede uma nova autorização)
//      npm run google-token -- <pasta com client_secret.json e developer_token.txt>
// Nenhuma chave é mostrada na tela: no fim, as linhas do EasyPanel vão para a área de transferência.
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { createCollectors, localDate } from "../server/pittol.mjs";

const ENV_FILE = new URL("../.env.local", import.meta.url);
const SCOPES = ["https://www.googleapis.com/auth/adwords", "https://www.googleapis.com/auth/analytics.readonly"];
const NAMES = [
  "PITTOL_GOOGLE_ADS_CUSTOMER_ID",
  "PITTOL_GA4_PROPERTY_ID",
  "GOOGLE_ADS_DEVELOPER_TOKEN",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REFRESH_TOKEN",
];

const env = Object.fromEntries(NAMES.map((name) => [name, process.env[name]?.trim() ?? ""]));
if (process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID) env.GOOGLE_ADS_LOGIN_CUSTOMER_ID = process.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID;

const renew = process.argv.includes("--novo");
const folder = process.argv.slice(2).find((arg) => !arg.startsWith("--"));
if (folder) {
  const { installed } = JSON.parse(readFileSync(join(folder, "client_secret.json"), "utf8"));
  if (!installed) throw new Error("O cliente OAuth precisa ser do tipo App para computador.");
  env.GOOGLE_CLIENT_ID = installed.client_id;
  env.GOOGLE_CLIENT_SECRET = installed.client_secret;
  env.GOOGLE_ADS_DEVELOPER_TOKEN = readFileSync(join(folder, "developer_token.txt"), "utf8").trim();
}

const missing = NAMES.filter((name) => name !== "GOOGLE_REFRESH_TOKEN" && !env[name]);
if (missing.length) {
  console.error(`Preencha no .env.local e rode de novo: ${missing.join(", ")}.`);
  process.exit(1);
}

const state = randomBytes(16).toString("hex");
const verifier = randomBytes(48).toString("base64url");
let redirect;

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname !== "/" || url.searchParams.get("state") !== state) return void res.writeHead(404).end();
  let message = "Autorizado. Volte ao terminal para ver o resultado.";
  try {
    env.GOOGLE_REFRESH_TOKEN = await exchange(url.searchParams);
  } catch (error) {
    message = error.message;
    process.exitCode = 1;
  }
  res.writeHead(200, { "content-type": "text/plain; charset=utf-8", connection: "close" });
  res.end(`${message}\nPode fechar esta aba.`);
  server.close();
  if (process.exitCode) console.error(message);
  else await finish();
});

async function exchange(params) {
  if (params.get("error")) throw new Error(`O Google recusou: ${params.get("error")}`);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: params.get("code") ?? "",
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirect,
      code_verifier: verifier,
    }),
  });
  const body = await response.json();
  if (!body.refresh_token) throw new Error(body.error_description ?? body.error ?? "O Google não devolveu o token.");
  if (!SCOPES.every((scope) => body.scope?.split(" ").includes(scope))) {
    throw new Error("Marque as duas permissões (Google Ads e Analytics) e tente de novo.");
  }
  return body.refresh_token;
}

async function finish() {
  save();
  console.log("\nAcesso gravado no .env.local. Testando com os dados de ontem:");
  const yesterday = localDate(Date.now() - 86_400_000);
  const collectors = createCollectors(env);
  const brl = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const tests = [
    ["Google Ads", "google", (rows) => `${rows.length} campanhas, ${brl(rows.reduce((t, r) => t + r.cost, 0))} investidos`],
    ["Analytics", "ga4", (rows) => `${rows.reduce((t, r) => t + r.sessions, 0).toLocaleString("pt-BR")} sessões`],
  ];
  for (const [name, source, describe] of tests) {
    try {
      console.log(`  ${name}: OK, ${describe(await collectors[source](yesterday, yesterday))}`);
    } catch (error) {
      console.error(`  ${name}: FALHOU. ${error.message}`);
      process.exitCode = 1;
    }
  }
  if (process.exitCode) return;
  const lines = Object.entries(env).map(([name, value]) => `${name}=${value}`).join("\n");
  const copied = process.platform === "win32" && spawnSync("clip", { input: lines }).status === 0;
  console.log(
    copied
      ? "\nAs linhas para o EasyPanel estão na área de transferência. Cole em Environment, sem apagar as que já estão lá."
      : "\nCopie do .env.local para o EasyPanel as linhas que começam com GOOGLE_, PITTOL_GOOGLE_ e PITTOL_GA4_.",
  );
}

function save() {
  let text = readFileSync(ENV_FILE, "utf8");
  for (const [name, value] of Object.entries(env)) {
    const line = new RegExp(`^${name}=.*$`, "m");
    text = line.test(text) ? text.replace(line, () => `${name}=${value}`) : `${text.trimEnd()}\n${name}=${value}\n`;
  }
  writeFileSync(ENV_FILE, text);
}

if (env.GOOGLE_REFRESH_TOKEN && !folder && !renew) await finish();
else server.listen(0, "127.0.0.1", () => {
  redirect = `http://127.0.0.1:${server.address().port}`;
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirect,
    response_type: "code",
    scope: SCOPES.join(" "),
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
  })}`;
  console.log(`Entre com a conta Google que acessa o Ads e o Analytics. Se o navegador não abrir, use este endereço:\n\n${url}`);
  const [command, ...args] =
    process.platform === "win32" ? ["rundll32", "url.dll,FileProtocolHandler", url] : [process.platform === "darwin" ? "open" : "xdg-open", url];
  spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
});
