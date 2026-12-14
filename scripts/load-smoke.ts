import autocannon from "autocannon";

const baseUrl = process.env.LOAD_BASE_URL ?? "http://localhost:4000";
const email = process.env.LOAD_OWNER_EMAIL ?? "load@tutordesk.local";
const password = process.env.LOAD_OWNER_PASSWORD ?? "load-password-123";

const signIn = await fetch(`${baseUrl}/api/auth/sign-in/email`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    origin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  },
  body: JSON.stringify({ email, password }),
});

if (!signIn.ok) {
  throw new Error(`Sign-in failed: ${signIn.status}`);
}

const cookies = signIn.headers.getSetCookie?.() ?? [signIn.headers.get("set-cookie") ?? ""];
const cookie = cookies.map((value) => value.split(";")[0]).join("; ");

const from = encodeURIComponent(new Date(Date.UTC(2026, 0, 1)).toISOString());
const to = encodeURIComponent(new Date(Date.UTC(2026, 1, 1)).toISOString());

const scenarios = [
  { name: "lessons", url: `${baseUrl}/api/v1/lessons?from=${from}&to=${to}` },
  { name: "students", url: `${baseUrl}/api/v1/students?limit=50` },
  { name: "invoices", url: `${baseUrl}/api/v1/invoices` },
];

let failed = false;

for (const scenario of scenarios) {
  const result = await autocannon({
    url: scenario.url,
    connections: 10,
    duration: 10,
    headers: { cookie },
  });

  const p975 = result.latency.p97_5;
  console.log(
    `${scenario.name}: avg ${result.latency.average.toFixed(1)} ms, p97.5 ${p975.toFixed(1)} ms, ${result.requests.average.toFixed(0)} req/s, ${result.non2xx} non-2xx`,
  );

  if (p975 > 300 || result.non2xx > 0) failed = true;
}

if (failed) {
  console.error("Load smoke failed: p97.5 must stay under 300 ms with no non-2xx responses.");
  process.exit(1);
}
