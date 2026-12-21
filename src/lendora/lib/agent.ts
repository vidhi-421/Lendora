import {regionalPrompt,regionalResult} from './regional.ts'
// Lendora AI Autopilot workflow controller. Deterministic: extracts requirements, validates,
// selects and runs tools, and writes templated explanations. AI is optional and only
// used (server-side) for extraction fallback and translation, never for figures.
import {
  analyzeLoan, affordability, alternatives, compareOffers, prepaymentSavings, presetScenario, timeMachine, stress, inr, asciiDigits, parseAmount,
  compareDocuments, protectedExpenses, LOCK_ENFORCEMENT, LOAN_TYPES, LOCK_LABELS, SCENARIO_LABELS, STRUCTURE_LABEL,
  type LoanType, type Structure, type Lock, type LockId, type Offer, type ScenarioId, type Profile, type Loan, type Report, type DocInput, type TermKey,
} from './engine.ts'

export const LANGS = {
  en: { label: 'English', bcp: 'en-IN' }, hi: { label: 'हिन्दी', bcp: 'hi-IN' }, hinglish: { label: 'Hinglish', bcp: 'hi-IN' },
  gu: { label: 'ગુજરાતી', bcp: 'gu-IN' }, mr: { label: 'मराठी', bcp: 'mr-IN' }, ta: { label: 'தமிழ்', bcp: 'ta-IN' },
  te: { label: 'తెలుగు', bcp: 'te-IN' }, bn: { label: 'বাংলা', bcp: 'bn-IN' },
} as const
export type Lang = keyof typeof LANGS
export const TEMPLATE_LANGS: Lang[] = Object.keys(LANGS) as Lang[]

export const FIELD_KEYS = ['amount', 'rate', 'tenure', 'income', 'expenses', 'existingEmi', 'savings', 'minBuffer', 'processingFee', 'moratorium'] as const
export type FieldKey = (typeof FIELD_KEYS)[number]
export const REQUIRED: FieldKey[] = ['amount', 'rate', 'tenure', 'income', 'expenses']
const LIMITS: Record<FieldKey, [number, number]> = {
  amount: [1000, 1e9], rate: [0, 60], tenure: [1, 480], income: [0, 1e8], expenses: [0, 1e8], existingEmi: [0, 1e8],
  savings: [0, 1e10], minBuffer: [0, 1e8], processingFee: [0, 1e8], moratorium: [0, 96],
}
export type Source = 'User-provided' | 'Assumed' | 'Document'
export type Field = { value: number; source: Source; confirmed: boolean }
export type AgentState = {
  v: 1; lang: Lang; langLocked: boolean; loanType?: LoanType; loanTypeSource?: Source; structure?: Structure; floating: boolean; rateType?: 'fixed' | 'floating'
  f: Partial<Record<FieldKey, Field>>; feePct?: number; locks: Lock[]; locksConfirmed: boolean; offers: Offer[]; scenario: ScenarioId
  stage: 'collect' | 'confirm' | 'done'; turns: number
}
export const initialState = (lang: Lang = 'en'): AgentState => ({ v: 1, lang, langLocked: false, floating: false, f: {}, locks: [], locksConfirmed: true, offers: [], scenario: 'salary_cut', stage: 'collect', turns: 0 })

export const validField = (k: FieldKey, v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= LIMITS[k][0] && v <= LIMITS[k][1] && (!['tenure', 'moratorium'].includes(k) || Number.isInteger(v))

/** Server-side validation of client-held state: everything is re-checked, unknown keys dropped. */
export function sanitizeState(x: unknown): AgentState {
  const s = initialState()
  if (!x || typeof x !== 'object') return s
  const o = x as Record<string, unknown>
  if (typeof o.lang === 'string' && Object.hasOwn(LANGS, o.lang)) s.lang = o.lang as Lang
  s.langLocked = o.langLocked === true
  if (typeof o.loanType === 'string' && Object.hasOwn(LOAN_TYPES, o.loanType)) s.loanType = o.loanType as LoanType
  if (o.loanTypeSource === 'Assumed' || o.loanTypeSource === 'User-provided') s.loanTypeSource = o.loanTypeSource
  if (typeof o.structure === 'string' && Object.hasOwn(STRUCTURE_LABEL, o.structure)) s.structure = o.structure as Structure
  s.floating = o.floating === true
  if (o.rateType === 'fixed' || o.rateType === 'floating') s.rateType = o.rateType; else if (s.floating) s.rateType = 'floating'
  const f = (o.f ?? {}) as Record<string, { value?: unknown; source?: unknown; confirmed?: unknown }>
  for (const k of FIELD_KEYS) {
    const e = f[k]
    if (e && validField(k, e.value)) s.f[k] = { value: e.value, source: e.source === 'Assumed' || e.source === 'Document' ? e.source : 'User-provided', confirmed: e.confirmed === true }
  }
  if (typeof o.feePct === 'number' && o.feePct >= 0 && o.feePct <= 10) s.feePct = o.feePct
  if (Array.isArray(o.locks)) s.locks = o.locks.filter((l): l is Lock => !!l && typeof l === 'object' && typeof (l as Lock).id === 'string' && Object.hasOwn(LOCK_LABELS, (l as Lock).id)).slice(0, 9).map(l => ({ id: l.id, ...(typeof l.amount === 'number' && l.amount >= 0 && l.amount < 1e10 ? { amount: l.amount } : {}) }))
  s.locksConfirmed = o.locksConfirmed !== false
  s.offers = sanitizeOffers(o.offers)
  if (typeof o.scenario === 'string' && Object.hasOwn(SCENARIO_LABELS, o.scenario)) s.scenario = o.scenario as ScenarioId
  if (o.stage === 'confirm' || o.stage === 'done') s.stage = o.stage
  s.turns = typeof o.turns === 'number' ? Math.min(Math.max(0, Math.floor(o.turns)), 1000) : 0
  return s
}
export function sanitizeOffers(x: unknown): Offer[] {
  if (!Array.isArray(x)) return []
  const n = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : NaN)
  return x.slice(0, 5).flatMap((o: Record<string, unknown>) => {
    if (!o || typeof o !== 'object') return []
    const r: Offer = {
      name: String(o.name ?? 'Offer').slice(0, 60), principal: n(o.principal, 1000, 1e9), rate: n(o.rate, 0, 60), tenure: n(o.tenure, 1, 480),
      processingFee: n(o.processingFee ?? 0, 0, 1e8), otherFees: n(o.otherFees ?? 0, 0, 1e8), rateKind: o.rateKind === 'personalized' ? 'personalized' : 'advertised',
      source: o.source === 'document' ? 'document' : 'user-provided',
      ...(typeof o.sourceUrl === 'string' && /^https:\/\/\S{3,300}$/.test(o.sourceUrl) ? { sourceUrl: o.sourceUrl } : {}),
      ...(typeof o.asOf === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.asOf) ? { asOf: o.asOf } : {}),
    }
    return [r.principal, r.rate, r.tenure, r.processingFee, r.otherFees].some(Number.isNaN) ? [] : [r]
  })
}

// ---------- Natural-language extraction (deterministic) ----------
const W: Record<string, number> = {
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, bees: 20, pachees: 25, tees: 30, chalis: 40, pachaas: 50, pachas: 50,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'बीस': 20, 'पच्चीस': 25, 'तीस': 30, 'चालीस': 40, 'पचास': 50,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, fifty: 50,
}
const UNIT = '(?:lakhs?|lacs?|लाख|crores?|करोड़|hazar|hajar|हज़ार|हजार|thousand|saal|sal|years?|varsh|varsha|साल|वर्ष|months?|mahine|mahina|महीने|माह|percent|takka|प्रतिशत|%)'
function normalize(t: string) {
  const s = asciiDigits(t)
    .replace(/કરોડ|कोटी|கோடி|కోట్లు|কোটি/g,' crore ')
    .replace(/હજાર|हजार|ஆயிரம்|వేలు|হাজার/g,' thousand ')
    .replace(/વ્યક્તિગત લોન|वैयक्तिक कर्ज|தனிநபர் கடன்|వ్యక్తిగత రుణం|ব্যক্তিগত ঋণ/g,' personal loan ')
    .replace(/શિક્ષણ લોન|शैक्षणिक कर्ज|கல்விக் கடன்|విద్యా రుణం|শিক্ষা ঋণ/g,' education loan ')
    .replace(/ગૃહ લોન|गृहकर्ज|வீட்டுக் கடன்|గృహ రుణం|গৃহ ঋণ/g,' home loan ')
    .replace(/લાખ|लक्ष|லட்சம்|లక్షలు|লাখ/g,' lakh ')
    .replace(/ટકા|टक्के|சதவீதம்|శాతం|শতাংশ/g,'% ')
    .replace(/મહિના|માસ(?=\s|$)|महिने|மாதங்கள்|నెలలు|মাস(?=\s|$)/g,' months ')
    .replace(/વર્ષ|वर्षे|ஆண்டுகள்|సంవత్సరాలు|বছর/g,' years ')
    .replace(/கடன்|రుణం|ধার/g,' loan ')
    .replace(/₹|\brs\.?|\binr\b|रुपये|रुपए|\brupees?\b|\brupiya\b/gi, ' ')
  return s.replace(new RegExp(`(^|\\s)(${Object.keys(W).join('|')})\\s+(?=${UNIT})`, 'gi'), (_m, a: string, w: string) => `${a}${W[w.toLowerCase()] ?? W[w]} `)
}
type KwKey = FieldKey
// Keyword lists include Hindi, Hinglish, and Gujarati/Marathi in both native and Roman script.
const KW: [KwKey, RegExp][] = [
  ['processingFee', /processing (?:fee|charge)s?|प्रोसेसिंग (?:फीस|शुल्क)|processing/i],
  ['income', /incomes?|salary|salaray|kamai|kamaai|aamdani|\baay\b|\baavak\b|\bavak\b|\bpagar\b|utpanna|earn(?:s|ing)?|turnover|revenue|तनख्वाह|सैलरी|वेतन|आय|कमाई|आमदनी|पगार|उत्पन्न|આવક|પગાર|வருமானம்|சம்பளம்|ఆదాయం|జీతం|আয়|বেতন/i],
  ['existingEmi', /existing emi|current emi|chal rahi|pehle se|already pay|\bemi\b(?= (?:already|chal|pehle))|मौजूदा|चल रही|पहले से|chalu emi/i],
  ['expenses', /kharch[a-z]*|expenses?|spend[a-z]*|\brent\b|kiraya|bhadu|household|school fees?|tuition|fees? (?:for|of) (?:school|college)|खर्च|ख़र्च|किराया|ખર્ચ|ભાડું|செலவு|ఖర్చు|খরচ/i],
  ['savings', /savings?|bachat|\bjama\b|\bfd\b|बचत|जमा|बचत|બચત|சேமிப்பு|పొదుపు|সঞ্চয়/i],
  ['minBuffer', /buffer|bachna chahiye|leftover|बचना चाहिए|हाथ में/i],
  ['moratorium', /moratorium|study period|padhai ke dauran/i],
  ['amount', /loan|\blon\b|लोन|ऋण|कर्ज|\bkarz\b|\bkarj\b|chahiye|joie|joiye|pahije|चाहिए|पाहिजे|borrow|\bneed|કર્જ|લોન|લૉન|லோன்|రుణ|ঋণ/i],
]
const kw = (k: KwKey) => KW.find(x => x[0] === k)![1]
const TYPES: [LoanType, RegExp][] = [
  ['two_wheeler', /two[- ]?wheeler|\bbike|scooty|scooter|बाइक|स्कूटर/i], ['education', /education loan|student loan|padhai ka loan|study loan|abroad|शिक्षा ऋण|एजुकेशन लोन/i],
  ['business', /business|vyapar|vyapaar|dukaan|dukan|dhandho|\bshop|msme|व्यापार|बिज़नेस|बिजनेस|दुकान|વ્યવસાય|ધંધો/i], ['home', /home loan|housing|house loan|makaan|\bflat\b|\bghar(?: ke liye| khareed| lena)|होम लोन|मकान|घर खरीद/i],
  ['car', /car loan|\bcar\b|gaadi|कार/i], ['gold', /gold|\bsona\b|सोना|गोल्ड/i], ['agri', /agri|kisan|\bfarm|kheti|tractor|खेती|किसान|ट्रैक्टर/i],
  ['lap', /against property|\blap\b|property|प्रॉपर्टी/i], ['personal', /personal|पर्सनल/i],
]
const PROTECT = /kam nahi|kam na |kam nahi honi|nahi ghat|mat ghata|ochhu nahi|kami nako|not (?:be )?reduc|can'?t reduce|cannot reduce|don'?t (?:cut|reduce)|protect|must stay|\block|zaroori|कम नहीं|कम न |नहीं घट|ज़रूरी|जरूरी|सुरक्षित|कमी नको|ઓછું ન/i
const LOCK_RE: [LockId, RegExp][] = [
  ['education_expense', /bachch|bacch|children|\bkids|school|padhai|tuition|बच्च|पढ़ाई|स्कूल|બાળક|ભણતર/i], ['rent', /\brent\b|kiraya|bhadu|किराया|ભાડું/i],
  ['household', /ghar ka kharch|ghar kharch|household|घर का खर्च|घर खर्च|\bghar\b|घर/i], ['medical', /medical|dawai|\bdawa|hospital|medicine|दवा|इलाज/i],
  ['food', /\bfood|khana|ration|राशन|खाना/i], ['family', /family|parivar|parents|परिवार|माता-पिता/i],
  ['emergency_savings', /emergency|aapat|आपात|इमरजेंसी/i], ['existing_obligations', /existing emi|obligation/i],
  ['required_amount', /(?:pura|poora|full) (?:amount|loan)|amount kam nahi|loan amount kam nahi|पूरा (?:लोन|पैसा)|पूरी राशि/i],
]
const SCEN_RE: [ScenarioId, RegExp][] = [
  ['job_loss', /job (?:chali|loss|gaya|lost)|naukri (?:chali|gayi|chhoot)|unemploy|नौकरी (?:चली|छूट)|बेरोज़गार/i], ['salary_cut', /salary (?:kam|cut|ghat)|वेतन कम|सैलरी कम/i],
  ['revenue_drop', /revenue (?:kam|down|drop)|sales (?:kam|down)|धंधा मंदा|बिक्री कम/i], ['medical', /medical emergency|hospital|बीमारी|इलाज का खर्च/i],
  ['rate_rise', /rate (?:badh|rise|increase)|ब्याज बढ़/i], ['expense_rise', /kharcha badh|expenses? (?:rise|increase)|महंगाई|खर्च बढ़/i],
  ['savings_depletion', /savings (?:khatam|run out)|बचत खत्म/i], ['delayed_employment', /job (?:late|der se)|after (?:course|graduation)|placement/i],
]
const YES = /^(?:yes|yeah|yep|haan|haa|han|ha|ji|theek|thik|sahi|correct|confirm|ok(?:ay)?|hoy|ho|हाँ|हां|जी|सही|ठीक|होय|હા|ஆம்|అవును|হ্যাঁ)(?:\s|$|[.,!])/i
const NO = /^(?:no|nahi|nahin|galat|wrong|nathi|nako|नहीं|ग़लत|गलत|नाही|ના|இல்லை|కాదు|না)(?:\s|$|[.,!])/i
const SWITCH: [Lang, RegExp][] = [['en', /in english|english (?:me|mein|ma)\b|अंग्रेज़ी में/i], ['hi', /hindi (?:me|mein)\b|हिंदी में|हिन्दी में/i], ['gu', /gujarati|ગુજરાતી/i], ['mr', /marathi|मराठीत/i], ['ta', /\btamil\b|தமிழில்/i], ['te', /telugu|తెలుగులో/i], ['bn', /bengali|bangla|বাংলায়/i], ['hinglish', /hinglish/i]]

export function detectLang(t: string): Lang | null {
  if (/[\u0A80-\u0AFF]/.test(t)) return 'gu'
  if (/[\u0B80-\u0BFF]/.test(t)) return 'ta'
  if (/[\u0C00-\u0C7F]/.test(t)) return 'te'
  if (/[\u0980-\u09FF]/.test(t)) return 'bn'
  if (/[\u0900-\u097F]/.test(t)) return /आहे|मला|पाहिजे|माझ|नाही|आणि/.test(t) ? 'mr' : 'hi'
  if (!/[a-z]/i.test(t)) return null
  const count = (re: RegExp) => (t.match(re) ?? []).length
  // Grammar words only; currency words like "lakh" occur in Indian English too.
  const gu = count(/\b(mane|mari|maru|mara|che|chhe|joie|joiye|aavak|nathi|ane|kevi|ketlu|pagar|bhadu)\b/gi)
  const mr = count(/\b(mala|majha|majhi|majhe|aahe|ahe|pahije|nahi ka|ani|utpanna|kiti|kharcha aahe|nako)\b/gi)
  const hi = count(/\b(mujhe|mera|meri|mere|hai|hain|chahiye|ka|ki|ke|wala|wali|dhundho|kitna|kya|aur|nahi|hoga|hogi|kharcha|bachat)\b/gi)
  const best = Math.max(gu, mr, hi)
  if (best === 0) return 'en'
  return gu === best ? 'gu' : mr === best ? 'mr' : 'hinglish'
}

export type Parsed = { values: Partial<Record<FieldKey, number>>; feePct?: number; loanType?: LoanType; rateType?: 'fixed' | 'floating'; locks: Lock[]; yes: boolean; no: boolean; lang: Lang | null; switchLang?: Lang; scenario?: ScenarioId; hits: number; ambiguous: number[] }
const TOKEN = /(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lacs?|लाख|crores?|cr\b|करोड़|k\b|hazar|hajar|हज़ार|हजार|thousand|%|percent|takka|प्रतिशत|years?|yrs?|saal|sal\b|varsh|varsha|साल|वर्ष|months?|mahine|mahina|महीने|माह)?/gi
/** Distance between a keyword match and a number, measured edge to edge (not start to start). */
const edge = (kStart: number, kEnd: number, nStart: number, nEnd: number) => (kEnd <= nStart ? nStart - kEnd : kStart >= nEnd ? kStart - nEnd : 0)

export function parseMessage(text: string): Parsed {
  const t = normalize(text.slice(0, 2000))
  const out: Parsed = { values: {}, locks: [], yes: YES.test(t.trim()), no: NO.test(t.trim()), lang: detectLang(text), hits: 0, ambiguous: [] }
  for (const [l, re] of SWITCH) if (re.test(t)) out.switchLang = l
  for (const [ty, re] of TYPES) if (re.test(t)) { out.loanType = ty; break }
  if (/floating|फ्लोटिंग|\brepo\b|variable rate/i.test(t)) out.rateType = 'floating'
  else if (/fixed (?:rate|interest)|फिक्स्ड/i.test(t)) out.rateType = 'fixed'
  for (const [id, re] of SCEN_RE) if (re.test(t)) { out.scenario = id; break }
  // Work clause by clause so each number is matched to keywords in its own clause.
  const lockable = (id: LockId, re: RegExp, x: string) => re.test(x) && !(id === 'education_expense' && /education loan|शिक्षा ऋण/i.test(x) && !/bachch|children|kids|school|बच्च/i.test(x))
  const clauses: { c: string; lockIds: LockId[] }[] = []
  for (const sentence of t.split(/[;।\n]+|\.(?!\d)/).filter(x => x.trim())) {
    // Protection phrases apply to the whole sentence ("padhai aur ghar ka kharcha kam nahi").
    if (PROTECT.test(sentence)) for (const [id, re] of LOCK_RE) if (lockable(id, re, sentence) && !out.locks.some(l => l.id === id)) out.locks.push({ id })
    for (const c of sentence.split(/,\s+|\s(?:and|aur|ane|ani|but|lekin|par)\s/i).filter(x => x.trim()))
      clauses.push({ c, lockIds: PROTECT.test(c) ? LOCK_RE.filter(([id, re]) => lockable(id, re, c)).map(([id]) => id) : [] })
  }
  for (const { c, lockIds } of clauses) {
    for (const m of c.matchAll(TOKEN)) {
      const unit = (m[2] ?? '').toLowerCase(), ns = m.index ?? 0, ne = ns + m[0].trimEnd().length
      if (/%|percent|takka|प्रतिशत/.test(unit)) {
        const v = Number(m[1].replace(/,/g, ''))
        const fee = c.match(kw('processingFee')), rate = c.match(/interest|byaj|vyaj|ब्याज|व्याज|rate|roi/i)
        if (fee && (!rate || edge(fee.index!, fee.index! + fee[0].length, ns, ne) < edge(rate.index!, rate.index! + rate[0].length, ns, ne))) out.feePct = v
        else { out.values.rate = v; out.hits++ }
        continue
      }
      if (/year|yr|saal|sal|varsh|साल|वर्ष|month|mahin|महीने|माह/.test(unit)) {
        const months = Number(m[1]) * (/month|mahin|महीने|माह/.test(unit) ? 1 : 12)
        // "moratorium (of) 24 months" binds forward; "24 months moratorium" only when it is the clause's sole period.
        const periods = (c.match(/\d+\s*(?:years?|yrs?|saal|sal\b|varsh|साल|वर्ष|months?|mahin|महीने|माह)/gi) ?? []).length
        const mor = [...c.matchAll(new RegExp(kw('moratorium').source, 'gi'))].some(km => { const ke = km.index! + km[0].length; return ke <= ns ? ns - ke <= 6 : periods === 1 && km.index! - ne <= 3 })
        if (mor) out.values.moratorium = months
        else out.values.tenure = months
        out.hits++
        continue
      }
      const v = parseAmount(m[0])
      if (v === null || (!unit && v < 100)) continue
      // Protected-expense clause: the amount belongs to the lock, not to a total.
      if (lockIds.length) {
        const id = lockIds.find(x => x !== 'emergency_savings' && x !== 'required_amount') ?? lockIds[0]
        const l = out.locks.find(x => x.id === id)!
        l.amount = v; out.hits++
        continue
      }
      let best: FieldKey | null = null, dist = Infinity
      for (const [k, re] of KW) {
        for (const km of c.matchAll(new RegExp(re.source, 'gi'))) {
          const ke = km.index! + km[0].length
          const d = edge(km.index!, ke, ns, ne) + (k === 'amount' ? 3 : 0) - (ke <= ns ? 0.5 : 0) // generic "loan/chahiye" loses ties; a preceding keyword wins ties
          if (d < dist) { dist = d; best = k }
        }
      }
      if (!best && out.values.amount === undefined && !Object.keys(out.values).length) best = 'amount'
      // Never overwrite a value already given in this message; ask instead.
      if (!best || out.values[best] !== undefined) { out.ambiguous.push(v); continue }
      out.values[best] = v; out.hits++
    }
  }
  return out
}

// ---------- Tool registry ----------
export type ToolCtx = { state: AgentState; profile: Profile; loan: Loan; loanType: LoanType }
export const TOOL_LABEL = {
  get_loan_requirements: 'Understanding your requirements', calculate_loan: 'Calculating loan costs', calculate_lifetime_interest: 'Calculating lifetime interest',
  compare_loan_offers: 'Comparing loan offers', calculate_affordability: 'Checking affordability', run_loan_stress_test: 'Running stress test',
  run_loan_time_machine: 'Running financial simulations', generate_alternative_solutions: 'Evaluating alternative solutions',
  calculate_prepayment_savings: 'Calculating prepayment savings', analyze_loan_document: 'Analysing loan documents', verify_loan_terms: 'Retrieving available loan information',
  generate_financial_report: 'Preparing your report', save_report: 'Saving report',
} as const
export type ToolName = keyof typeof TOOL_LABEL
export type Step = { tool: ToolName | 'collect' | 'confirm'; label: string; status: 'done' | 'skipped' | 'waiting' | 'error'; ms: number; detail?: string }

type Tool = { validate: (c: ToolCtx) => string | null; run: (c: ToolCtx) => unknown }
const TOOLS: Partial<Record<ToolName, Tool>> = {
  calculate_loan: { validate: c => (c.loan.principal > 0 && c.loan.tenure >= 1 ? null : 'Invalid loan'), run: c => analyzeLoan(c.loan) },
  calculate_lifetime_interest: { validate: c => (c.loan.principal > 0 ? null : 'Invalid loan'), run: c => { const a = analyzeLoan(c.loan); return { totalInterest: a.totalInterest, yearly: a.yearly } } },
  calculate_affordability: { validate: c => (c.profile.income >= 0 ? null : 'Invalid income'), run: c => affordability(c.profile, analyzeLoan(c.loan).regularPayment) },
  run_loan_stress_test: {
    validate: () => null,
    run: c => { const sc = presetScenario(c.state.scenario, c.profile); return stress({ income: c.profile.income, expenses: c.profile.expenses, existingEmi: c.profile.existingEmi, proposedEmi: analyzeLoan(c.loan).regularPayment, incomeDrop: sc.incomeDropPct || (sc.unemploymentMonths || sc.delayedIncomeMonths ? 100 : 0), expenseRise: sc.expenseRisePct, shock: sc.shock }) },
  },
  run_loan_time_machine: { validate: () => null, run: c => { const r = timeMachine(c.profile, c.loan, presetScenario(c.state.scenario, c.profile)); return { ...r, months: r.months.slice(0, 36) } } },
  generate_alternative_solutions: { validate: () => null, run: c => alternatives({ profile: c.profile, loan: c.loan, loanType: c.loanType, locks: c.state.locks, scenario: presetScenario(c.state.scenario, c.profile), offers: c.state.offers }) },
  calculate_prepayment_savings: {
    validate: c => (c.loan.structure === 'emi' ? null : 'Prepayment model applies to EMI loans'),
    run: c => {
      const a = affordability(c.profile, analyzeLoan(c.loan).regularPayment)
      const extra = Math.floor(Math.max(0, a.residual - c.profile.minBuffer) / 500) * 500
      const lump = Math.round(c.loan.principal * 0.1)
      return { extraMonthly: extra, ...(extra > 0 ? prepaymentSavings(c.loan, { extraMonthly: extra }) : { interestSaved: 0, monthsSaved: 0 }), lump: c.loan.tenure > 12 ? { amount: lump, after: 12, ...prepaymentSavings(c.loan, { lump: { amount: lump, after: 12 } }) } : null }
    },
  },
  compare_loan_offers: { validate: c => (c.state.offers.length ? null : 'No offers provided'), run: c => compareOffers(c.state.offers, c.loan.principal) },
}
export const toolNames = () => Object.keys(TOOLS) as ToolName[]
/** Runs one registered tool with server-side validation. Unknown tools are rejected. */
export function exec(name: ToolName, c: ToolCtx, steps: Step[]) {
  const t0 = performance.now(), tool = TOOLS[name]
  if (!tool) { steps.push({ tool: name, label: TOOL_LABEL[name] ?? name, status: 'error', ms: 0, detail: 'Unknown tool' }); return undefined }
  const err = tool.validate(c)
  if (err) { steps.push({ tool: name, label: TOOL_LABEL[name], status: 'skipped', ms: 0, detail: err }); return undefined }
  try { const r = tool.run(c); steps.push({ tool: name, label: TOOL_LABEL[name], status: 'done', ms: Math.round((performance.now() - t0) * 10) / 10 }); return r }
  catch (e) { steps.push({ tool: name, label: TOOL_LABEL[name], status: 'error', ms: 0, detail: (e as Error).message }); return undefined }
}

// ---------- Templated explanations (en / hi / hinglish). Other languages are translated server-side when Gnani is configured. ----------
type TL = 'en' | 'hi' | 'hinglish'
const FL: Record<TL, Record<FieldKey, string>> = {
  en: { amount: 'loan amount', rate: 'annual interest rate from your lender', tenure: 'tenure (months or years)', income: 'monthly income', expenses: 'monthly household expenses', existingEmi: 'existing EMIs', savings: 'savings', minBuffer: 'minimum monthly buffer', processingFee: 'processing fee', moratorium: 'moratorium' },
  hi: { amount: 'लोन राशि', rate: 'बैंक की सालाना ब्याज दर', tenure: 'अवधि (महीने या साल)', income: 'मासिक आय', expenses: 'घर का मासिक खर्च', existingEmi: 'मौजूदा EMI', savings: 'बचत', minBuffer: 'हर महीने न्यूनतम बचत', processingFee: 'प्रोसेसिंग फीस', moratorium: 'मोरेटोरियम' },
  hinglish: { amount: 'loan amount', rate: 'bank ka saalana interest rate', tenure: 'tenure (mahine ya saal)', income: 'monthly income', expenses: 'ghar ka monthly kharcha', existingEmi: 'chal rahi EMI', savings: 'bachat', minBuffer: 'har mahine kam se kam bachat', processingFee: 'processing fee', moratorium: 'moratorium' },
}
const tl = (l: Lang): TL => (l === 'hi' || l === 'hinglish' ? l : 'en')
export const fieldLabel = (k: FieldKey) => FL.en[k]
const fmtField = (k: FieldKey, v: number) => (k === 'rate' ? `${v}%` : k === 'tenure' || k === 'moratorium' ? `${v} months` : inr(v))

function askText(l: Lang, miss: FieldKey[]) {
  const regional=regionalPrompt(l,miss)
  if(regional)return regional
  const L = tl(l), list = miss.map(k => FL[L][k]).join(', ')
  return L === 'hi' ? `हिसाब लगाने के लिए मुझे अभी ये जानकारी चाहिए: ${list}। ब्याज दर अपने असली लोन ऑफ़र से बताएं — Lendora खुद से कोई दर नहीं मानता।`
    : L === 'hinglish' ? `Calculation ke liye abhi yeh chahiye: ${list}. Interest rate apne actual loan offer se batayein — Lendora khud se koi rate assume nahi karta.`
      : `To calculate this I still need: ${list}. Please give the interest rate from your actual loan offer — Lendora never assumes a rate.`
}
function clarifyText(l: Lang, nums: number[]) {
  if (!nums.length) return ''
  const L = tl(l), list = nums.map(n => inr(n)).join(', ')
  return L === 'hi' ? `मैंने ${list} सुना, पर यह साफ़ नहीं कि यह आय, खर्च, बचत या EMI है — कृपया बताएं। `
    : L === 'hinglish' ? `Maine ${list} suna, par clear nahi hai ki yeh income, kharcha, bachat ya EMI hai — please batayein. `
      : `I heard ${list} but couldn’t tell whether it is income, expenses, savings or an EMI — please say which. `
}
function confirmText(s: AgentState) {
  const L = tl(s.lang)
  const vals = FIELD_KEYS.filter(k => s.f[k]).map(k => `${FL[L][k]} ${fmtField(k, s.f[k]!.value)}${s.f[k]!.source === 'Assumed' ? (L === 'hi' ? ' (मान लिया)' : ' (assumed)') : ''}`).join('; ')
  const type = s.loanType ? LOAN_TYPES[s.loanType].label : ''
  const names = s.locks.map(x => LOCK_LABELS[x.id] + (x.amount ? ` ${inr(x.amount)}` : '')).join(', ')
  const locks = s.locks.length ? (L === 'hi' ? ` सुरक्षित (कभी कम नहीं होंगे): ${names}।` : L === 'hinglish' ? ` Protected (kabhi kam nahi honge): ${names}.` : ` Protected (never reduced): ${names}.`) : ''
  const pe = protectedExpenses(s.f.expenses?.value ?? 0, s.locks)
  const dup = pe.possibleDoubleCount ? (L === 'hi' ? ` ध्यान दें: सुरक्षित खर्च (${inr(pe.sumLocked)}) कुल खर्च से ज़्यादा हैं — कहीं दो बार तो नहीं गिना? हिसाब में ${inr(pe.effectiveExpenses)} लिया जाएगा।` : L === 'hinglish' ? ` Dhyan dein: protected kharche (${inr(pe.sumLocked)}) total kharche se zyada hain — kahin do baar toh nahi gina? Calculation mein ${inr(pe.effectiveExpenses)} liya jayega.` : ` Note: protected items (${inr(pe.sumLocked)}) exceed your total expenses — possibly counted twice? ${inr(pe.effectiveExpenses)} will be used.`) : ''
  const regional=regionalPrompt(s.lang,FIELD_KEYS.filter(k=>s.f[k]),s)
  if(regional)return type+' · '+regional+locks+dup
  const rt = s.rateType ? (L === 'en' ? ` Rate type: ${s.rateType}.` : ` Rate: ${s.rateType}.`) : ''
  return L === 'hi' ? `कृपया पुष्टि करें — ${type}: ${vals}।${rt}${locks}${dup} सही है तो "हाँ" कहें, या सही संख्या बताएं।`
    : L === 'hinglish' ? `Please confirm karein — ${type}: ${vals}.${rt}${locks}${dup} Sahi hai toh "haan" bolein, ya sahi number batayein.`
      : `Please confirm — ${type}: ${vals}.${rt}${locks}${dup} Say "yes" if correct, or tell me the right number.`
}
export type Outcome = { emi: number; months: number; totalInterest: number; totalRepayment: number; residual: number; level: 'ok' | 'warn' | 'bad'; depletionMonth: number | null; scenarioLabel: string; feasibleCount: number; lowest?: string; baselineFeasible: boolean; anyFeasible: boolean }
export function summaryText(l: Lang, o: Outcome) {
  const L = tl(l)
  const lvl = { ok: { en: 'comfortable', hi: 'आरामदायक', hinglish: 'comfortable' }, warn: { en: 'tight', hi: 'तंग', hinglish: 'tight' }, bad: { en: 'a shortfall', hi: 'कमी', hinglish: 'shortfall' } }[o.level][L]
  if (L === 'hi') return `आपकी मासिक किस्त ${inr(o.emi, 2)} होगी, ${o.months} महीनों तक। कुल ब्याज ${inr(o.totalInterest, 2)} और कुल भुगतान ${inr(o.totalRepayment, 2)}। EMI के बाद हर महीने ${inr(o.residual)} बचेंगे (${lvl})। काल्पनिक स्थिति "${o.scenarioLabel}" में ${o.depletionMonth ? `बचत महीने ${o.depletionMonth} में खत्म हो सकती है` : 'आपकी बचत बनी रहती है'}। ${o.anyFeasible ? `${o.feasibleCount} विकल्प आपकी शर्तें पूरी करते हैं${o.lowest ? `; सबसे कम कुल लागत: ${o.lowest}` : ''}।` : 'कोई भी विकल्प आपकी सुरक्षित शर्तों को पूरा नहीं करता — मैं गलत सलाह नहीं दूंगा।'} यह अनुमान है, लोन मंज़ूरी की गारंटी नहीं।`
  if (L === 'hinglish') return `Aapki EMI ${inr(o.emi, 2)} hogi, ${o.months} mahine tak. Total interest ${inr(o.totalInterest, 2)} aur total repayment ${inr(o.totalRepayment, 2)}. EMI ke baad har mahine ${inr(o.residual)} bachenge (${lvl}). Hypothetical "${o.scenarioLabel}" mein ${o.depletionMonth ? `bachat month ${o.depletionMonth} mein khatam ho sakti hai` : 'aapki bachat bani rehti hai'}. ${o.anyFeasible ? `${o.feasibleCount} option aapki conditions poori karte hain${o.lowest ? `; sabse kam total cost: ${o.lowest}` : ''}.` : 'Koi bhi option aapki protected conditions poori nahi karta — main misleading advice nahi dunga.'} Yeh estimate hai, approval ki guarantee nahi.`
  return `Your EMI would be ${inr(o.emi, 2)} for ${o.months} months. Total interest ${inr(o.totalInterest, 2)}, total repayment ${inr(o.totalRepayment, 2)}. After the EMI you keep ${inr(o.residual)} a month (${lvl}). In the hypothetical "${o.scenarioLabel}", ${o.depletionMonth ? `savings could run out in month ${o.depletionMonth}` : 'your savings hold up'}. ${o.anyFeasible ? `${o.feasibleCount} option(s) meet your conditions${o.lowest ? `; lowest total cost: ${o.lowest}` : ''}.` : 'No option meets all your protected conditions — I won’t suggest one that doesn’t.'} These are estimates, not a guarantee of approval or savings.`
}

// ---------- Workflow ----------
export type TurnInput = { rateType?: 'fixed' | 'floating'; text?: string; action?: 'message' | 'confirm' | 'reset' | 'scenario' | 'offers'; edits?: Partial<Record<FieldKey, number>>; scenario?: ScenarioId; offers?: unknown; lang?: Lang; loanType?: LoanType; structure?: Structure; locks?: Lock[]; extracted?: Parsed }
export type TurnResult = { clarify: number[]; state: AgentState; steps: Step[]; reply: string; awaiting: 'info' | 'confirm' | null; missing: FieldKey[]; result?: PipelineResult; needsAI: boolean }

export function runTurn(prev: AgentState, inp: TurnInput): TurnResult {
  let s: AgentState = structuredClone(prev)
  const steps: Step[] = []
  if (inp.action === 'reset') s = initialState(s.lang)
  s.turns++
  if (inp.lang && Object.hasOwn(LANGS, inp.lang)) { s.lang = inp.lang; s.langLocked = true }
  const p = inp.extracted ?? (inp.text ? parseMessage(inp.text) : null)
  let changed = false
  if (p) {
    const t0 = performance.now()
    if (p.switchLang) { s.lang = p.switchLang; s.langLocked = true } else if (!s.langLocked && p.lang) s.lang = p.lang
    if (p.loanType && p.loanType !== s.loanType) { s.loanType = p.loanType; s.loanTypeSource = 'User-provided'; s.structure = undefined; changed = true }
    if (p.rateType && p.rateType !== s.rateType) { s.rateType = p.rateType; s.floating = p.rateType === 'floating'; changed = true }
    for (const k of FIELD_KEYS) { const v = p.values[k]; if (v !== undefined && validField(k, v)) { s.f[k] = { value: v, source: 'User-provided', confirmed: false }; changed = true } }
    if (p.values.processingFee !== undefined && p.feePct === undefined) delete s.feePct
    if (p.feePct !== undefined && p.feePct >= 0 && p.feePct <= 10) { s.feePct = p.feePct; changed = true }
    for (const l of p.locks) {
      const cur = s.locks.find(x => x.id === l.id)
      if (!cur) { s.locks.push(l); s.locksConfirmed = false; changed = true }
      else if (l.amount !== undefined && l.amount !== cur.amount) { cur.amount = l.amount; s.locksConfirmed = false; changed = true } // repeated mention updates, never duplicates
    }
    if (p.values.income !== undefined && s.f.minBuffer?.source === 'Assumed') delete s.f.minBuffer
    if (p.scenario) s.scenario = p.scenario
    steps.push({ tool: 'get_loan_requirements', label: TOOL_LABEL.get_loan_requirements, status: 'done', ms: Math.round((performance.now() - t0) * 10) / 10, detail: p.hits ? `${p.hits} value(s) recognised` : 'No financial values recognised' })
  }
  if (inp.edits?.processingFee !== undefined && inp.edits.processingFee !== s.f.processingFee?.value) delete s.feePct // user switched to a fixed fee
  if (inp.rateType && inp.rateType !== s.rateType) { s.rateType = inp.rateType; s.floating = inp.rateType === 'floating'; changed = true }
  if (inp.loanType && Object.hasOwn(LOAN_TYPES, inp.loanType) && inp.loanType !== s.loanType) { s.loanType = inp.loanType; s.loanTypeSource = 'User-provided'; s.structure = undefined; changed = true }
  if (inp.structure && LOAN_TYPES[s.loanType ?? 'personal'].structures.includes(inp.structure) && inp.structure !== s.structure) { s.structure = inp.structure; changed = true }
  if (inp.locks) { s.locks = sanitizeState({ locks: inp.locks }).locks; s.locksConfirmed = false; changed = true }
  if (inp.edits) for (const k of FIELD_KEYS) { const v = inp.edits[k]; if (v !== undefined && validField(k, v) && v !== s.f[k]?.value) { s.f[k] = { value: v, source: 'User-provided', confirmed: false }; changed = true } }
  if (s.feePct !== undefined && s.f.amount) { const v = Math.round((s.f.amount.value * s.feePct) / 100); if (s.f.processingFee?.value !== v) s.f.processingFee = { value: v, source: 'User-provided', confirmed: false } }
  if (inp.action === 'scenario' && inp.scenario && Object.hasOwn(SCENARIO_LABELS, inp.scenario)) s.scenario = inp.scenario
  if (inp.action === 'offers') s.offers = sanitizeOffers(inp.offers)
  if (changed && s.stage === 'done') s.stage = 'confirm'

  const confirming = inp.action === 'confirm' || (!!p?.yes && !changed && s.stage === 'confirm')
  if (confirming) { for (const k of FIELD_KEYS) if (s.f[k]) s.f[k]!.confirmed = true; s.locksConfirmed = true }

  if (!s.loanType && Object.keys(s.f).length) { s.loanType = 'personal'; s.loanTypeSource = 'Assumed' }
  const clarify = p?.ambiguous ?? []
  const missing = REQUIRED.filter(k => !s.f[k])
  if (missing.length) {
    s.stage = 'collect'
    steps.push({ tool: 'collect', label: 'Collecting missing information', status: 'waiting', ms: 0, detail: missing.map(k => FL.en[k]).join(', ') })
    return { clarify, state: s, steps, reply: clarifyText(s.lang, clarify) + askText(s.lang, missing), awaiting: 'info', missing, needsAI: !!p && p.hits === 0 && !p.yes && !p.no && !p.locks.length && !p.loanType }
  }
  // Optional values: labelled as assumptions and still shown for confirmation.
  if (!s.f.existingEmi) s.f.existingEmi = { value: 0, source: 'Assumed', confirmed: false }
  if (!s.f.savings) s.f.savings = { value: 0, source: 'Assumed', confirmed: false }
  if (!s.f.minBuffer) s.f.minBuffer = { value: Math.round(s.f.income!.value * 0.1), source: 'Assumed', confirmed: false }
  if (FIELD_KEYS.some(k => s.f[k] && !s.f[k]!.confirmed) || !s.locksConfirmed) {
    s.stage = 'confirm'
    steps.push({ tool: 'confirm', label: 'Verifying financial inputs', status: 'done', ms: 0 }, { tool: 'confirm', label: 'Waiting for your confirmation', status: 'waiting', ms: 0 })
    return { clarify, state: s, steps, reply: clarifyText(s.lang, clarify) + confirmText(s), awaiting: 'confirm', missing: [], needsAI: false }
  }
  const result = runPipeline(s, steps)
  s.stage = 'done'
  return { clarify, state: s, steps, reply: regionalResult(s.lang,result) ?? (result.loan.structure==='emi' ? summaryText(s.lang, result.outcome) : [STRUCTURE_LABEL[result.loan.structure], 'Regular payment '+inr(result.analysis.regularPayment,2), 'Final payment '+inr(result.analysis.finalPayment,2)+' in month '+result.analysis.months, 'Interest '+inr(result.analysis.totalInterest,2), 'Total repayment '+inr(result.analysis.totalRepayment,2)].join('. ')), awaiting: null, missing: [], result, needsAI: false }
}

export function buildCtx(s: AgentState): ToolCtx {
  const v = (k: FieldKey) => s.f[k]?.value ?? 0
  const loanType = s.loanType ?? 'personal'
  let structure = s.structure ?? LOAN_TYPES[loanType].structures[0]
  if (loanType === 'education' && v('moratorium') > 0 && !s.structure) structure = 'moratorium'
  return {
    state: s, loanType,
    profile: { income: v('income'), expenses: protectedExpenses(v('expenses'), s.locks).effectiveExpenses, existingEmi: v('existingEmi'), savings: v('savings'), minBuffer: v('minBuffer'), emergencyMonths: s.locks.some(l => l.id === 'emergency_savings') ? 3 : 0 },
    loan: { principal: v('amount'), rate: v('rate'), tenure: v('tenure'), structure, moratorium: v('moratorium'), processingFee: v('processingFee'), ...(s.feePct !== undefined ? { processingFeePct: s.feePct } : {}), ...(s.rateType ? { rateType: s.rateType } : {}) },
  }
}

export type PipelineResult = ReturnType<typeof runPipeline>
export function runPipeline(s: AgentState, steps: Step[]) {
  const c = buildCtx(s)
  const analysis = exec('calculate_loan', c, steps) as ReturnType<typeof analyzeLoan>
  exec('calculate_lifetime_interest', c, steps)
  const aff = exec('calculate_affordability', c, steps) as ReturnType<typeof affordability>
  const stressRes = exec('run_loan_stress_test', c, steps) as ReturnType<typeof stress>
  const tm = exec('run_loan_time_machine', c, steps) as ReturnType<typeof timeMachine>
  steps.push({ tool: 'verify_loan_terms', label: TOOL_LABEL.verify_loan_terms, status: s.offers.length ? 'done' : 'skipped', ms: 0, detail: s.offers.length ? `${s.offers.length} offer(s) you provided. No live bank integration is configured, so rates are unverified.` : 'No live bank integration is configured. Add actual offers to compare.' })
  const offers = s.offers.length ? (exec('compare_loan_offers', c, steps) as ReturnType<typeof compareOffers>) : null
  const alts = exec('generate_alternative_solutions', c, steps) as ReturnType<typeof alternatives>
  const prepay = exec('calculate_prepayment_savings', c, steps) as { extraMonthly: number; interestSaved: number; monthsSaved: number; lump: null | { amount: number; after: number; interestSaved: number; monthsSaved: number } } | undefined
  const t0 = performance.now()
  const report = buildReport(s, c, analysis, aff, tm, alts, prepay, offers)
  steps.push({ tool: 'generate_financial_report', label: TOOL_LABEL.generate_financial_report, status: 'done', ms: Math.round((performance.now() - t0) * 10) / 10 })
  const feas = alts.alternatives.filter(a => a.feasible)
  const outcome: Outcome = {
    emi: analysis.regularPayment, months: analysis.months, totalInterest: analysis.totalInterest, totalRepayment: analysis.totalRepayment, residual: aff.residual, level: aff.level,
    depletionMonth: tm.depletionMonth, scenarioLabel: tm.scenario.label, feasibleCount: feas.length, lowest: feas.find(a => a.lowestTotalCost)?.title, baselineFeasible: alts.baselineFeasible, anyFeasible: alts.anyFeasible,
  }
  const { rows, ...lite } = analysis
  return { outcome, loanType: c.loanType, loan: c.loan, profile: c.profile, analysis: { ...lite, firstRows: rows.slice(0, 12) }, affordability: aff, stress: stressRes, timeMachine: tm, alternatives: alts, prepayment: prepay ?? null, offers, report }
}

function buildReport(s: AgentState, c: ToolCtx, a: ReturnType<typeof analyzeLoan>, aff: ReturnType<typeof affordability>, tm: ReturnType<typeof timeMachine>, alts: ReturnType<typeof alternatives>, prepay: { extraMonthly: number; interestSaved: number; monthsSaved: number } | undefined, offers: ReturnType<typeof compareOffers> | null): Report {
  const tag = (k: FieldKey) => (s.f[k]?.source === 'Assumed' ? 'Assumed' : 'User-provided') as 'Assumed' | 'User-provided'
  return {
    title: 'Lendora AI Autopilot — Financial Report', generatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    sections: [
      { title: 'Financial profile', rows: [['Monthly income', inr(c.profile.income), tag('income')], ['Monthly expenses', inr(c.profile.expenses), tag('expenses')], ['Existing EMIs', inr(c.profile.existingEmi), tag('existingEmi')], ['Savings', inr(c.profile.savings), tag('savings')], ['Minimum monthly buffer', inr(c.profile.minBuffer), tag('minBuffer')]] },
      { title: 'Loan requirements', rows: [['Loan type', LOAN_TYPES[c.loanType].label, s.loanTypeSource === 'Assumed' ? 'Assumed' : 'User-provided'], ['Amount', inr(c.loan.principal), tag('amount')], ['Interest rate (p.a.)', `${c.loan.rate}%`, tag('rate')], ['Tenure', `${c.loan.tenure} months`, tag('tenure')], ['Repayment structure', STRUCTURE_LABEL[c.loan.structure], 'Calculated'], ['Rate type', s.rateType ?? 'Not stated', s.rateType ? 'User-provided' : 'Assumed'], ...(s.feePct !== undefined ? [[`Processing fee`, `${s.feePct}% of loan amount`, 'User-provided'] as [string, string, 'User-provided']] : [])] },
      { title: 'Loan cost breakdown', rows: [[c.loan.structure === 'bullet' ? 'Monthly payment' : 'Monthly EMI', inr(a.regularPayment, 2), 'Calculated'], ['Total principal', inr(a.totalPrincipal), 'Calculated'], ['Total lifetime interest', inr(a.totalInterest, 2), 'Calculated'], ['Processing fee & charges', inr(a.fees), a.fees ? 'User-provided' : 'Assumed'], ['Total repayment', inr(a.totalRepayment, 2), 'Calculated'], ['Effective borrowing cost', inr(a.effectiveCost, 2), 'Calculated'], ['APR (cash-flow IRR)', a.apr ? `${a.apr.nominal.toFixed(2)}% nominal / ${a.apr.effective.toFixed(2)}% effective` : 'n/a', 'Calculated']] },
      { title: 'Affordability analysis', rows: [['Left after all EMIs and expenses', inr(aff.residual), 'Calculated'], ['Debt-to-income', Number.isFinite(aff.dti) ? `${aff.dti.toFixed(1)}%` : 'n/a', 'Calculated'], ['Meets minimum buffer', aff.meetsBuffer ? 'Yes' : 'No', 'Calculated'], ['Emergency coverage', aff.coverageMonths == null ? 'n/a' : `${aff.coverageMonths.toFixed(1)} months`, 'Calculated']] },
      { title: `Loan Time Machine — ${tm.scenario.label}`, rows: [['Months with a shortfall', String(tm.shortfallMonths), 'Hypothetical'], ['Total shortfall', inr(tm.totalShortfall), 'Hypothetical'], ['Savings depletion month', tm.depletionMonth ? `Month ${tm.depletionMonth}` : 'Not depleted', 'Hypothetical'], ['Recovery month', tm.recoveryMonth ? `Month ${tm.recoveryMonth}` : tm.depletionMonth ? 'Not within horizon' : '—', 'Hypothetical'], ['Extra savings needed to avoid depletion', inr(tm.extraSavingsNeeded), 'Hypothetical'], ['Total interest in this scenario', inr(tm.totalInterest), 'Hypothetical'], ...(c.loan.structure === 'bullet' || c.loan.structure === 'interest_only' ? [['Maturity payment', inr(tm.finalPayment), 'Calculated'] as [string, string, 'Calculated']] : [])], notes: ['Simulation of a hypothetical event, not a prediction.', ...(tm.rateChange ? [tm.rateChange.note] : [])] },
      { title: 'Protected financial priorities (Life Priority Lock)', rows: s.locks.length ? s.locks.map(l => [LOCK_LABELS[l.id], `${l.amount ? inr(l.amount) + ' · ' : ''}${LOCK_ENFORCEMENT[l.id]}`, 'User-provided']) : [['None set', '—', 'User-provided']], notes: alts.possibleDoubleCount ? [`Protected items exceed the stated expenses; ${inr(alts.effectiveExpenses)} was used to avoid under-counting.`] : [] },
      { title: 'Alternative solutions', rows: alts.alternatives.map(x => [x.title, `${x.feasible ? 'Feasible' : 'Not feasible'}${x.fundingGap > 0 ? ` · funding gap ${inr(x.fundingGap)} (partially funded)` : ''}${x.maturityPayment ? ` · ${inr(x.maturityPayment)} due at maturity` : ''} · EMI ${inr(x.payment)} · total ${inr(x.totalRepayment + x.downPayment)}${x.requiresLenderApproval ? ' · needs lender approval' : ''}${x.violations.length ? ` · ${x.violations.join('; ')}` : ''}`, 'Calculated']), notes: alts.anyFeasible ? ['The lowest EMI is not labelled best: longer tenures usually cost more interest.'] : ['No alternative satisfies all protected conditions.'] },
      { title: 'Potential interest savings', rows: [['Extra monthly principal', prepay ? inr(prepay.extraMonthly) : 'n/a', 'Calculated'], ['Interest saved', prepay ? inr(prepay.interestSaved) : 'n/a', 'Estimated'], ['Months saved', prepay ? String(prepay.monthsSaved) : 'n/a', 'Estimated']] },
      ...(offers ? [{ title: 'Offer comparison', rows: offers.map(o => [o.offer.name, `${o.offer.rate}% ${o.offer.rateKind} · total ${inr(o.totalRepayment)}${o.lowestTotalCost ? ' · lowest total cost' : ''}${o.offer.sourceUrl ? ` · ${o.offer.sourceUrl}` : ''}${o.offer.asOf ? ` · as of ${o.offer.asOf}` : ''}`, 'Unverified'] as [string, string, 'Unverified']) }] : []),
    ],
    limitations: ['Figures are calculated by Lendora’s deterministic engine from the values shown; they are estimates, not lender quotes.', 'No live bank or government-scheme data is connected; rates come only from you or your documents and are unverified.', 'Not financial advice. Loan approval, savings and financial safety are not guaranteed.'],
  }
}

/** Document analysis tool (Loan Promise vs Reality). */
export function analyzeDocuments(docs: DocInput[], confirmed?: Record<string, Partial<Record<TermKey, number>>>) {
  const steps: Step[] = []
  const t0 = performance.now()
  const r = compareDocuments(docs, confirmed)
  steps.push({ tool: 'analyze_loan_document', label: TOOL_LABEL.analyze_loan_document, status: 'done', ms: Math.round((performance.now() - t0) * 10) / 10, detail: `${docs.length} document(s)` })
  steps.push({ tool: 'verify_loan_terms', label: 'Comparing promised and actual terms', status: 'done', ms: 0, detail: `${r.discrepancies.length} potential discrepancy(ies)` })
  return { ...r, steps }
}

