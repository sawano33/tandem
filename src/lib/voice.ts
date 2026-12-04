/**
 * Assistant vocal gratuit : tout est analysé sur le téléphone, sans IA payante.
 * On transforme une phrase dictée (« Carrefour 52 € hier, Emma a payé, et Netflix c'est passé »)
 * en brouillons d'opérations que l'utilisateur valide avant l'enregistrement.
 */
import type { Category, Member, Profile, RecurringExpense, ScheduledTransaction, Transaction, TxKind } from "./types";
import { occurrencesForMonth, type Occurrence } from "./finance";
import { monthStart, parseISODate, toISODate, today } from "./format";

export type Draft = {
  key: string;
  kind: TxKind;
  label: string;
  amount_cents: number | null;
  category_id: string | null;
  assigned_to: string | null;
  occurred_on: string;
  /** Si la phrase parle d'une charge fixe : on la coche payée au lieu de créer une dépense à part */
  charge?: Occurrence;
  source: string;
};

export const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, " ").replace(/\s+/g, " ").trim();

// Mots-clés → nom de catégorie (comparé sans accents aux catégories du foyer)
const KEYWORDS: [string, string[]][] = [
  ["courses", ["courses", "carrefour", "leclerc", "lidl", "auchan", "intermarche", "super u", "hyper u", "monoprix", "franprix", "aldi", "casino", "picard", "grand frais", "biocoop", "supermarche", "epicerie", "croquette", "croquettes", "litiere", "boucherie", "marche"]],
  ["restaurants", ["resto", "restaurant", "restau", "mcdo", "mc do", "mcdonald", "burger king", "bk", "kfc", "quick", "five guys", "pizza", "sushi", "kebab", "tacos", "cafe", "bar", "brasserie", "uber eats", "deliveroo", "boulangerie", "starbucks", "apero", "bouffe"]],
  ["transport", ["essence", "carburant", "plein", "gasoil", "diesel", "peage", "parking", "train", "sncf", "ouigo", "uber", "bolt", "bus", "tram", "tbm", "navigo", "avion", "air france", "garage", "pneu", "total", "station"]],
  ["sante", ["pharmacie", "medecin", "docteur", "dentiste", "kine", "ophtalmo", "hopital", "veto", "veterinaire", "mutuelle", "medicament", "doliprane"]],
  ["shopping", ["amazon", "zara", "h&m", "vetement", "vetements", "fnac", "decathlon", "action", "leboncoin", "vinted", "sephora", "ikea", "primark", "shein", "paypal", "chaussure", "chaussures", "cadeau"]],
  ["loisirs", ["cinema", "cine", "concert", "jeu", "jeux", "steam", "playstation", "ps5", "xbox", "nintendo", "sortie", "bowling", "musee", "livre", "skin", "skins"]],
  ["abonnements", ["abonnement", "netflix", "spotify", "deezer", "disney", "prime video", "canal", "box", "forfait", "telephone", "internet", "icloud", "youtube", "figma", "adobe", "claude", "chatgpt", "discord"]],
  ["logement", ["loyer", "electricite", "edf", "engie", "eau", "gaz", "assurance habitation", "meuble", "bricolage", "leroy merlin", "castorama"]],
  ["bebe", ["bebe", "couche", "couches", "lait bebe", "pediatre", "echographie", "poussette", "biberon"]],
  ["credits", ["credit", "pret", "echeance"]],
  ["impots", ["impot", "impots", "urssaf", "taxe", "amende"]],
  ["salaire", ["salaire", "paie", "paye"]],
  ["remboursement", ["rembourse", "remboursement", "rembourser", "m a rendu", "ma rendu"]],
];

const INCOME_HINTS = ["salaire", "paie", "rembourse", "remboursement", "recu", "j ai touche", "touche", "prime", "virement de", "m a rendu", "ma rendu", "vendu"];
const SAVING_HINTS = ["epargne", "mis de cote", "mettre de cote", "trade republic", "livret", "investi", "etf"];
const PAID_HINTS = ["passe", "passee", "preleve", "prelevee", "paye", "payee", "regle", "reglee", "debite", "debitee", "coche", "cocher"];
const STOP = new Set(["j", "ai", "a", "au", "aux", "le", "la", "les", "l", "de", "des", "du", "d", "un", "une", "en", "pour", "chez", "c", "est", "ce", "qui", "que", "et", "pay", "paye", "payee", "payé", "euro", "euros", "eur", "hier", "aujourd", "hui", "avant", "moi", "on", "nous", "pris", "fait", "depense", "depenses", "achete", "mis", "sur", "carte", "par", "avec", "ma", "mon", "mes", "ton", "ta", "son", "sa", "il", "elle", "y", "commun", "avec", "ensemble", "partage", "deux", "matin", "soir", "midi", "ce", "dernier", "pour", "fois"]);

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];

// Nombres en toutes lettres courants (la dictée écrit en général des chiffres, c'est un filet de sécurité)
const WORD_NUM: Record<string, number> = {
  un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14,
  quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100, mille: 1000,
};

function parseDate(t: string): string | null {
  const now = parseISODate(today());
  const shift = (n: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() - n);
    return toISODate(d);
  };
  if (/\bavant[ -]hier\b/.test(t)) return shift(2);
  if (/\bhier\b/.test(t)) return shift(1);
  if (/\baujourd ?hui\b|\bce (matin|midi|soir)\b|\btout a l heure\b/.test(t)) return today();
  const dm = t.match(/\ble (\d{1,2}|1er|premier)(?:\s+(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre))?\b/);
  if (dm) {
    const day = dm[1] === "1er" || dm[1] === "premier" ? 1 : Number(dm[1]);
    if (day >= 1 && day <= 31) {
      const month = dm[2] ? MONTHS.indexOf(dm[2]) : now.getMonth();
      let d = new Date(now.getFullYear(), month, day);
      if (d > now && !dm[2]) d = new Date(now.getFullYear(), now.getMonth() - 1, day);
      if (d > now) d = new Date(now.getFullYear() - 1, month, day);
      return toISODate(d);
    }
  }
  for (let i = 0; i < 7; i++) {
    if (new RegExp(`\\b${DAYS[i]}( dernier)?\\b`).test(t)) {
      let back = (now.getDay() - i + 7) % 7;
      if (back === 0) back = 7;
      return shift(back);
    }
  }
  return null;
}

/** Montant en centimes : « 52 € », « 52,30 », « 12 euros 50 », « cinquante euros ». */
function parseAmount(t: string): { cents: number; raw: string } | null {
  // Retire les dates « le 3 » pour ne pas les prendre pour un montant
  const s = t.replace(/\ble (\d{1,2}|1er)\b(\s+(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre))?/g, " ");
  const withUnit = s.match(/(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?|eur\b)(?:\s*(\d{1,2})\b)?/);
  const m = withUnit ?? s.match(/(\d+(?:[.,]\d{1,2})?)/);
  if (m) {
    let v = parseFloat(m[1].replace(",", "."));
    if (withUnit && m[2] && !m[1].match(/[.,]/)) v += Number(m[2]) / (m[2].length === 1 ? 10 : 100);
    if (v > 0) return { cents: Math.round(v * 100), raw: m[0] };
  }
  // Nombres en lettres suivis de « euros »
  const w = s.match(/((?:[a-z]+[ -])*[a-z]+)\s+euros?/);
  if (w) {
    let total = 0;
    let cur = 0;
    for (const word of w[1].split(/[ -]/)) {
      const n = WORD_NUM[word];
      if (n === undefined) {
        if (word === "et") continue;
        cur = 0;
        total = 0;
        continue;
      }
      if (n === 100 || n === 1000) cur = (cur || 1) * n;
      else cur += n;
      if (n === 1000) {
        total += cur;
        cur = 0;
      }
    }
    total += cur;
    if (total > 0) return { cents: total * 100, raw: w[0] };
  }
  return null;
}

function findPerson(t: string, members: (Member & { profile?: Profile })[], me: string | null): string | null | undefined {
  if (/\b(en )?commun\b|\ba deux\b|\bensemble\b|\bpartage\b/.test(t)) return null;
  for (const m of members) {
    const n = m.profile?.first_name ? norm(m.profile.first_name) : "";
    if (n && new RegExp(`\\b${n}\\b`).test(t)) return m.user_id;
  }
  if (/\b(moi|j ai|je|mon|ma)\b/.test(t)) return me;
  return undefined;
}

function findCategory(t: string, categories: Category[], history: Transaction[], kind: TxKind, names: Set<string>): { id: string | null; brand?: string } {
  const cats = categories.filter((c) => c.kind === kind && !c.archived);
  const byName = (name: string) => cats.find((c) => norm(c.name) === name || norm(c.name).startsWith(name));
  // 1. Le nom d'une catégorie est dit tel quel
  for (const c of cats) if (new RegExp(`\\b${norm(c.name)}\\b`).test(t)) return { id: c.id };
  // 2. Ce qu'on a déjà saisi : même mot dans un libellé passé → même catégorie
  const words = t.split(" ").filter((w) => w.length > 2 && !STOP.has(w) && !names.has(w) && !/^\d/.test(w));
  for (const tx of history) {
    if (tx.kind !== kind || !tx.category_id) continue;
    const l = norm(tx.label);
    const hit = words.find((w) => l.split(" ").includes(w));
    if (hit && cats.some((c) => c.id === tx.category_id)) return { id: tx.category_id, brand: tx.label };
  }
  // 3. Mots-clés connus
  for (const [name, keys] of KEYWORDS) {
    const k = keys.find((key) => new RegExp(`\\b${key}\\b`).test(t));
    if (k) {
      const c = byName(name);
      if (c) return { id: c.id, brand: k };
    }
  }
  return { id: null };
}

function makeLabel(t: string, brand: string | undefined, amountRaw: string | undefined, members: (Member & { profile?: Profile })[]): string {
  let s = t;
  if (amountRaw) s = s.replace(amountRaw, " ");
  for (const m of members) if (m.profile?.first_name) s = s.replace(new RegExp(`\\b${norm(m.profile.first_name)}\\b`, "g"), " ");
  s = s
    .replace(/\bavant[ -]hier\b|\bhier\b|\baujourd ?hui\b|\ble (\d{1,2}|1er)\b/g, " ")
    .replace(new RegExp(`\\b(${DAYS.join("|")}|${MONTHS.join("|")})\\b`, "g"), " ")
    .replace(/\d+([.,]\d+)?/g, " ");
  const words = s.split(" ").filter((w) => w && !STOP.has(w) && !PAID_HINTS.includes(w));
  // Libellé déjà connu (saisi avant) : on le reprend tel quel, avec ses accents
  if (brand && /[A-Z]/.test(brand)) return brand;
  const raw = (words.slice(0, 4).join(" ") || brand || "").trim();
  const label = raw || brand || "";
  return label.replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

/** Analyse une phrase entière (une ou plusieurs opérations). */
export function parseSpeech(
  text: string,
  ctx: {
    categories: Category[];
    transactions: Transaction[];
    recurring: RecurringExpense[];
    scheduled: ScheduledTransaction[];
    members: (Member & { profile?: Profile })[];
    me: string | null;
  },
): Draft[] {
  const full = norm(text);
  if (!full) return [];
  const globalDate = parseDate(full);
  const globalWho = findPerson(full, ctx.members, ctx.me);

  // Découpe en morceaux : « , » « ; » « . » « et » « puis » ; un morceau sans montant ni charge est rattaché au précédent
  // (une virgule entre deux chiffres est une décimale : « 35,50 »)
  const pieces = full.split(/\s*(?:(?<!\d)[,.]|[,.](?!\d)|;|\bpuis\b|\bensuite\b|\bet aussi\b|\bet\b)\s*/).filter(Boolean);
  const now = parseISODate(today());
  const occ = [
    ...occurrencesForMonth(ctx.recurring, ctx.scheduled, monthStart(now), "all"),
    ...occurrencesForMonth(ctx.recurring, ctx.scheduled, monthStart(new Date(now.getFullYear(), now.getMonth() - 1, 1)), "all"),
  ];
  // Les prénoms ne servent pas à reconnaître une charge (« Forfait Emma » ≠ « Emma a payé »)
  const names = new Set(ctx.members.map((m) => (m.profile?.first_name ? norm(m.profile.first_name) : "")).filter(Boolean));
  const GENERIC = new Set(["abonnement", "assurance", "assurances", "charge", "mensuel", "mensuelle"]);
  const chargeIn = (t: string) =>
    ctx.recurring
      .filter((r) => r.active)
      .map((r) => ({ r, n: norm(r.label).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim() }))
      .filter(({ n }) => n.length > 2 && (new RegExp(`\\b${n}\\b`).test(t) || n.split(" ").some((w) => w.length > 3 && !names.has(w) && !GENERIC.has(w) && new RegExp(`\\b${w}\\b`).test(t))))
      .sort((a, b) => b.n.length - a.n.length)[0]?.r;

  const segs: string[] = [];
  for (const p of pieces) {
    const hasAmount = !!parseAmount(p);
    const hasCharge = !!chargeIn(p) && PAID_HINTS.some((h) => new RegExp(`\\b${h}\\b`).test(p));
    if ((hasAmount || hasCharge) || segs.length === 0) segs.push(p);
    else segs[segs.length - 1] += " " + p;
  }

  const drafts: Draft[] = [];
  segs.forEach((seg, i) => {
    const amount = parseAmount(seg);
    const date = parseDate(seg) ?? globalDate ?? today();
    const whoHere = findPerson(seg, ctx.members, ctx.me);
    const r = chargeIn(seg);
    const saysPaid = PAID_HINTS.some((h) => new RegExp(`\\b${h}\\b`).test(seg));

    // Charge fixe citée (« Netflix c'est passé ») : on coche l'échéance du mois
    if (r && (saysPaid || !amount)) {
      const o = occ
        .filter((x) => x.recurring.id === r.id && x.status === "pending")
        .sort((a, b) => Math.abs(parseISODate(a.due_on).getTime() - now.getTime()) - Math.abs(parseISODate(b.due_on).getTime() - now.getTime()))[0];
      if (o) {
        drafts.push({
          key: `${i}-charge`, kind: "expense", label: r.label, amount_cents: amount?.cents ?? o.amount_cents,
          category_id: r.category_id, assigned_to: r.assigned_to, occurred_on: o.due_on, charge: o, source: seg,
        });
        return;
      }
    }
    if (!amount) return;

    const kind: TxKind = SAVING_HINTS.some((h) => seg.includes(h)) ? "saving" : INCOME_HINTS.some((h) => new RegExp(`\\b${h}\\b`).test(seg)) ? "income" : "expense";
    const cat = findCategory(seg, ctx.categories, ctx.transactions, kind, names);
    const who = whoHere !== undefined ? whoHere : globalWho !== undefined ? globalWho : ctx.me;
    const savingCat = ctx.categories.find((c) => c.kind === "saving")?.id ?? null;
    drafts.push({
      key: `${i}`, kind,
      label: makeLabel(seg, cat.brand, amount.raw, ctx.members) || (kind === "saving" ? "Épargne" : ctx.categories.find((c) => c.id === cat.id)?.name ?? "Dépense"),
      amount_cents: amount.cents,
      category_id: kind === "saving" ? savingCat : cat.id,
      assigned_to: who,
      occurred_on: date,
      source: seg,
    });
  });
  return drafts;
}
