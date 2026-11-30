// Multilingual cue words for the offline (rule-based) understanding layer.
// Entries may be written in any script or in Latin; they are normalized once at
// load time with the same romanizer used for live transcripts, so "कल", "কাল"
// and "kal" all collapse to the same token. Covers Hindi, Bengali, Tamil,
// Telugu, Marathi, Kannada, Gujarati, Malayalam, Punjabi, Odia and Indian
// English, including common code-mixed (Hinglish / Tanglish ...) forms.
//
// NOTE: these lists are a prototype seed and should be reviewed and extended
// by native speakers of each language before production use.

import { normalize } from "./phonetic.js";

const RAW = {
  dayAfter: [
    "day after tomorrow", "parso", "parson", "parsoun", "porshu", "porsu", "poroshu", "nalai marunal", "naalai marunaal",
    "ellundi", "parva", "nadiddu", "naadiddu", "paramdivase", "parmdivse", "mattannal", "mattannaal", "paradina", "pahardina",
    "परसों", "পরশু", "நாளை மறுநாள்", "ఎల్లుండి", "परवा", "ನಾಡಿದ್ದು", "પરમદિવસે", "മറ്റന്നാൾ", "ਪਰਸੋਂ", "ପଅରଦିନ",
  ],
  tomorrow: [
    "tomorrow", "tmrw", "kal", "kaal", "kalke", "kaalke", "agamikal", "aagami kal", "naalai", "nalai", "repu", "udya", "udhya",
    "naale", "nale", "kale", "aavtikale", "avtikale", "bhalke", "kali", "kalhi",
    "कल", "আগামীকাল", "কাল", "কালকে", "நாளை", "రేపు", "उद्या", "ನಾಳೆ", "કાલે", "આવતીકાલે", "നാളെ", "ਕੱਲ੍ਹ", "ਭਲਕੇ", "କାଲି",
  ],
  today: [
    "today", "aaj", "aj", "ajke", "aajke", "aaj hi", "indru", "inniki", "innaikku", "eroju", "ee roju", "ivala", "indu",
    "ivattu", "aaje", "innu", "ajj", "aji",
    "आज", "আজ", "আজকে", "இன்று", "இன்னைக்கு", "ఈరోజు", "ఇవాళ", "ಇಂದು", "ಇವತ್ತು", "આજે", "ഇന്ന്", "ਅੱਜ", "ଆଜି",
  ],
  morning: [
    "morning", "subah", "subha", "savere", "sawere", "sakal", "sakale", "sokal", "sokale", "kalai", "kaalaila", "udayam", "podduna",
    "sakali", "beligge", "savare", "ravile", "raavile",
    "सुबह", "सवेरे", "সকাল", "সকালে", "காலை", "காலையில", "ఉదయం", "పొద్దున", "सकाळी", "ಬೆಳಿಗ್ಗೆ", "સવારે", "രാവിലെ", "ਸਵੇਰੇ", "ସକାଳ", "ସକାଳେ",
  ],
  afternoon: [
    "afternoon", "noon", "dopahar", "dopehar", "dupahar", "dupur", "dupure", "madhiyam", "mathiyam", "madhyanam", "madhyahnam",
    "dupari", "madhyahna", "bapore", "uchakku", "uchaykku", "dupahir",
    "दोपहर", "দুপুর", "দুপুরে", "மதியம்", "మధ్యాహ్నం", "दुपारी", "ಮಧ್ಯಾಹ್ನ", "બપોરે", "ഉച്ചയ്ക്ക്", "ਦੁਪਹਿਰ", "ମଧ୍ୟାହ୍ନ", "ଦିପହର",
  ],
  evening: [
    "evening", "sham", "shaam", "sandhya", "sondhya", "shondhe", "sondhe", "malai", "maalai", "sayantram", "sandhyakali", "sanje",
    "saanje", "vaikunneram", "vaikitt",
    "शाम", "সন্ধ্যা", "সন্ধে", "সন্ধ্যায়", "மாலை", "సాయంత్రం", "संध्याकाळी", "ಸಂಜೆ", "સાંજે", "വൈകുന്നേരം", "ਸ਼ਾਮ", "ସନ୍ଧ୍ୟା",
  ],
  night: ["night", "raat", "rat", "iravu", "ratri", "raatri", "रात", "রাত", "இரவு", "రాత్రి", "रात्री", "ರಾತ್ರಿ", "રાત્રે", "രാത്രി", "ਰਾਤ", "ରାତି"],

  hourMarker: [
    "baje", "bje", "bajey", "ta", "tay", "tar", "tai", "mani", "manikku", "gantalaku", "gantaku", "ganta", "vajta", "vajata", "vaajta",
    "gantege", "vagye", "vage", "vaage", "manikk", "vaje", "taare", "tare", "oclock", "o clock", "am", "pm", "hrs", "hours",
    "बजे", "টায়", "টা", "টার", "மணிக்கு", "மணி", "గంటలకు", "గంటకు", "वाजता", "ಗಂಟೆಗೆ", "વાગ્યે", "മണിക്ക്", "ਵਜੇ", "ଟାରେ", "ଟା",
  ],
  half: ["sade", "saade", "sare", "saare", "shade", "साढ़े", "साडे", "সাড়ে", "half past"],
  quarterPast: ["sava", "savva", "sowa", "soa", "सवा", "সোয়া", "quarter past"],
  quarterTo: ["paune", "pone", "pauna", "पौने", "পৌনে", "quarter to"],

  confirm: [
    "confirm", "confirmed", "conform", "yes", "yeah", "yep", "ok", "okay", "sure", "book", "book it", "book karo", "book kar do",
    "haan", "han", "ha", "haa", "haanji", "haan ji", "ji haan", "theek hai", "thik hai", "theek", "thik", "sahi hai", "kar do", "kardo",
    "accha", "acha", "hyan", "hya", "thik ache", "thik achhe", "koro", "kore dao", "aamam", "amam", "sari", "seri", "avunu",
    "sare", "ho", "hoy", "chalel", "houdu", "haudu", "barabar", "athe", "sheri", "hau", "thik achhi", "haanjee",
    "हाँ", "हां", "जी", "जी हाँ", "ठीक है", "कन्फर्म", "बुक करो", "बुक कर दो", "হ্যাঁ", "হ্যা", "ঠিক আছে", "আচ্ছা", "কনফার্ম", "করে দাও",
    "ஆமாம்", "சரி", "ஓகே", "உறுதி", "புக் பண்ணுங்க", "అవును", "సరే", "ఓకే", "కన్ఫర్మ్", "होय", "हो", "चालेल", "ठीक आहे",
    "ಹೌದು", "ಸರಿ", "ಓಕೆ", "હા", "બરાબર", "ઠીક છે", "അതെ", "ശരി", "ഓക്കേ", "ਹਾਂ", "ਹਾਂਜੀ", "ਠੀਕ ਹੈ", "ହଁ", "ହଉ", "ଠିକ ଅଛି",
  ],
  reject: [
    "no", "nope", "nahi", "nahin", "nai", "na", "mat", "nako", "nahi chahiye", "vendam", "venam", "vaddu", "ledu", "beda", "nathi",
    "venda", "illa", "illai", "noy", "chai na", "lagbe na", "naa",
    "नहीं", "ना", "नको", "नाही", "না", "লাগবে না", "வேண்டாம்", "இல்லை", "వద్దు", "లేదు", "ಬೇಡ", "ಇಲ್ಲ", "ના", "નથી",
    "വേണ്ട", "ഇല്ല", "ਨਹੀਂ", "ନା", "ନାହିଁ",
  ],
  cancel: [
    "cancel", "stop", "start over", "new booking", "reset", "rehne do", "chhodo", "chodo", "radd", "radd karo", "band karo", "batil",
    "thak", "rathu", "raddu", "rad", "raddakku",
    "रद्द", "रहने दो", "छोड़ो", "বাতিল", "থাক", "ரத்து", "రద్దు", "ರದ್ದು", "રદ", "റദ്ദാക്കുക", "ਰੱਦ", "ବାତିଲ",
  ],
  repeat: [
    "repeat", "again", "say again", "phir se", "fir se", "dobara", "abar bolo", "abar", "aabar", "thirumba", "meendum", "malli",
    "punha", "matte", "fari", "pheri", "veendum", "dubara", "puni",
    "फिर से", "दोबारा", "আবার", "மீண்டும்", "திரும்ப", "మళ్ళీ", "पुन्हा", "ಮತ್ತೆ", "ફરી", "വീണ്ടും", "ਦੁਬਾਰਾ", "ପୁଣି",
  ],
  other: [
    "other", "another", "different", "change", "doosra time", "dusra time", "aur koi", "koi aur", "anya", "onno", "aar kono",
    "vera", "veru", "inko", "dusri", "biju", "mattoru", "hor",
    "कोई और", "दूसरा समय", "অন্য", "வேற", "వేరే", "दुसरी", "ಬೇರೆ", "બીજો", "വേറെ", "ਹੋਰ", "ଅନ୍ୟ",
  ],
  ord1: [
    "first", "1st", "pehla", "pahla", "pehle", "pehli", "pahli", "prothom", "prathom", "pratham", "prothomta", "mudhal", "mudhalavathu",
    "modhal", "modati", "modatidi", "pahila", "pahile", "modalane", "modalaneyadu", "pehlu", "pahelu", "pehela", "adyathe", "aadyathe",
    "पहला", "पहली", "पहले", "প্রথম", "প্রথমটা", "முதல்", "முதலாவது", "మొదటి", "मोदल", "पहिला", "ಮೊದಲ", "ಮೊದಲನೆಯ", "પહેલું", "પહેલો",
    "ആദ്യത്തെ", "ਪਹਿਲਾ", "ପ୍ରଥମ",
  ],
  ord2: [
    "second", "2nd", "dusra", "doosra", "dusri", "dusre", "ditiyo", "dwitiyo", "dvitiya", "ditiyota", "irandavathu", "irandaavadhu",
    "rendavathu", "rendo", "rendava", "dusra", "eradane", "bijo", "biju", "randamathe", "randaamathe", "duja", "dooja",
    "दूसरा", "दूसरी", "দ্বিতীয়", "দ্বিতীয়টা", "இரண்டாவது", "రెండవ", "రెండో", "दुसरा", "ಎರಡನೇ", "બીજું", "બીજો", "രണ്ടാമത്തെ", "ਦੂਜਾ", "ଦ୍ୱିତୀୟ",
  ],
  ord3: [
    "third", "3rd", "teesra", "tisra", "tisri", "tritiyo", "tritiya", "moondravathu", "munravathu", "moodo", "mudava", "mooraneya",
    "trijo", "triju", "moonnamathe", "teeja", "tija", "trutiya",
    "तीसरा", "তৃতীয়", "மூன்றாவது", "మూడవ", "మూడో", "तिसरा", "ಮೂರನೇ", "ત્રીજું", "മൂന്നാമത്തെ", "ਤੀਜਾ", "ତୃତୀୟ",
  ],
  doctorTitle: [
    "dr", "doctor", "doc", "daktar", "dakter", "doktor", "dactor", "daktor", "dr.",
    "डॉ", "डॉक्टर", "डा", "ডাঃ", "ডাক্তার", "டாக்டர்", "டாக்டர", "మరుత్తువర్", "డాక్టర్", "డా", "डॉक्टर", "ಡಾಕ್ಟರ್", "ಡಾ", "ડૉક્ટર",
    "ડૉ", "ഡോക്ടർ", "ഡോ", "ਡਾਕਟਰ", "ਡਾ", "ଡାକ୍ତର", "ଡା",
  ],
};

const NUMBER_WORDS_RAW = {
  1: ["one", "ek", "एक", "এক"], 2: ["two", "do", "dui", "दो", "দুই"], 3: ["three", "teen", "tin", "तीन", "তিন"],
  4: ["four", "char", "chaar", "चार", "চার"], 5: ["five", "panch", "paanch", "पांच", "पाँच", "পাঁচ"],
  6: ["six", "chhe", "chah", "chhoy", "छह", "छः", "ছয়"], 7: ["seven", "saat", "सात", "সাত"],
  8: ["eight", "aath", "aat", "आठ", "আট"], 9: ["nine", "nau", "noy", "नौ", "নয়"], 10: ["ten", "das", "dosh", "दस", "দশ"],
  11: ["eleven", "gyarah", "gyara", "egaro", "ग्यारह", "এগারো"], 12: ["twelve", "barah", "bara", "baro", "बारह", "বারো"],
};

const SPECIALTY_RAW = {
  cardiology: ["heart", "cardio", "cardiology", "cardiologist", "dil", "hriday", "hridrog", "hridoy", "irudhayam", "idhayam", "gunde",
    "hrudaya", "hridayam", "kaleja", "दिल", "हृदय", "হার্ট", "হৃদয়", "இதயம்", "గుండె", "हृदय", "ಹೃದಯ", "હૃદય", "ഹൃദയം", "ਦਿਲ", "ହୃଦୟ"],
  dermatology: ["skin", "derma", "dermatology", "dermatologist", "twacha", "tvacha", "chamdi", "chamda", "chamra", "chormo", "tvak", "thol",
    "charmam", "charma", "tolli", "त्वचा", "चमड़ी", "ত্বক", "চামড়া", "தோல்", "చర్మం", "ತ್ವಚೆ", "ಚರ್ಮ", "ત્વચા", "ചർമ്മം", "ਚਮੜੀ", "ଚର୍ମ"],
  paediatrics: ["child", "children", "kid", "kids", "baby", "pediatric", "paediatric", "pediatrician", "paediatrician", "bachcha", "bacha",
    "bachche", "bacche", "shishu", "kuzhandai", "kulandai", "pillalu", "pillala", "mulanche", "makkala", "balak", "kutti", "kuttikal",
    "बच्चा", "बच्चे", "শিশু", "বাচ্চা", "குழந்தை", "పిల్లల", "ಮಕ್ಕಳ", "બાળક", "കുട്ടി", "ਬੱਚੇ", "ପିଲା"],
  orthopaedics: ["bone", "bones", "ortho", "orthopedic", "orthopaedic", "joint", "knee", "back pain", "haddi", "haad", "elumbu", "emuka",
    "hadka", "ghutna", "hada", "हड्डी", "घुटना", "হাড়", "எலும்பு", "ఎముక", "हाड", "ಮೂಳೆ", "હાડકાં", "എല്ല്", "ਹੱਡੀ", "ହାଡ"],
  gynaecology: ["gynae", "gyne", "gynec", "gynecologist", "gynaecologist", "pregnancy", "pregnant", "women", "stri rog", "stree rog",
    "garbh", "garbhavati", "prasuti", "mahila", "स्त्री रोग", "गर्भ", "গর্ভ", "স্ত্রীরোগ", "கர்ப்ப", "గర్భ", "ಗರ್ಭ", "ગર્ભ", "ഗർഭ", "ਗਰਭ", "ଗର୍ଭ"],
  ent: ["ent", "ear", "nose", "throat", "kaan", "naak", "gala", "kan", "kaan naak gala", "कान", "नाक", "गला", "কান", "நாக்கு",
    "காது", "చెవి", "ಕಿವಿ", "કાન", "ചെവി", "ਕੰਨ", "କାନ"],
  ophthalmology: ["eye", "eyes", "ophthal", "ophthalmologist", "aankh", "ankh", "chokh", "kann", "kallu", "dola", "kannu", "akh", "akhi",
    "आँख", "आंख", "চোখ", "கண்", "కన్ను", "डोळा", "ಕಣ್ಣು", "આંખ", "കണ്ണ്", "ਅੱਖ", "ଆଖି"],
  general: ["fever", "general", "physician", "general physician", "medicine", "bukhar", "jor", "jwar", "kaichal", "jvaram", "jwaram", "tap",
    "jvara", "tav", "pani", "jara", "बुखार", "জ্বর", "காய்ச்சல்", "జ్వరం", "ताप", "ಜ್ವರ", "તાવ", "പനി", "ਬੁਖਾਰ", "ଜ୍ୱର"],
  neurology: ["neuro", "neurologist", "neurology", "brain", "nerve", "migraine", "dimag", "dimaag", "mastishk", "दिमाग", "মস্তিষ্ক", "மூளை", "మెదడు", "ಮೆದುಳು"],
  gastro: ["stomach", "gastro", "gastroenterologist", "liver", "pet", "payt", "pait", "vayiru", "kadupu", "pot", "petat", "पेट", "পেট",
    "வயிறு", "కడుపు", "ಹೊಟ್ಟೆ", "પેટ", "വയറ്", "ਪੇਟ", "ପେଟ"],
  radiology: ["mri", "ct", "ct scan", "scan", "x ray", "xray", "ultrasound", "sonography", "usg", "radiology", "imaging",
    "एमआरआई", "सीटी", "एक्स रे", "এমআরআই", "স্ক্যান", "ஸ்கேன்", "స్కాన్", "ಸ್ಕ್ಯಾನ್", "સ્કેન", "സ്കാൻ", "ਸਕੈਨ", "ସ୍କାନ"],
  pathology: ["blood test", "blood", "test", "lab", "pathology", "sugar test", "thyroid", "khoon", "rakt", "khoon ki jaanch", "jaanch",
    "खून", "जांच", "रक्त", "রক্ত", "পরীক্ষা", "இரத்த", "రక్త", "ರಕ್ತ", "લોહી", "രക്ത", "ਖੂਨ", "ରକ୍ତ"],
};

const RELATION_RAW = {
  Father: ["father", "dad", "papa", "pitaji", "baba", "babar", "bapu", "abba", "appa", "appavukku", "nanna", "nannagaru", "baba", "bapa",
    "achan", "achhan", "pita", "vadil", "पिताजी", "पापा", "बाबा", "पिता", "বাবা", "বাবার", "அப்பா", "నాన్న", "ಅಪ್ಪ", "પપ્પા", "અચ્છન",
    "അച്ഛൻ", "ਪਿਤਾ", "ବାପା"],
  Mother: ["mother", "mom", "mummy", "mataji", "ammi", "amma", "ammavukku", "aai", "mayer", "maa", "mata", "माँ", "मम्मी", "माता", "आई",
    "মা", "মায়ের", "அம்மா", "అమ్మ", "ಅಮ್ಮ", "મમ્મી", "અમ્મા", "അമ്മ", "ਮਾਂ", "ମା"],
  Wife: ["wife", "patni", "biwi", "bou", "bouer", "stri", "bayko", "manaivi", "bharya", "hendathi", "पत्नी", "बीवी", "বউ", "স্ত্রী", "மனைவி", "భార్య", "बायको", "ಹೆಂಡತಿ", "પત્ની", "ഭാര്യ", "ਪਤਨੀ", "ସ୍ତ୍ରୀ"],
  Husband: ["husband", "pati", "swami", "kanavan", "bhartha", "navra", "ganda", "पति", "স্বামী", "கணவர்", "భర్త", "नवरा", "ಗಂಡ", "પતિ", "ഭർത്താവ്", "ਪਤੀ", "ସ୍ୱାମୀ"],
  Son: ["son", "beta", "chhele", "cheler", "magan", "koduku", "mulga", "maga", "dikro", "makan", "putt", "pua", "बेटा", "ছেলে", "ছেলের", "மகன்", "కొడుకు", "मुलगा", "ಮಗ", "દીકરો", "മകൻ", "ਪੁੱਤ", "ପୁଅ"],
  Daughter: ["daughter", "beti", "meye", "meyer", "magal", "kuthuru", "mulgi", "magalu", "dikri", "makal", "dhee", "jhia", "बेटी", "মেয়ে", "মেয়ের", "மகள்", "కూతురు", "मुलगी", "ಮಗಳು", "દીકરી", "മകൾ", "ਧੀ", "ଝିଅ"],
  Grandmother: ["grandmother", "grandma", "dadi", "nani", "thakuma", "didima", "paati", "aaji", "ajji", "ammamma", "दादी", "नानी", "ঠাকুমা", "দিদিমা", "பாட்டி", "అమ్మమ్మ", "आजी", "ಅಜ್ಜಿ", "દાદી", "അമ്മൂമ്മ", "ਦਾਦੀ", "ଜେଜେମା"],
  Grandfather: ["grandfather", "grandpa", "dada", "nana", "thakurda", "dadu", "thatha", "ajoba", "ajja", "appooppan", "दादा", "नाना", "ঠাকুরদা", "দাদু", "தாத்தா", "తాతయ్య", "आजोबा", "ಅಜ್ಜ", "દાદા", "അപ്പൂപ്പൻ", "ਦਾਦਾ", "ଜେଜେବାପା"],
};

const WEEKDAY_RAW = [
  ["sunday", "ravivar", "itvar", "raviwar", "robibar", "robbar", "nyayiru", "aadivaram", "adivaram", "bhanuvar", "ravivaar", "ravivaram", "रविवार", "इतवार", "রবিবার", "ஞாயிறு", "ఆదివారం", "ಭಾನುವಾರ", "રવિવાર", "ഞായർ", "ਐਤਵਾਰ", "ରବିବାର"],
  ["monday", "somvar", "somavar", "sombar", "somobar", "thingal", "somavaram", "सोमवार", "সোমবার", "திங்கள்", "సోమవారం", "ಸೋಮವಾರ", "સોમવાર", "തിങ്കൾ", "ਸੋਮਵਾਰ", "ସୋମବାର"],
  ["tuesday", "mangalvar", "mangalavar", "mongolbar", "sevvai", "mangalavaram", "मंगलवार", "মঙ্গলবার", "செவ்வாய்", "మంగళవారం", "ಮಂಗಳವಾರ", "મંગળવાર", "ചൊവ്വ", "ਮੰਗਲਵਾਰ", "ମଙ୍ଗଳବାର"],
  ["wednesday", "budhvar", "budhavar", "budhbar", "budhan", "budhavaram", "बुधवार", "বুধবার", "புதன்", "బుధవారం", "ಬುಧವಾರ", "બુધવાર", "ബുധൻ", "ਬੁੱਧਵਾਰ", "ବୁଧବାର"],
  ["thursday", "guruvar", "brihaspativar", "brihoshpotibar", "viyazhan", "guruvaram", "गुरुवार", "बृहस्पतिवार", "বৃহস্পতিবার", "வியாழன்", "గురువారం", "ಗುರುವಾರ", "ગુરુવાર", "വ്യാഴം", "ਵੀਰਵਾਰ", "ଗୁରୁବାର"],
  ["friday", "shukravar", "sukravar", "shukrobar", "velli", "shukravaram", "शुक्रवार", "শুক্রবার", "வெள்ளி", "శుక్రవారం", "ಶುಕ್ರವಾರ", "શુક્રવાર", "വെള്ളി", "ਸ਼ੁੱਕਰਵਾਰ", "ଶୁକ୍ରବାର"],
  ["saturday", "shanivar", "sanivar", "shonibar", "sani", "shanivaram", "शनिवार", "শনিবার", "சனி", "శనివారం", "ಶನಿವಾರ", "શનિવાર", "ശനി", "ਸ਼ਨੀਵਾਰ", "ଶନିବାର"],
];

const norm = (list) => [...new Set(list.map(normalize).filter(Boolean))];

export const LEX = Object.fromEntries(Object.entries(RAW).map(([k, v]) => [k, norm(v)]));
export const NUMBER_WORDS = new Map(
  Object.entries(NUMBER_WORDS_RAW).flatMap(([n, words]) => norm(words).map((w) => [w, Number(n)])),
);
export const SPECIALTY_WORDS = Object.fromEntries(Object.entries(SPECIALTY_RAW).map(([k, v]) => [k, norm(v)]));
export const RELATION_WORDS = Object.fromEntries(Object.entries(RELATION_RAW).map(([k, v]) => [k, norm(v)]));
export const WEEKDAY_WORDS = WEEKDAY_RAW.map(norm);

/** Does the normalized text contain any of the (normalized) phrases as whole words? */
export function hasAny(normText, phrases) {
  const padded = ` ${normText} `;
  return phrases.some((p) => padded.includes(` ${p} `));
}

/** Which phrase matched (first), or null. */
export function findAny(normText, phrases) {
  const padded = ` ${normText} `;
  return phrases.find((p) => padded.includes(` ${p} `)) ?? null;
}
