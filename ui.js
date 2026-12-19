// The web face of the bot: a WhatsApp-shaped chat so anyone can try the bot
// without a phone number. The same engine answers on WhatsApp through the
// webhook in worker.js.

const CSS = `
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;font-family:'Segoe UI',Tahoma,'Noto Kufi Arabic','Noto Sans Arabic',system-ui,sans-serif;background:#0b141a;color:#111}
.app{max-width:480px;margin:0 auto;height:100dvh;display:flex;flex-direction:column;background:#efeae2;position:relative;overflow:hidden}
.app::before{content:'';position:absolute;inset:0;background-image:radial-gradient(#00000008 1px,transparent 1px);background-size:18px 18px;pointer-events:none}
header{background:#075e54;color:#fff;padding:10px 12px;display:flex;align-items:center;gap:10px;z-index:2;box-shadow:0 1px 3px #0003}
.avatar{width:38px;height:38px;border-radius:50%;background:#25d366;display:grid;place-items:center;font-weight:700;font-size:19px;color:#053b31}
.who{flex:1;min-width:0}
.who b{display:block;font-size:15px;font-weight:600;line-height:1.2}
.who span{display:block;font-size:11px;opacity:.85}
.lang{border:1px solid #ffffff66;background:transparent;color:#fff;border-radius:14px;padding:4px 9px;font-size:12px;cursor:pointer}
.lang:hover{background:#ffffff1a}
#chat{flex:1;overflow-y:auto;padding:14px 10px 6px;display:flex;flex-direction:column;gap:8px;z-index:1}
.day{align-self:center;background:#ffffffcc;color:#54656f;font-size:11px;padding:3px 10px;border-radius:8px;box-shadow:0 1px 1px #0001}
.msg{max-width:85%;padding:7px 9px 6px;border-radius:9px;font-size:14.5px;line-height:1.45;box-shadow:0 1px 1px #0002;white-space:pre-wrap;word-break:break-word;position:relative}
.in{background:#fff;align-self:flex-start;border-top-left-radius:2px}
.out{background:#d9fdd3;align-self:flex-end;border-top-right-radius:2px}
.meta{display:block;font-size:10px;color:#667781;text-align:end;margin-top:3px}
.typing{align-self:flex-start;background:#fff;border-radius:9px;padding:10px 12px;display:flex;gap:4px}
.typing i{width:6px;height:6px;background:#9aa5ab;border-radius:50%;animation:b 1.1s infinite}
.typing i:nth-child(2){animation-delay:.15s}.typing i:nth-child(3){animation-delay:.3s}
@keyframes b{0%,60%,100%{opacity:.3;transform:translateY(0)}30%{opacity:1;transform:translateY(-3px)}}
.card{background:#fff;align-self:flex-start;border-radius:10px;border-top-left-radius:2px;padding:11px 12px;max-width:92%;box-shadow:0 1px 2px #0002;font-size:13.5px}
.card h3{margin:0 0 2px;font-size:14.5px;text-align:start}
.card .sub{color:#667781;font-size:11.5px;margin-bottom:8px}
.row{display:flex;justify-content:space-between;gap:10px;padding:3px 0;border-bottom:1px dashed #00000012}
.row:last-of-type{border:0}
.row b{font-variant-numeric:tabular-nums}
.big{margin:9px 0 2px;background:#e7f8e4;border-radius:8px;padding:8px 10px;text-align:center}
.big span{display:block;font-size:11px;color:#3b6b3b}
.big b{font-size:19px;color:#0a5c2c;font-variant-numeric:tabular-nums}
.btn{display:block;text-align:center;margin-top:9px;background:#25d366;color:#04361f;text-decoration:none;font-weight:700;padding:9px;border-radius:8px;font-size:13.5px}
.btn:hover{background:#1fbe5b}
.note{font-size:10.5px;color:#667781;margin-top:8px;line-height:1.4}
.chips{display:flex;gap:6px;overflow-x:auto;padding:6px 8px;background:#efeae2;z-index:2;scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chips button{flex:0 0 auto;background:#fff;border:1px solid #d1d7db;color:#0b5d4b;border-radius:14px;padding:6px 10px;font-size:12px;cursor:pointer;font-family:inherit}
.chips button:hover{background:#f3fbf6}
footer{display:flex;gap:7px;padding:7px 8px 10px;background:#f0f2f5;z-index:2;align-items:flex-end}
footer textarea{flex:1;resize:none;border:0;border-radius:20px;padding:10px 13px;font-family:inherit;font-size:14px;max-height:96px;line-height:1.35;outline:none}
footer button{width:42px;height:42px;border-radius:50%;border:0;background:#25d366;color:#fff;font-size:18px;cursor:pointer;flex:0 0 auto}
footer button:disabled{opacity:.5;cursor:default}
.banner{background:#fff8e1;color:#6b5b00;font-size:11px;padding:6px 12px;z-index:2;text-align:center;line-height:1.35}
`;

const CLIENT = String.raw`
var L = {
  ar: {name:'جسر', sub:'مساعد الدراسة في أمريكا · بيانات GradBuddy', ph:'اكتب سؤالك…', send:'إرسال',
       chips:['عايز أدرس علوم حاسب في جامعة مينيسوتا، دخل أهلي ٤٨ ألف دولار','How much does NYU computer science cost for a family earning $40,000?','إيه شروط الفيزا؟'],
       banner:'نسخة ويب من بوت واتساب — نفس المحرك بيشتغل على رقم واتساب حقيقي عبر webhook',
       cost:'التكلفة السنوية', grants:'منح ومساعدات مقدّرة', borrow:'المطلوب تمويله', monthly:'القسط المقترح', min:'الحد الأدنى', free:'تسديد كامل', salary:'أول راتب متوقع', open:'افتح الخطة على GradBuddy', note:'أرقام تقديرية من GradBuddy، مش عرض رسمي.', lang:'EN'},
  en: {name:'Jisr', sub:'US study cost assistant · GradBuddy data', ph:'Type your question…', send:'Send',
       chips:['Computer science at University of Minnesota, family income $48,000','How much does NYU computer science cost for a family earning $40,000?','What are the visa requirements?'],
       banner:'Web version of the WhatsApp bot — the same engine answers on a real WhatsApp number via the webhook',
       cost:'Yearly cost', grants:'Estimated grants', borrow:'You would borrow', monthly:'Suggested payment', min:'Minimum', free:'Debt-free by', salary:'First-year salary', open:'Open the plan on GradBuddy', note:'Estimates from GradBuddy, not an official offer.', lang:'ع'}
};
var state = {college:null, major:null, majorTarget:null, income:null, degree:'bachelors', state:null, options:null};
var lang = 'ar';
var chat = document.getElementById('chat');
var input = document.getElementById('input');
var sendBtn = document.getElementById('send');
var chips = document.getElementById('chips');

function t(k){ return L[lang][k]; }
function now(){ var d=new Date(); return d.getHours().toString().padStart(2,'0')+':'+d.getMinutes().toString().padStart(2,'0'); }
function scroll(){ chat.scrollTop = chat.scrollHeight; }
function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]; }); }
function money(n){ return '$' + Math.round(Number(n)||0).toLocaleString('en-US'); }

function bubble(text, mine){
  var d = document.createElement('div');
  d.className = 'msg ' + (mine ? 'out' : 'in');
  d.textContent = text;
  var m = document.createElement('span'); m.className='meta'; m.textContent = now() + (mine ? ' ✓✓' : '');
  d.appendChild(m);
  chat.appendChild(d); scroll();
}

function planCard(p){
  var d = document.createElement('div'); d.className='card';
  var rows = [
    [t('cost'), money(p.yearlyCost)],
    [t('grants'), money(p.grants)],
    [t('monthly'), money(p.monthly) + ' / ' + (lang==='ar'?'شهر':'mo')],
    [t('min'), money(p.minMonthly) + ' / ' + (lang==='ar'?'شهر':'mo')],
    [t('free'), String(p.debtFreeYear)],
    [t('salary'), money(p.startingIncome) + ' / ' + (lang==='ar'?'سنة':'yr')]
  ];
  var html = '<h3>' + esc(p.college) + '</h3><div class="sub">' + esc(p.major) + ' · ' + p.years + ' ' + (lang==='ar'?'سنين':'years') + (p.income ? ' · ' + (lang==='ar'?'دخل الأسرة ':'family income ') + '<span dir="ltr">' + money(p.income) + '</span>' : '') + '</div>';
  html += '<div class="big"><span>' + t('borrow') + '</span><b>' + money(p.borrowed) + '</b></div>';
  rows.forEach(function(r){ html += '<div class="row"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; });
  if (p.link) html += '<a class="btn" target="_blank" rel="noopener" href="' + esc(p.link) + '">' + t('open') + '</a>';
  html += '<div class="note">' + t('note') + '</div>';
  d.innerHTML = html;
  chat.appendChild(d); scroll();
}

function chipsFor(list){
  chips.innerHTML = '';
  list.forEach(function(o){
    var b = document.createElement('button');
    b.textContent = o.label;
    b.onclick = function(){ chips.innerHTML=''; send(o.value); };
    chips.appendChild(b);
  });
}

function showTyping(){
  var d = document.createElement('div'); d.className='typing'; d.id='typing';
  d.innerHTML = '<i></i><i></i><i></i>';
  chat.appendChild(d); scroll();
}
function hideTyping(){ var e = document.getElementById('typing'); if (e) e.remove(); }

function send(text){
  text = (text || input.value || '').trim();
  if (!text) return;
  bubble(text, true);
  input.value = ''; input.style.height='auto';
  sendBtn.disabled = true;
  showTyping();
  fetch('/api/chat', {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({message:text, state:state, lang:lang})})
    .then(function(r){ return r.json(); })
    .then(function(data){
      hideTyping();
      if (data.state) state = data.state;
      if (data.plan) planCard(data.plan);
      else bubble(data.reply || '…', false);
      if (data.options && data.options.length) chipsFor(data.options);
      else setDefaultChips();
    })
    .catch(function(){ hideTyping(); bubble(lang==='ar' ? 'النت وصلح مش تمام. جرّب تاني.' : 'Network hiccup. Try again.', false); })
    .finally(function(){ sendBtn.disabled = false; input.focus(); });
}

function setDefaultChips(){
  chipsFor(t('chips').map(function(c){ return {label:c.length>42?c.slice(0,40)+'…':c, value:c}; }));
}

function applyLang(){
  document.documentElement.lang = lang;
  document.documentElement.dir = lang==='ar' ? 'rtl' : 'ltr';
  document.getElementById('name').textContent = t('name');
  document.getElementById('sub').textContent = t('sub');
  document.getElementById('banner').textContent = t('banner');
  document.getElementById('langBtn').textContent = t('lang');
  input.placeholder = t('ph');
  sendBtn.setAttribute('aria-label', t('send'));
  setDefaultChips();
}

document.getElementById('langBtn').onclick = function(){ lang = lang==='ar' ? 'en' : 'ar'; applyLang(); };
sendBtn.onclick = function(){ send(); };
input.addEventListener('keydown', function(e){ if (e.key==='Enter' && !e.shiftKey){ e.preventDefault(); send(); } });
input.addEventListener('input', function(){ input.style.height='auto'; input.style.height = Math.min(input.scrollHeight,96)+'px'; });

applyLang();
fetch('/api/hello').then(function(r){return r.json();}).then(function(d){ if (d && d.greeting) bubble(d.greeting, false); });
`;

export function page() {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>جسر · Jisr — مساعد الدراسة في أمريكا</title>
<meta name="description" content="Jisr is a WhatsApp assistant for Arab students planning to study in the US: it turns a question in Arabic or English into a real loan plan from the GradBuddy Plan API.">
<style>${CSS}</style>
</head>
<body>
<div class="app">
  <header>
    <div class="avatar">ج</div>
    <div class="who"><b id="name">جسر</b><span id="sub"></span></div>
    <button class="lang" id="langBtn">EN</button>
  </header>
  <div class="banner" id="banner"></div>
  <div id="chat">
    <div class="day">GradBuddy Plan API · Jisr</div>
  </div>
  <div class="chips" id="chips"></div>
  <footer>
    <textarea id="input" rows="1" placeholder="اكتب سؤالك…"></textarea>
    <button id="send" aria-label="send">➤</button>
  </footer>
</div>
<script>${CLIENT}</script>
</body>
</html>`;
}
