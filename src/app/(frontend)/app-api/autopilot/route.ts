import { ok, fail, str } from '@/lib/api'
import { guard, dedupe, remember, readJson, TooLarge, tooLarge } from '@/lib/autopilot-server'
import { evonEnabled, evon, redact, gnaniMessage, PENDING } from '@/lib/gnani'
import { runTurn, sanitizeState, sanitizeOffers, LANGS, TEMPLATE_LANGS, FIELD_KEYS, validField, type Lang, type TurnInput, type Parsed, type FieldKey } from '@/lendora/lib/agent'
import { LOAN_TYPES, SCENARIO_LABELS, STRUCTURE_LABEL, LOCK_LABELS, type LoanType, type ScenarioId, type Structure, type Lock } from '@/lendora/lib/engine'

const ACTIONS = ['message', 'confirm', 'reset', 'scenario', 'offers'] as const

// Tool schema exposed to Gnani Evon. Evon only extracts values; Lendora validates and calculates.
const EXTRACT_TOOL = {
  type: 'function',
  function: {
    name: 'get_loan_requirements',
    description: 'Extract loan requirements the user explicitly stated. Never guess or invent values; omit anything not stated.',
    parameters: {
      type: 'object',
      properties: {
        ...Object.fromEntries(FIELD_KEYS.map(k => [k, { type: 'number', description: k === 'tenure' || k === 'moratorium' ? 'months' : k === 'rate' ? 'annual %' : 'INR per month or total, as stated' }])),
        loanType: { type: 'string', enum: Object.keys(LOAN_TYPES) },
        locks: { type: 'array', items: { type: 'string', enum: Object.keys(LOCK_LABELS) }, description: 'Expenses or conditions the user said must not be reduced' },
      },
    },
  },
}

export async function POST(req: Request) {
  const g = await guard(req, 'autopilot', 120); if ('error' in g) return g.error
  let b: Record<string, unknown>
  try { b = await readJson(req) } catch (e) { if (e instanceof TooLarge) return tooLarge(); throw e }
  const d = dedupe(g.who, b.requestId); if (d.hit) return ok(d.hit)
  const action = ACTIONS.includes(b.action as (typeof ACTIONS)[number]) ? (b.action as TurnInput['action']) : 'message'
  const text = str(b.text, 2000)
  if (action === 'message' && !text) return fail(400, 'Please type or say something.')
  const edits: Partial<Record<FieldKey, number>> = {}
  if (b.edits && typeof b.edits === 'object') for (const k of FIELD_KEYS) { const v = (b.edits as Record<string, unknown>)[k]; if (v !== undefined) { if (!validField(k, v)) return fail(400, `Invalid value for ${k}.`, { [k]: 'Out of range' }); edits[k] = v } }
  const input: TurnInput = {
    action, text: text || undefined, edits,
    lang: typeof b.lang === 'string' && Object.hasOwn(LANGS, b.lang) ? (b.lang as Lang) : undefined,
    scenario: typeof b.scenario === 'string' && Object.hasOwn(SCENARIO_LABELS, b.scenario) ? (b.scenario as ScenarioId) : undefined,
    loanType: typeof b.loanType === 'string' && Object.hasOwn(LOAN_TYPES, b.loanType) ? (b.loanType as LoanType) : undefined,
    structure: typeof b.structure === 'string' && Object.hasOwn(STRUCTURE_LABEL, b.structure) ? (b.structure as Structure) : undefined,
    locks: Array.isArray(b.locks) ? (b.locks as Lock[]) : undefined,
    offers: action === 'offers' ? sanitizeOffers(b.offers) : undefined,
    rateType: b.rateType === 'fixed' || b.rateType === 'floating' ? b.rateType : undefined,
  }
  const prev = sanitizeState(b.state)
  let r = runTurn(prev, input)
  const ai: { used: string[]; note?: string } = { used: [] }

  // Fallback extraction through Gnani Evon tool calling, only when deterministic parsing found nothing.
  if (r.needsAI && text) {
    if (!evonEnabled()) ai.note = PENDING
    else try {
      const j = await evon(g, [{ role: 'system', content: 'You extract loan requirements for an Indian loan-planning tool. Call the tool with only values the user explicitly stated.' }, { role: 'user', content: redact(text) }], { tools: [EXTRACT_TOOL], tool_choice: { type: 'function', function: { name: 'get_loan_requirements' } } })
      if (j.choices?.[0]?.message?.tool_calls?.[0]?.function?.name !== 'get_loan_requirements') throw new Error('invalid-tool')
      const args = JSON.parse(j.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments ?? '{}') as Record<string, unknown>
      const extracted: Parsed = { values: {}, locks: [], yes: false, no: false, lang: null, hits: 0, ambiguous: [] }
      for (const k of FIELD_KEYS) if (validField(k, args[k])) { extracted.values[k] = args[k] as number; extracted.hits++ }
      if (typeof args.loanType === 'string' && Object.hasOwn(LOAN_TYPES, args.loanType)) extracted.loanType = args.loanType as LoanType
      if (Array.isArray(args.locks)) extracted.locks = args.locks.filter((x): x is Lock['id'] => typeof x === 'string' && Object.hasOwn(LOCK_LABELS, x)).map(id => ({ id }))
      if (extracted.hits || extracted.loanType || extracted.locks.length) { r = runTurn(prev, { ...input, extracted }); ai.used.push('Gnani Evon (extraction)') }
    } catch (e) { ai.note = gnaniMessage(e) }
  }

  // Explanations: templated for en/hi/Hinglish. Other languages are translated by Evon, with a number check.
  let reply = r.reply
  if (!TEMPLATE_LANGS.includes(r.state.lang)) {
    if (!evonEnabled()) ai.note = `${PENDING} — reply shown in English.`
    else try {
      const j = await evon(g, [{ role: 'system', content: `Translate the message into simple ${LANGS[r.state.lang].label} for a person with limited financial knowledge. Keep every number, ₹ amount, % and month count exactly as written. Output only the translation.` }, { role: 'user', content: reply }])
      const out = j.choices?.[0]?.message?.content?.trim() ?? ''
      const digits = (s: string) => (s.match(/\d[\d,.]*/g) ?? []).map(x => x.replace(/[,.]$/, '')).join('|')
      if (out && digits(out) === digits(reply)) { reply = out; ai.used.push('Gnani Evon (translation)') }
      else ai.note = 'Translation changed a number, so the English reply is shown instead.'
    } catch (e) { ai.note = `${gnaniMessage(e)} Reply shown in English.` }
  }
  const res = { ...r, reply, ai, at: Date.now() }
  remember(d.key, res)
  return ok(res)
}
