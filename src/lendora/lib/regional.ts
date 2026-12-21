import type {AgentState,FieldKey,Lang,PipelineResult} from './agent.ts'
import {inr} from './finance.ts'

const phrases = {
  gu:['કૃપા કરીને જણાવો','માહિતી તપાસીને હા કહો','લોનની રકમ','વાર્ષિક વ્યાજ દર','મહિના','માસિક આવક','માસિક ખર્ચ','હાલનો હપ્તો','બચત','લઘુતમ માસિક બચત','પ્રક્રિયા ફી','સ્થગિત મહિના','કુલ વ્યાજ','કુલ ચુકવણી','માસિક બાકી','છેલ્લો હપ્તો','અંદાજ','ધારેલું'],
  mr:['कृपया सांगा','तपासून होय म्हणा','कर्जाची रक्कम','वार्षिक व्याजदर','महिने','मासिक उत्पन्न','मासिक खर्च','सध्याचा हप्ता','बचत','किमान मासिक बचत','प्रक्रिया शुल्क','स्थगितीचे महिने','एकूण व्याज','एकूण परतफेड','मासिक शिल्लक','शेवटचा हप्ता','अंदाज','गृहीत'],
  ta:['தயவுசெய்து கூறுங்கள்','சரிபார்த்து ஆம் எனச் சொல்லுங்கள்','கடன் தொகை','ஆண்டு வட்டி','மாதங்கள்','மாத வருமானம்','மாத செலவு','தற்போதைய தவணை','சேமிப்பு','குறைந்தபட்ச மாத சேமிப்பு','செயலாக்கக் கட்டணம்','ஒத்திவைப்பு மாதங்கள்','மொத்த வட்டி','மொத்த திருப்பிச் செலுத்தல்','மாத மீதி','கடைசி தவணை','மதிப்பீடு','அனுமானம்'],
  te:['దయచేసి చెప్పండి','పరిశీలించి అవును అనండి','రుణ మొత్తం','వార్షిక వడ్డీ','నెలలు','నెలవారీ ఆదాయం','నెలవారీ ఖర్చు','ప్రస్తుత వాయిదా','పొదుపు','కనీస నెలవారీ పొదుపు','ప్రాసెసింగ్ రుసుము','వాయిదా నెలలు','మొత్తం వడ్డీ','మొత్తం చెల్లింపు','నెలవారీ మిగులు','చివరి వాయిదా','అంచనా','ఊహించినది'],
  bn:['দয়া করে জানান','যাচাই করে হ্যাঁ বলুন','ঋণের পরিমাণ','বার্ষিক সুদ','মাস','মাসিক আয়','মাসিক খরচ','বর্তমান কিস্তি','সঞ্চয়','ন্যূনতম মাসিক সঞ্চয়','প্রক্রিয়াকরণ ফি','স্থগিত মাস','মোট সুদ','মোট পরিশোধ','মাসিক অবশিষ্ট','শেষ কিস্তি','আনুমানিক','ধরা হয়েছে']
}
const labels = (lang:Lang)=>phrases[lang as keyof typeof phrases]
const fields:FieldKey[]=['amount','rate','tenure','income','expenses','existingEmi','savings','minBuffer','processingFee','moratorium']
export function regionalPrompt(lang:Lang,keys:FieldKey[],state?:AgentState){
  const p=labels(lang)
  if(!p)return null
  return [p[state?1:0],...keys.map(k=>{
    const label=p[2+fields.indexOf(k)], f=state?.f[k]
    if(!f)return label
    const v=k==='rate'?f.value+'%':k==='tenure'||k==='moratorium'?f.value:inr(f.value,2)
    return label+' '+v+(f.source==='Assumed'?' ('+p[17]+')':'')
  })].join(', ')
}
export function regionalResult(lang:Lang,r:PipelineResult){
  const p=labels(lang)
  if(!p)return null
  const a=r.analysis
  return [p[16], 'EMI '+inr(a.regularPayment,2),p[4]+' '+a.months,p[15]+' '+inr(a.finalPayment,2),
    p[12]+' '+inr(a.totalInterest,2),p[13]+' '+inr(a.totalRepayment,2),p[14]+' '+inr(r.outcome.residual,2)].join('. ')
}
