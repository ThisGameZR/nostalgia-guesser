// Stand-in for the Go API + Supabase storage, used only to take README screenshots.
// Serves synthetic data and hand-drawn SVG item art (no real photographs, no real users).
//
//   node docs/screenshots/demo-api.mjs            # listens on :8080
//   NEXT_PUBLIC_API_URL=http://localhost:8080 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:8080 npm run dev
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");

const ITEMS = [
  {
    id: "i1",
    name: "Pocket cassette recorder",
    blurb: "Every school project had one",
    year: 1984,
    art: `<rect x="250" y="150" width="300" height="300" rx="18" fill="#3a3733"/><rect x="280" y="180" width="240" height="120" rx="8" fill="#cfc6b0"/><circle cx="345" cy="240" r="38" fill="#2b2824"/><circle cx="455" cy="240" r="38" fill="#2b2824"/><circle cx="345" cy="240" r="16" fill="#cfc6b0"/><circle cx="455" cy="240" r="16" fill="#cfc6b0"/><rect x="290" y="330" width="60" height="40" rx="4" fill="#b8402a"/><rect x="370" y="330" width="60" height="40" rx="4" fill="#6a665e"/><rect x="450" y="330" width="60" height="40" rx="4" fill="#6a665e"/>`,
  },
  {
    id: "i2",
    name: "Beige tower PC with CRT monitor",
    blurb: "Dial-up tone included",
    year: 1997,
    art: `<rect x="190" y="130" width="250" height="230" rx="16" fill="#cfc4a8"/><rect x="215" y="155" width="200" height="160" rx="10" fill="#1f3a34"/><rect x="225" y="165" width="180" height="140" rx="6" fill="#4f8f7e"/><rect x="250" y="360" width="130" height="26" fill="#bdb294"/><rect x="470" y="170" width="120" height="250" rx="8" fill="#d6ccb2"/><rect x="485" y="195" width="90" height="10" fill="#9e957c"/><rect x="485" y="225" width="90" height="6" fill="#9e957c"/><circle cx="530" cy="380" r="9" fill="#5fa86a"/>`,
  },
  {
    id: "i3",
    name: "Three-and-a-half inch floppy disk",
    blurb: "1.44 MB of everything",
    year: 1991,
    art: `<g transform="rotate(-6 400 300)"><rect x="250" y="150" width="300" height="300" rx="10" fill="#2f4a8a"/><rect x="305" y="150" width="170" height="105" fill="#c9ccd1"/><rect x="420" y="165" width="35" height="75" fill="#2f4a8a"/><rect x="290" y="305" width="220" height="145" rx="4" fill="#ece4d0"/><rect x="305" y="335" width="190" height="5" fill="#b8402a"/><rect x="305" y="360" width="190" height="4" fill="#9a927f"/><rect x="305" y="382" width="140" height="4" fill="#9a927f"/></g>`,
  },
  {
    id: "i4",
    name: "Flip phone with antenna stub",
    blurb: "Texting on a number pad",
    year: 2003,
    art: `<g transform="rotate(8 400 300)"><rect x="330" y="100" width="140" height="150" rx="14" fill="#8a8f96"/><rect x="345" y="120" width="110" height="95" rx="6" fill="#9fb59a"/><rect x="330" y="262" width="140" height="190" rx="16" fill="#767b82"/><g fill="#d8d5cc"><rect x="350" y="300" width="28" height="22" rx="4"/><rect x="386" y="300" width="28" height="22" rx="4"/><rect x="422" y="300" width="28" height="22" rx="4"/><rect x="350" y="334" width="28" height="22" rx="4"/><rect x="386" y="334" width="28" height="22" rx="4"/><rect x="422" y="334" width="28" height="22" rx="4"/><rect x="350" y="368" width="28" height="22" rx="4"/><rect x="386" y="368" width="28" height="22" rx="4"/><rect x="422" y="368" width="28" height="22" rx="4"/></g></g>`,
  },
  {
    id: "i5",
    name: "Handheld console with cartridge",
    blurb: "Four AA batteries, one lit screen",
    year: 1995,
    art: `<rect x="280" y="110" width="240" height="380" rx="20" fill="#bdb8ab"/><rect x="305" y="140" width="190" height="150" rx="8" fill="#49524a"/><rect x="320" y="155" width="160" height="120" fill="#a3b389"/><rect x="330" y="320" width="64" height="20" rx="3" fill="#2c2b28"/><rect x="352" y="298" width="20" height="64" rx="3" fill="#2c2b28"/><circle cx="450" cy="345" r="20" fill="#9a2f4f"/><circle cx="415" cy="370" r="20" fill="#9a2f4f"/><rect x="340" y="420" width="50" height="10" rx="5" fill="#8f8a7d" transform="rotate(-20 365 425)"/><rect x="410" y="420" width="50" height="10" rx="5" fill="#8f8a7d" transform="rotate(-20 435 425)"/>`,
  },
];

const BOARD = [
  ["Ines Marlow", 23610, 1, 0],
  ["Tobias Vane", 21980, 2, 1],
  ["Priya Anand", 20240, 1, 0],
  ["Caleb Ortiz", 18755, 0, 1],
  ["June Hallett", 17320, 0, 0],
  ["Noor Haddad", 15890, 1, 2],
  ["Sven Aldous", 14200, 0, 1],
  ["Mika Tanner", 12475, 0, 1],
].map(([display_name, score, bullseyes, busts], i) => ({
  rank: i + 1,
  user_id: `u${i + 1}`,
  username: null,
  display_name,
  score,
  bullseyes,
  busts,
  is_pro: i === 1 || i === 4,
}));

function itemPng(item) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
    <defs><radialGradient id="g" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#e9dcc0"/><stop offset="1" stop-color="#b9a780"/></radialGradient></defs>
    <rect width="800" height="600" fill="url(#g)"/>
    <ellipse cx="400" cy="475" rx="230" ry="22" fill="#000" opacity="0.18"/>
    ${item.art}</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

const images = new Map();
for (const item of ITEMS) images.set(item.id, await itemPng(item));

const sessions = new Map();

function roundInfo(item, index) {
  return {
    round_index: index,
    item_id: item.id,
    name: item.name,
    blurb: item.blurb,
    image_path: `${item.id}.png`,
    category: "tech",
    attribution: "Illustration for the demo",
    source_url: null,
  };
}

function state(s) {
  return {
    session_id: s.id,
    mode: "daily",
    puzzle_date: "2026-03-14",
    puzzle_number: 72,
    era_filter: null,
    round_count: 5,
    current_round: s.current,
    total_score: s.results.reduce((a, r) => a + r.score, 0),
    max_width: null,
    busted: false,
    completed: s.current >= 5,
    rounds: ITEMS.map(roundInfo),
    results: s.results,
  };
}

function cors(req, res) {
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin ?? "http://localhost:3000");
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
}

async function body(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
}

const json = (res, data, status = 200) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(data));
};

http
  .createServer(async (req, res) => {
    cors(req, res);
    const url = new URL(req.url, "http://x");
    if (req.method === "OPTIONS") return res.writeHead(204).end();

    const img = url.pathname.match(/\/storage\/v1\/object\/public\/items\/(i\d)\.png$/);
    if (img) {
      res.writeHead(200, { "content-type": "image/png" });
      return res.end(images.get(img[1]));
    }

    if (url.pathname === "/me") {
      return json(res, {
        userId: "demo",
        isAnonymous: false,
        isPro: false,
        isAdmin: false,
        profile: { id: "demo", username: "mira", display_name: "Mira", role: "player", theme: "default" },
      });
    }
    if (url.pathname === "/streaks/me") return json(res, { current_streak: 12 });
    if (url.pathname === "/leaderboard") {
      return json(res, url.searchParams.get("user_id") ? null : BOARD);
    }

    if (url.pathname === "/sessions" && req.method === "POST") {
      const s = { id: `s${sessions.size + 1}`, current: 0, results: [] };
      sessions.set(s.id, s);
      return json(res, state(s));
    }

    const guess = url.pathname.match(/^\/sessions\/(.+)\/guesses$/);
    if (guess && req.method === "POST") {
      const s = sessions.get(guess[1]);
      const { round_index, start_year, end_year } = await body(req);
      const item = ITEMS[round_index];
      const width = end_year - start_year + 1;
      const bust = item.year < start_year || item.year > end_year;
      const score = bust ? 0 : Math.round(5000 * Math.exp(-(width - 1) / 11.5));
      const result = {
        round_index,
        item_id: item.id,
        name: item.name,
        image_path: `${item.id}.png`,
        attribution: "Illustration for the demo",
        source_url: null,
        start_year,
        end_year,
        target_year: item.year,
        score,
        bust,
        bullseye: !bust && width === 1,
      };
      s.results.push(result);
      s.current = round_index + 1;
      return json(res, {
        target_year: item.year,
        score,
        bust,
        bullseye: result.bullseye,
        item: { id: item.id, name: item.name, blurb: item.blurb, image_path: `${item.id}.png`, attribution: "Illustration for the demo", source_url: null },
        session: state(s),
      });
    }

    json(res, { error: "not found" }, 404);
  })
  .listen(8080, () => console.log("demo api on :8080"));
