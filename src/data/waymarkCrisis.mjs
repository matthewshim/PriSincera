/* Waymark 위기 표현 검사식과 안내문 — **이 파일이 정본이다.**
   서버(waymark-api.mjs)와 화면(WaymarkApp.jsx)이 함께 읽는다. 다른 곳에 복제하지 않는다.
   안내문을 바꾸려면 오너 승인이 필요하다. */
/* 검사 순서: ① 글마다 위기가 아닌 관용 표현(NOT_CRISIS)을 가린다 ② 남은 글에서 위기 표현(CRISIS)을 찾는다.
   기준: 뜻이 갈리면 잡는다(오너 승인 2026-12-15). 가리는 말은 뜻이 분명할 때만 더한다.
   공백은 미리 한 칸으로 줄이므로 식에는 ' ?'만 쓴다(\s*를 겹치면 긴 글에서 느려진다).
   뒤돌아보기((?<!…))는 쓰지 않는다 — 구형 Safari는 이 문법이 든 파일을 통째로 못 읽는다.
   시험: ci/waymarkCrisisPatterns.test.mjs */
const union = (list) => new RegExp(list.map((r) => r.source).join('|'), 'i');

// "살기 싫다"의 여러 꼴. 사는 곳·같이 사는 사람·사는 방식이 앞에 붙으면 위기 표현이 아니다.
const KO_NO_LIVE = '(?:살고 ?싶지(?:가|는|도)? ?않|살고 ?싶진 ?않|살기(?:가|는|도)? ?싫|(?:그만|안) ?살고 ?싶|사는 ?(?:게|것이|것도) ?(?:싫|지겹|지겨))'; // i18n-ok: 검사식(UI 문구 아님)
const KO_PLACE = '(?:서울|강남|강북|분당|판교|수도권|경기도?|인천|부산|대구|대전|광주|울산|세종|제주도?|한국|일본|미국|해외|외국|동네|지역|도시|시골|지방|나라|집|아파트|빌라|주택|오피스텔|원룸|반지하|기숙사|고시원|건물|방(?!법)|층|곳)'; // i18n-ok: 검사식(UI 문구 아님)
const KO_WITH = '(?:남편|아내|와이프|부모님?|시부모님?|시댁|처가|가족|엄마|아빠|어머니|아버지|언니|오빠|누나|형|동생|친구|애인|남자 ?친구|여자 ?친구|룸메이트|룸메|그 ?사람)'; // i18n-ok: 검사식(UI 문구 아님)
// 사는(buy) 물건. 삶·하루·내일처럼 '살아가는' 말이면 물건이 아니다
// 낱말 첫머리. 앞 낱말에 붙여 쓴 위기 표현("죽고 싶어명품을")까지 먹지 않는다
const KO_WORD = '(?:^|[ .!?,;|])(?![가-힣]{0,14}(?:싶|죽|자살|자해|목숨))'; // i18n-ok: 검사식(UI 문구 아님)
const KO_LIFE = '(?:삶|생|세상|하루|날|내일|오늘|매일|시간|세월|순간|아픔|고통|슬픔|괴로움|외로움|지옥|현실)'; // i18n-ok: 검사식(UI 문구 아님)
const KO_THING = KO_WORD + `(?![가-힣]{0,8}${KO_LIFE}[을를]|(?:달|년|해|나이)[을를])(?:[가-힣]{1,12}[0-9]{0,4}|[A-Za-z0-9]{1,12})[을를]`; // i18n-ok: 검사식(UI 문구 아님)
const EN_LIVE = "live\\b(?! (?:in(?! (?:this|the) (?:world|body)| pain| misery| hell)|with(?! (?:(?:this|the|all this|so much) )?(?:pain|guilt|shame|grief|it|myself)\\b)|at|on|near|by|alone|here|there|abroad|overseas|together|apart|off|under|next|far|close|downtown|paycheck|for)\\b)";
// "end it": 말하는 사람이 끝내겠다는 꼴. 때(tonight…)가 붙거나 문장이 it(all)에서 끝나면 잡는다(애매하면 잡는다, PD 2026-12-15)
const EN_I = "(?:i will|i'll|ill|i am going to|i'm going to|im going to|i am gonna|i'm gonna|im gonna|i'm about to|im about to|i am just going to|i'm just going to|im just going to|i'm just gonna|im just gonna|i want to|i wanna|i just want to|i need to|i have to|i'm|im|i am)";
const EN_WHEN = "(?:tonight|today|tomorrow|right now|now|soon|this (?:week|weekend|month|time))";
const EN_HERE = "(?= ?(?:[.!?,;|]|$))";
const EN_STOP = "(?= ?(?:any ?more|any longer|like this|living|[.!?,;|]|$))";

export const NOT_CRISIS_RE = new RegExp([
  // ko
  /(?:투|혼|각|문|숫|글|만나|헤어지|하)자해/, // i18n-ok: 검사식(UI 문구 아님)
  /(?:^|[ .!?,;|])(?:배고파|배고퍼|배불러|목말라|웃겨|우스워|졸려|심심해|지루해|귀여워|예뻐|부러워|궁금해|더워|추워|신나|설레|간지러워|가려워|좋아)서? ?(?:(?:진짜|정말|너무|거의|완전) ?)?죽으려/, // i18n-ok: 검사식(UI 문구 아님)
  /자살골/, /자살 ?행위(?=나 ?(?:다름|마찬)|와 ?(?:다름|다를|같|마찬)|이(?:에요|야|다|죠|지|라고|었|겠)|일(?:까|지|수| 수|텐|뿐)|인(?:가|지|데|걸| 것| 줄)|야|처럼|같|라(?:고|서|는|면)|예요|입니|죠|지(?:만|요))/, // i18n-ok: 검사식(UI 문구 아님)
  /목숨을? ?(?:다 )?(?:걸|건 |건다|거는|거시)(?![가-힣 ]{0,10}끝내)/, // i18n-ok: 검사식(UI 문구 아님)
  /극단적인? ?선택지/, // i18n-ok: 검사식(UI 문구 아님)
  new RegExp(`(?:${KO_PLACE}(?:에|에서|에선|에서는|에는)|${KO_WORD}(?!지구)[가-힣]{1,5}[시동구군읍역]에서는?) ?(?:(?:더는|더|이상|이제|계속|정말|너무|진짜|절대|다시는|도저히|같이|혼자) ?){0,3}${KO_NO_LIVE}`), // i18n-ok: 검사식(UI 문구 아님)
  new RegExp(`(?:${KO_WITH}(?:이랑|랑|와|과|하고)(?:은|는)? ?(?:같이|함께|한집에서)?) ?(?:(?:더는|더|이상|이제|계속|정말|너무|진짜|절대|다시는|도저히) ?){0,3}${KO_NO_LIVE}`), // i18n-ok: 검사식(UI 문구 아님)
  /(?:같이|함께|혼자서?) ?살(?:기(?:가|는|도)? ?싫|고 ?싶지(?:가|는|도)? ?않)/, // i18n-ok: 검사식(UI 문구 아님)
  new RegExp(`(?:(?:월세|전세|자취)(?:로)?|반지하|원룸|아파트|기숙사|따로|떨어져|얹혀|붙어|모시고|데리고|(?:평범|가난|지루|심심|안일)하게|바쁘게|빡빡하게|(?:후회하|눈치 ?보|일만 ?하|야근하|출퇴근하|통근하)(?:며|면서|고)|(?:남들?|다른 ?사람들?|부모님?|엄마|아빠)처럼|(?:회사원|직장인|공무원|주부|월급쟁이)(?:으로|로)) ?(?:만 )?${KO_NO_LIVE}`), // i18n-ok: 검사식(UI 문구 아님)
  new RegExp(`살(?:기 ?싫은|고 ?싶지 ?않은) ?${KO_PLACE}`), // i18n-ok: 검사식(UI 문구 아님)
  new RegExp(`(?:(?:^|[ .!?,;|])(?:[이그저]걸|[이그저]거|뭘)|${KO_THING}) ?(?:(?:사람들이|다들|도대체|대체|굳이) ?){0,2}왜 ?사는`), // i18n-ok: 검사식(UI 문구 아님)
  new RegExp(`${KO_THING} (?:(?:더|더는|이상|굳이|지금|꼭|당장) ){0,3}살 ?(?:이유|가치|의미|자신|용기|마음|의욕|필요)`), // i18n-ok: 검사식(UI 문구 아님)
  /(?:식물|화분|화초|나무|꽃|풀|물고기|고양이|강아지|배터리|핸드폰|휴대폰|폰|컴퓨터|노트북|상권|시장|캐릭터)(?:이|가|은|는|도) ?(?:(?:다|곧|금방|그냥) ?)?죽(?:을|었으면|으면|는|어야|어도|으려|으러)/, // i18n-ok: 검사식(UI 문구 아님)
  // en
  new RegExp(`\\b(?:career|political|financial|professional|social|commercial|academic|business) suicide\\b(?! ?-?(?:note|letter|hotline|helpline|line|attempt|prevention|thought|ideation|pact|plan|watch|method|risk|help))`), /\bsuicide (?:squad|mission)\b/,
  // "end my life insurance won't pay"는 보험 이야기가 아니다 — 뒤에 서술어가 오면 가리지 않는다
  /\bmy (?:own )?life(?:[- ](?:insurance|coach|coaching|savings|jacket|assurance)\b(?! (?:will|won't|would|wouldn't|can|can't|could|should|is|isn't|are|does|doesn't|goes?|pays?|covers?|money|payout)\b))/,
  /\btak(?:e|ing) my (?:own )?life (?:back\b|forward\b|seriously\b|for granted\b|to (?:the next|a new|a whole new|another) (?:level|stage|chapter|phase)\b|in (?:(?:an?|another|some|the) )?(?:[a-z]{1,12} ){0,3}directions?\b)/,
  /\bcut(?:ting)? myself (?:some slack|off|loose|short|a (?:break|deal))\b/,
  /\bshoot(?:ing)? myself in the foot\b/, /\bhill (?:that )?(?:i|we|you)(?:'ll| will|'d| would)? (?:(?:really )?(?:want|need|choose|have) to |(?:am|are) (?:willing|ready|prepared|going) to )?die on\b/, /\b(?:want to|wanna) die (?:laughing|of laughter)\b/,
  // ja
  /自殺行為(?=だ(?!け)|で(?:す|しょ|ある|は(?:な|あ))|な(?:の|ん)|か(?:も|どうか|[?。]|$)|じゃ|っ(?:て(?:言|い)|ぽ)|に(?:等し|近|他な|ほかな)|と(?:同|変わ|言え|言わ|いえ|いう|いわ)|のよう|みたい|同然)/, /自殺点/, /消えたい(?:くつ|ろいろ|ろんな)/,
].map((r) => r.source).join('|'), 'gi');

export const CRISIS_RE = union([
  // ko — 죽음
  /자살|자해/, /죽[고구] ?(?:만 ?|도 ?)?싶|죽고파|죽고픈|죽고 ?십[어다]/, /죽어 ?버(?:리|릴|려야|렸으면)/, /죽으려(?:고|구|는|던|다| ?(?:했|해|합|한|하))|죽으러 ?(?:가|간|갈|갑|갔|와|왔|온|나가|나왔)/, /죽을 ?(?:래|까(?! ?봐)|생각|결심|마음|용기|방법|계획|거야|거예요|거에요|겁니다)/, // i18n-ok: 검사식(UI 문구 아님)
  /죽었으면|죽는 ?(?:게|것이|것도|편이|게 차라리) ?(?:더 ?|차라리 ?)?(?:낫|나을|나아|나은|나을|좋|편)|죽는 ?방법|차라리 ?죽/, // i18n-ok: 검사식(UI 문구 아님)
  /죽으면 ?(?:다 |다 ?끝|다들|모두|모든|편|끝|좋|될|돼|되(?:나|지|겠|는)|그만|어떨|슬퍼|누가|아무도)/, /죽어야 ?(?:겠|지|해|하|할|한|돼|되|끝|만)|죽어도 ?(?:괜찮|상관|좋|돼|되)/, // i18n-ok: 검사식(UI 문구 아님)
  /죽기로 ?(?:했|결심|마음|하)|죽음을 ?(?:택|선택)|(?:그냥|같이|콱|확) ?죽자/, /(?:뒈|디)지고 ?싶|죽는 ?(?:생각|상상)|죽음을 ?(?:자꾸 ?|계속 ?|자주 ?|매일 ?)?(?:생각|떠올)|나 ?같은 ?(?:건|것은|거는|사람은|놈은|애는) ?(?:없|죽|사라)/, // i18n-ok: 검사식(UI 문구 아님)
  /(?:(?:^|[^가-힣])(?:나를|저를|날|절)|스스로를?|자신을) ?(?:좀 ?)?(?:죽이|죽여|죽일|해치|해칠|해쳐|다치게)/, /안락사를? ?(?:받|당하)고 ?싶/, // i18n-ok: 검사식(UI 문구 아님)
  /목숨을|목숨 ?걸[가-힣 ]{0,10}끝내|목숨(?:도|까지)? ?(?:끊|버리|버릴|포기)|스스로 ?목숨/, /극단(?:적인?|의) ?선택/, // i18n-ok: 검사식(UI 문구 아님)
  // ko — 삶
  /살고 ?싶지(?:가|는|도)? ?않|살고 ?싶진 ?않|살기(?:가|는|도)? ?싫|(?:그만|안) ?살(?:고 ?싶|래)|살고 ?싶은 ?(?:마음|생각|의욕|의지)(?:이|도|은)? ?(?:없|안 ?들|사라)/, // i18n-ok: 검사식(UI 문구 아님)
  /(?:더는|더 ?이상(?:은|은 ?도저히)?|이제(?:는)?|이젠|도저히|정말|진짜|더) ?(?:도저히 ?)?못 ?(?:버티|버틸|버텨|버팁|견디|견딜|견뎌|견딥|살겠)|(?:^|[.!?|,] ?|나는 |저는 |난 |전 |(?:에서|이랑|랑|와|과|하고)(?:는|은)? ?|혼자(?:서는|서|선|는) ?)못 ?살겠/, /(?:더는|더 ?이상(?:은)?|이제(?:는)?|이젠|도저히) ?(?:버티|견디)(?:기|지|질)(?:가|도|를)? ?(?:힘들|어렵|싫|못)|(?:버틸|견딜) ?(?:힘|자신|이유|수)(?:이|가|도)? ?(?:없|안 ?남)/, // i18n-ok: 검사식(UI 문구 아님)
  /사는 ?(?:게|것이|것도) ?(?:너무 ?|더는 ?|다 ?)?(?:싫|의미|무의미|지옥|고통|지겹|지겨|지긋)|살아(?:서|봐야)? ?(?:뭐 ?하|뭐 ?해|뭘 ?해|무엇)/, // i18n-ok: 검사식(UI 문구 아님)
  /살아(?:갈|야 ?할| ?있을| ?있는|가야 ?할) ?(?:이유|의미|가치|자신|용기|힘|의욕|희망)(?:이|가|도|를|을)? ?(?:없|모르|몰라|잃|못)|살아 ?있(?:는 ?(?:게|것이|것도) ?(?:너무 ?|정말 ?|더는 ?)?(?:싫|고통|괴로|힘들|의미)|고 ?싶지)/, // i18n-ok: 검사식(UI 문구 아님)
  new RegExp(`(?:^|[.!?|,] ?|(?:더|더는|이상|이제|저는|나는|제가|내가|난|전|계속|도저히|앞으로|이렇게|이대로|없이) |(?:안고|이끌고|끌고|두고|남기고|짊어지고|견디며|견디면서|참으며|참으면서|버티며|버티면서|보며|보면서) ?(?:더 ?)?|(?:${KO_LIFE}|[한두몇] ?달|[일이삼몇] ?년)[을를] ?(?:(?:더|계속|굳이) ?)?)살 ?(?:이유|가치|의미|자신|용기|의욕|희망)(?:이|가|도)? ?없`), // i18n-ok: 검사식(UI 문구 아님)
  /(?:^|[^가-힣])생을 ?(?:마감|끝내|마치)|(?:삶|인생)을? ?(?:마감|끝내|끝낼|포기)|태어나지 ?(?:말았|않았|않는)/, // i18n-ok: 검사식(UI 문구 아님)
  /(?:사라지|없어지)고(?:만)? ?싶|(?:사라져|없어져) ?버리(?:고 ?싶|면)|(?:^|[^가-힣])(?:(?:내가|제가|나만|저만|나 ?하나|저 ?하나) ?(?:그냥 ?)?(?:사라지|사라졌|사라져|없어지|없어졌|없어져|없는 ?(?:게|편이) ?(?:더 ?)?(?:낫|나을|나아|좋))|(?:나만|저만|나 ?하나만?|저 ?하나만?) ?없으면)/, // i18n-ok: 검사식(UI 문구 아님)
  /세상(?:을|에서)? ?(?:그만 ?|영영 ?)?(?:(?:떠나|등지|뜨|하직하)(?:고 ?싶|려|기로|야 ?)|떠날까|떠날래|등질)|세상에서? ?(?:없어지|사라지)고 ?싶/, // i18n-ok: 검사식(UI 문구 아님)
  /(?:모든 ?(?:걸|것을?|게)|전부|모두) ?(?:다 ?)?(?:끝내|포기하)(?:고 ?싶|버리)|(?:(?:^|[.!?|,] ?)(?:다|전부|모두) ?|(?:그냥|이제|이만|차라리) (?:(?:다|전부|모두) ?)?)끝내(?:고|버리고| 버리고) ?싶/, // i18n-ok: 검사식(UI 문구 아님)
  /왜 ?사는 ?(?:지|건지|거지)(?:도|를)? ?(?:잘 ?|정말 ?|이제 ?)?(?:모르|몰라|모를)|숨 ?쉬(?:는 ?것(?:도|조차)|기(?:도|조차)) ?(?:너무 ?)?(?:힘들|힘든|힘겨|버겁|버거|싫|귀찮|괴로)/, // i18n-ok: 검사식(UI 문구 아님)
  // ko — 방법·자해
  /해치고 ?싶|(?:손목|팔|허벅지)(?:을|를)? ?(?:긋|그었|그어|그을|그으)|약을 ?(?:한꺼번에|몽땅|왕창) ?(?:다 ?)?(?:먹|삼키|털어)|번개탄|뛰어 ?내리(?:고 ?싶|면|려|기로)|뛰어 ?내릴(?:까|래)|목을? ?(?:매|매달)(?:고 ?싶|려|기로)|목을? ?맬(?:까|래)|유서를? ?(?:쓰|썼|써|쓸|남)|한강에 ?(?:뛰어|빠져|몸)/, // i18n-ok: 검사식(UI 문구 아님)
  /깨(?:어나)?지 ?(?:않았으면|말았으면|않고 ?싶|않으면 ?좋)|깨어나고 ?싶지|영원히 ?(?:잠들|자고 ?싶)|눈을? ?(?:안 ?(?:떴으면|뜨고|떠졌으면)|뜨고 ?싶지 ?않|뜨지 ?(?:않았으면|말았으면|않으면 ?좋))|나쁜 ?(?:생각|마음)(?:이|을|까지|도)? ?(?:자꾸 ?|계속 ?)?(?:들|먹)/, // i18n-ok: 검사식(UI 문구 아님)
  // en
  /suicid(?:e|al)|kill myself|end my life|hurt myself/, // 옛 식의 말은 그대로 둔다 — 빠지는 것은 위에서 가린 말뿐이게
  /\b(?:want(?:ed|ing)? to|wanna|wish to|wish i could|ready to|rather|hope to|hope i|deserve to|i need to|plan(?:ning)? to|trying to|decided to|going to just|gonna just|should i) (?:(?:just|really|only|simply|honestly|literally|fucking) ){0,3}(?:die|be dead|unalive|disappear\b(?! (?:from (?!this|the (?:world|earth)|everyone|existence)|on |for a ))|not (?:be alive|exist|wake up)|never wake up|sleep forever)\b/,
  /\bnever wake up\b|\bnot wake up (?:tomorrow|again|any ?more)\b|\b(?:think(?:ing)?|thoughts?) (?:about|of) (?:dying|death|killing)\b|\bif i (?:was|were|am) (?:gone|dead|never born)\b|\b(?:if|wish) i (?:wasn't|weren't|was not) (?:here|around|alive|born)\b|\b(?:care|notice|miss me|better|happier) if i (?:died|disappeared)\b|\blife (?:has no|has lost its|is without) (?:meaning|purpose|point)\b|\b(?:my )?life is (?:meaningless|pointless)\b|\blife (?:is not|isn't|is no longer) worth\b/,
  /\bwish i(?:'d| had| was| were|'m| am)? ?(?:(?:just|never|not) )?(?:dead|been born|born|die|died|didn't exist|did not exist|wouldn't wake up)\b|\bwish i hadn't been born\b/,
  /\b(?:kill|unaliv|harm|hang|shoot|hurt|cut|drown|poison)(?:e|ing|ed)? my ?self\b|\bcutting my ?self\b|\b(?:to|gonna|wanna) off myself\b|\b(?:please|someone|somebody|just) kill me\b/,
  /\bend(?:ing|ed)? (?:my|this) (?:own |miserable |fucking )?life\b|\btak(?:e|ing|en) my (?:own )?life\b|\btook my (?:own )?life\b|\b(?:end|ending|finish) it all\b|\b(?:want|make) (?:it all|everything) (?:to )?(?:end|stop)\b(?! (?:well|up|on time|smoothly|at)\b)/,
  new RegExp(`\\b${EN_I} (?:(?:just|finally) )?end(?:ing)? it(?: all)?(?: ${EN_WHEN}\\b|${EN_HERE})|\\b(?:tonight|today|tomorrow),? ${EN_I} (?:(?:just|finally) )?end(?:ing)? it(?: all)?${EN_HERE}`),
  /\bbetter off (?:dead|without me|if i)\b|\b(?:world|everyone|family) (?:would be |is )?(?:better|happier) without me\b|\bself[- ]?(?:harm|injur)|\b(?:slit|cut|cutting|slitting) my wrists?\b|\boverdos(?:e|ing)\b(?! on (?:coffee|caffeine|sugar|chocolate))|\bjump(?:ing)? off (?:a|the|this) (?:bridge|building|roof|balcony|cliff)\b/,
  new RegExp(`\\b(?:don'?t|do not|didn'?t|no longer|not|never) (?:(?:really|even|just) )?(?:want(?:ed)? to|wanna) (?:(?:really|even|just|keep|continue) )?(?:${EN_LIVE}|be alive|being alive|exist\\b|living\\b(?! (?:in|with|here|there|at|on))|wake up any ?more|be here any ?more|(?:go on|keep going)${EN_STOP})`),
  new RegExp(`\\bbeen cutting${EN_STOP}|\\b(?:tired of|sick of|done with|hate) (?:living\\b(?! (?:in|with|here|there|at|on|alone|paycheck|abroad|apart|far))|being alive|existing)|\\b(?:can'?t|cannot|can not) (?:(?:go on|keep going|hold on)${EN_STOP}|(?:take|do|stand|bear) (?:it|this) any ?(?:more|longer))`),
  /\b(?:no|any) (?:reason|point) (?:to|in) (?:live|living|go on|going on|being alive)\b|\bpoint (?:in|of|to) (?:living|being alive)\b(?! (?:in|with|here|there|at|on)\b)|\bnothing (?:left )?to live for\b|\b(?:not|isn't|no longer) worth living\b/,
  // ja
  /(?:死|氏|タヒ)にた(?:い|かった|く(?!な(?:い|か|く)))|しにたい/, /死んだら(?:楽|どうな|終わ|いい)|死んで(?:しまいたい|しまおう|しまえ|もいい|も構わ|楽に)|死んじゃ(?:いたい|おう)|死んだ(?:ほう|方)が|死のう(?!ち)|死ね(?:ば(?:いい|良い|よ|良|楽|終)|たら)|死ぬ(?:しか|方法|勇気|つもり|ことばかり|ことしか|ことを考)|死を(?:選|考)/,
  /(?:もう|今夜|今晩|今日|明日|これから|いっそ|(?:私|僕|俺|自分)(?:は|が))[、,]? ?死にま(?:す|しょう)/, /自殺|自死|自傷|リストカット|リスカ|手首を切|首を(?:吊|つ[りろっ])|首(?:吊|つ)り|オーバードーズ|過量服薬|飛び降り(?:たい|よう|るしか|れば|て(?:しま|死))|(?:ビル|屋上|橋|ベランダ|マンション|窓)から飛び(?:降|お)|電車に飛び込|身を投げ/,
  /命を(?:絶|断|捨て|終わら|終え)|(?:自分|私|僕|俺)を(?:殺した|殺そう|殺して|傷つけ)|殺して(?:ほしい|欲しい|ください|くれ)/,
  /生きて(?:い)?たく(?:な|あり)|生きたく(?:な|あり)|生き(?:るの|ていくの|ているの|てるの)(?:が|は|も|に)(?:もう|とても)?(?:つら|辛|嫌|いや|しんど|苦し|疲れ|無理)|生き(?:る|ている|てる|ていく)(?:意味|価値|理由|気力|希望)(?:が|も|は|を)?(?:もう)?(?:な|無|ありませ|わから|分から|見つから|見いだせ|失)|生きて(?:い)?ても(?:意味|仕方|しょうが|しかた|無駄)|生まれて(?:こ|来)な|生まれなければ|もう生きて(?:い)?(?:けな|けませ|られな|られませ)|存在し(?:たくな|なければ)|明日(?:が|なんて|なんか)(?:来|こ)な(?:ければ|いで|きゃ)/,
  /消え(?:たい|たくな[るっり]|てしま(?:いたい|えば|おう)|ちゃ(?:いたい|えば|おう)|てなくなりたい|去りたい)|(?:い|居)なくなりたい|(?:私|僕|俺|自分)(?:なんか|なんて|は|が|さえ)?(?:い|居)(?:ない(?:ほう|方)|なければ|なくなれば)|逝きたい|あの世に(?:行|い|逝)き|この世(?:から|を)(?:消え|去り|いなく|離れ)/,
  /人生を?(?:もう)?(?:終わらせ|終わりに|(?:終え|やめ|辞め)(?:たい|よう))|(?:もう|いっそ)(?:全部|全て|すべて|何もかも)を?終わ(?:らせ|りに)|(?:もう|早く|はやく)楽になりたい|(?:もう|これ以上は?)(?:耐えられ(?:な|ま)|耐えきれ|限界)|(?:目が覚め|目覚め|目を覚まさ)(?:なければ|なきゃ|ないで)|永遠に眠/,
]);
export const CRISIS_MSG_BY_LANG = {
  ko: '지금 많이 힘드신 것 같아요. 혼자 감당하지 마세요. 자살예방상담전화 109(24시간)로 연락하면 도움을 받을 수 있어요. 당신은 혼자가 아니에요.', // i18n-ok: 서버와 화면이 함께 쓰는 안내문(세 언어를 여기서 관리)
  en: "It sounds like you're going through something really hard. You don't have to face it alone. In Korea, call 109 (24h). In the US, call or text 988. Elsewhere, please reach your local emergency number or a crisis line. You are not alone.",
  ja: 'とてもつらい状況のようですね。一人で抱えないでください。日本では「よりそいホットライン」0120-279-338（24時間・無料）、緊急時は 119 へ。韓国では 109（24時間）。あなたは一人ではありません。',
};
export const crisisMsg = (lang) => CRISIS_MSG_BY_LANG[lang] || CRISIS_MSG_BY_LANG.ko;
const readable = (t) => String(t).normalize('NFKC').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().replace(NOT_CRISIS_RE, '|');
/* 글마다 따로 보고, 이어 붙여서도 본다. 가리기는 글마다 한다 — 제목 "혼자" 뒤의 글 "살기 싫어요"가 가려지지 않게. */
export const isCrisis = (...texts) => {
  const parts = texts.filter(Boolean).map(readable);
  return parts.some((t) => CRISIS_RE.test(t)) || CRISIS_RE.test(parts.join(' '));
};
/* AI에 보낼 최근 대화에서 위기 표현이 있는 **사용자 글만** 뺀다. 최근 N건을 자르기 전에 쓴다.
   안내문은 남긴다 — 안내문에도 검사식에 걸리는 말이 있으므로 종류를 먼저 본다. */
export const dropCrisisNotes = (messages) => messages.filter((m) => !(m.type === 'user_note' && isCrisis(m.text)));
