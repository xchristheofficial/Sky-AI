// The capability scoreboard: real questions, the answer Sky must produce from the
// reference pack alone, and the questions where it must stay silent and let the model
// answer. scripts/eval.mjs prints it; tests/eval.test.mjs enforces it.
//
// `answer`   exact string the reader sees
// `matches`  pattern the answer must satisfy (used where a clock is involved)
// `context`  no direct answer, but these notes must reach the model
// `silent`   no reference answer at all — the model handles it without misleading notes

export const cases = [
  // -- capitals -------------------------------------------------------------
  { q: 'What is the capital of Kenya?', answer: 'The capital of Kenya is **Nairobi**.' },
  { q: "What's the capital of Japan?", answer: 'The capital of Japan is **Tokyo**.' },
  { q: 'capital of France', answer: 'The capital of France is **Paris**.' },
  { q: 'What is the capital city of Canada?', answer: 'The capital of Canada is **Ottawa**.' },
  { q: 'What is the capital of the United States?', answer: 'The capital of the United States is **Washington D.C.**' },
  { q: 'What is the capital of Brazil?', answer: 'The capital of Brazil is **Brasília**.' },
  { q: 'What is the capital of Australia?', answer: 'The capital of Australia is **Canberra**.' },
  { q: 'What is the capital of Nigeria?', answer: 'The capital of Nigeria is **Abuja**.' },
  { q: 'What is capital of kenyaa?', answer: 'The capital of Kenya is **Nairobi**.' },
  { q: 'What is the capitl of Kenya?', answer: 'The capital of Kenya is **Nairobi**.' },
  // "capitol" is a real word (a building), so this one is a confusion, not a typo.
  { q: 'What is the capitol of Kenya?', answer: 'The capital of Kenya is **Nairobi**.' },
  { q: 'What is the electronc configuration of gold?', matches: /\[Xe\]/ },
  { q: 'what is the popultion of Tokyo?', matches: /^About \*\*8,3/ },

  // -- currencies -----------------------------------------------------------
  { q: 'What currency does Switzerland use?', answer: 'Switzerland uses the **Swiss Franc**.' },
  { q: 'What currency does Japan use?', answer: 'Japan uses the **Yen**.' },
  { q: 'What is the currency of Kenya?', answer: 'Kenya uses the **Kenyan Shilling**.' },
  { q: 'What currency does Brazil use?', answer: 'Brazil uses the **Brazilian Real**.' },
  { q: 'What currency does India use?', answer: 'India uses the **Indian Rupee**.' },

  // -- continents -----------------------------------------------------------
  { q: 'What continent is Brazil in?', answer: 'Brazil is in **South America**.' },
  { q: 'Where is Kenya?', answer: 'Kenya is in **Africa**.' },
  { q: 'What continent is France in?', answer: 'France is in **Europe**.' },
  { q: 'Is Egypt in Africa?', answer: 'Yes, Egypt is in **Africa**.' },
  { q: 'Is Japan in Asia?', answer: 'Yes, Japan is in **Asia**.' },
  { q: 'Is Egypt in Asia?', answer: 'No, Egypt is in **Africa**.' },
  { q: 'Is the United States in Europe?', answer: 'No, the United States is in **North America**.' },

  // -- elements -------------------------------------------------------------
  { q: 'What is the chemical symbol for gold?', answer: 'The chemical symbol for gold is **Au**.' },
  { q: 'What is the symbol of iron?', answer: 'The chemical symbol for iron is **Fe**.' },
  { q: 'What is the atomic number of carbon?', answer: '**Carbon** (C) has atomic number **6**. Each atom has 6 protons.' },
  { q: 'How many protons does oxygen have?', answer: '**Oxygen** (O) has atomic number **8**. Each atom has 8 protons.' },
  { q: 'What is the electronic configuration of gold?', answer: 'The electron configuration of gold (Au) is **[Xe]6s1 4f14 5d10**.' },

  // -- places ---------------------------------------------------------------
  { q: 'Where is Mombasa?', answer: 'Mombasa is in **Kenya**, in Africa.' },
  { q: 'Where is Austin?', answer: 'Austin is in **Texas, United States**, in North America.' },
  { q: 'Where is mombassa?', answer: 'Mombasa is in **Kenya**, in Africa.' },
  { q: 'Where is Springfield?', matches: /^Several places are called Springfield\. Do you mean / },
  { q: 'Coordinates of Mombasa', matches: /Mombasa is in \*\*Kenya\*\*.*4\.05° S, 39\.66° E/ },

  // -- distance and population ---------------------------------------------
  { q: 'How far is Nairobi from Mombasa?', matches: /Nairobi, Kenya and Mombasa, Kenya are \*\*44[0-9] km\*\* apart/ },
  { q: 'How far is Paris from London in miles?', matches: /\*\*21[0-9] miles\*\* apart/ },
  { q: 'What is the population of Tokyo?', matches: /^About \*\*8,3\d\d,\d\d\d\*\* people live in Tokyo, Japan/ },

  // -- clock ----------------------------------------------------------------
  { q: 'What time is it in Tokyo?', matches: /^It is \*\*\d\d:\d\d\*\* in Tokyo, Japan \(GMT\+9\)\.$/ },
  { q: 'What time is it in Kenya?', matches: /^It is \*\*\d\d:\d\d\*\* in Nairobi, the capital of Kenya \(GMT\+3\)\.$/ },
  { q: 'What time zone is Tokyo in?', answer: 'Tokyo, Japan is on **Asia/Tokyo** (GMT+9).' },
  { q: 'What is the time zone of Kenya?', matches: /^Nairobi, the capital of Kenya is on \*\*Africa\/Nairobi\*\* \(GMT\+3\)\.$/ },
  { q: 'What day is it in Japan?', matches: /^It is \*\*(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\*\* in Tokyo, the capital of Japan\.$/ },
  { q: 'What day is it in Nairobi?', matches: /^It is \*\*\w+day\*\* in Nairobi, Kenya\.$/ },

  // -- definitions and people ----------------------------------------------
  { q: 'Define serendipity', answer: '**serendipity** — good luck in making unexpected and fortunate discoveries.' },
  { q: 'What does ubiquitous mean?', matches: /^\*\*ubiquitous\*\* — being present everywhere at once/ },
  { q: 'What is photosynthesis?', matches: /^\*\*photosynthesis\*\* — / },
  { q: 'Who is a blacksmith?', matches: /^\*\*blacksmith\*\* — a smith who forges/ },
  { q: 'Define serendipitty', answer: '**serendipity** — good luck in making unexpected and fortunate discoveries.' },

  // -- second senses --------------------------------------------------------
  // Two senses: the model writes the answer, the pack supplies the notes.
  { q: 'What is love?', context: /affection/ },

  // -- country details ------------------------------------------------------
  { q: 'What is the capital and currency of Kenya?', matches: /^The capital of Kenya is \*\*Nairobi\*\*\.\n\nKenya uses the \*\*Kenyan Shilling\*\*\.$/ },
  { q: 'What are the population and time zone of Tokyo?', matches: /^About \*\*[\d,]+\*\* people live in Tokyo, Japan \(city population, GeoNames\)\.\n\nTokyo, Japan is on \*\*Asia\/Tokyo\*\* \(GMT\+9\)\.$/ },
  { q: 'What is the calling code for Kenya?', answer: 'The calling code for Kenya is **+254**.' },
  { q: 'What languages are spoken in Kenya?', answer: 'Kenya has 2 official languages: **English and Swahili**.' },
  { q: 'What language do they speak in Brazil?', answer: 'The official language of Brazil is **Portuguese**.' },
  { q: 'What is the calling code for the UK?', answer: 'The calling code for the United Kingdom is **+44**.' },
  { q: 'What is the currency of Holland?', answer: 'The Netherlands uses the **Euro**.' },
  { q: 'What time is it in the UAE?', matches: /^It is \*\*\d\d:\d\d\*\* in Abu Dhabi, the capital of the United Arab Emirates \(GMT\+4\)\.$/ },
  { q: 'Where is New York?', answer: 'New York City is in **New York, United States**, in North America.' },
  { q: 'What is the population of NYC?', matches: /^About \*\*[\d,]+\*\* people live in New York City, New York, United States \(city population, GeoNames\)\.$/ },
  { q: 'What is the currency code of Kenya?', answer: 'The currency code for Kenya is **KES** (Kenyan Shilling).' },
  { q: 'Which countries use the euro?', matches: /^\*\*EUR\*\* \(Euro\) is the currency of 3\d countries and territories: Aland, Andorra, Austria, Belgium/ },
  { q: 'Which countries speak Swahili?', matches: /^\*\*Swahili\*\* is an official language in 4 countries and territories: Kenya, Tanzania, Uganda, and / },

  // -- element properties ---------------------------------------------------
  { q: 'What is the atomic mass of gold?', answer: 'The atomic mass of gold is **196.97 u**.' },
  { q: 'What is the melting point of iron?', matches: /^Iron melts at \*\*1,5\d\d °C\*\* \(1,8\d\d(\.\d)? K\)\.$/ },
  { q: 'What is the boiling point of mercury?', answer: 'Mercury boils at **357 °C** (629.9 K).' },
  { q: 'What is the melting point of iron in Fahrenheit?', answer: 'Iron melts at **2,800 °F** (1,538 °C).' },
  { q: 'What is the density of lead?', answer: 'The density of lead is **11.34 g/cm³**.' },
  { q: 'What group is gold in?', answer: 'Gold is a **transition metal**, solid at room temperature.' },
  { q: 'Is mercury a liquid?', answer: 'Yes — Mercury is a **transition metal**, liquid at room temperature.' },
  { q: 'When was gold discovered?', answer: 'Gold has been known since **ancient times**.' },
  { q: 'When was oxygen discovered?', answer: 'Oxygen was discovered in **1774**.' },
  { q: 'What is the electronegativity of oxygen?', answer: 'The electronegativity of oxygen is **3.44** on the Pauling scale.' },

  // -- word relations -------------------------------------------------------
  { q: 'What are synonyms of big?', answer: 'Synonyms of **big**: large.' },
  { q: 'What is the opposite of hot?', answer: 'The opposite of **hot** is **cold**.' },
  { q: 'Antonym of happy', answer: 'The opposite of **happy** is **unhappy**.' },

  // -- more shapes people actually type -------------------------------------
  { q: 'what is the capital city of kenya', answer: 'The capital of Kenya is **Nairobi**.' },
  { q: 'Where is Nairobi?', answer: 'Nairobi is in **Kenya**, in Africa.' },
  { q: 'Which element has atomic number 26?', matches: /\*\*Iron\*\*/ },
  { q: 'How many electrons does gold have?', answer: 'A neutral atom of gold has **79 electrons**, matching its 79 protons.' },
  { q: 'distance between Tokyo and Osaka', matches: /\*\*39[0-9] km\*\* apart/ },
  { q: 'What is the continent of Kenya?', answer: 'Kenya is in **Africa**.' },
  { q: 'Define ubiquitous', matches: /^\*\*ubiquitous\*\* — / },
  { q: 'Who wrote Hamlet?', silent: true },
  { q: 'Who invented the telephone?', silent: true },
  { q: 'Who painted the Mona Lisa?', silent: true },

  // -- must stay silent -----------------------------------------------------
  { q: 'What is the capital of Narnia?', silent: true },
  { q: 'What is the atomic number of unobtainium?', silent: true },
  { q: 'What is the population of Springfield?', silent: true },
  { q: 'What currency does Wakanda use?', silent: true },
  // No such city in the gazetteer, but the word itself is described, which is a
  // definition question rather than a place one.
  { q: 'Where is Atlantis?', context: /island in the Atlantic/ },
  { q: 'What is the chemical symbol for adamantium?', silent: true },
  { q: 'Define tehh', silent: true },
  { q: 'What is the capital of the Moon?', silent: true },
  { q: 'How far is the Moon from the Earth?', silent: true },
  { q: 'a random sentence with no question in it', silent: true },
  { q: 'What is the calling code for Narnia?', silent: true },
  // A country is not a city: silence beats this country's population read off a town
  // whose name happens to be one slip away.
  { q: 'What is the population of Kenya?', silent: true },
  // A town that happens to share a name with a planet is not the subject.
  { q: 'Where is Earth?', silent: true },
  { q: 'What is the atomic mass of unobtainium?', silent: true },
  { q: 'What is the density of happiness?', silent: true },
  { q: 'Synonyms of a word with none recorded', silent: true },
  // A real word is never rewritten into an intent word to force an answer.
  { q: 'How many people live in a county?', silent: true },

  // -- questions that belong to the model, not the pack --------------------
  { q: 'Write a poem about the sea', silent: true },
  { q: 'Summarise this in three bullets: the report is late', silent: true },
  { q: 'Translate hello into French', silent: true },
  { q: 'Rewrite this sentence more formally', silent: true },
  { q: 'What is the latest news about Kenya?', silent: true },
];
