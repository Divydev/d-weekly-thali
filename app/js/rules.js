// What a dish contains and whether it is allowed. Pure functions, no storage or DOM.
// Tags come from the ingredients, so a wrong or missing tick on a dish can't hide egg, meat or an allergen.

// Each line is one ingredient under its different names. First name is the one shown.
const SYNONYMS = [
  'potato,aloo,aaloo,alu,aalu,batata', 'onion,pyaz,pyaaz,pyaj,piyaz,kanda,shallot', 'garlic,lehsun,lahsun,lahsoon,lehsoon,lasun', 'ginger,adrak,adrakh', 'carrot,gajar',
  'radish,mooli,muli', 'beetroot,beet,chukandar', 'turnip,shalgam', 'yam,suran,jimikand', 'colocasia,arbi,arvi', 'sweet potato,shakarkandi',
  'brinjal,baingan,eggplant,aubergine', 'okra,bhindi,ladyfinger,lady finger', 'peas,matar,mutter', 'cauliflower,gobhi,gobi,phoolgobhi',
  'cabbage,patta gobhi', 'spinach,palak', 'methi,fenugreek', 'bottle gourd,lauki,ghiya,dudhi', 'tomato,tamatar', 'capsicum,shimla mirch,bell pepper',
  'chilli,chili,mirch,mirchi', 'coriander,dhania,cilantro', 'cumin,jeera,zeera', 'turmeric,haldi', 'asafoetida,hing', 'tamarind,imli', 'lemon,nimbu,lime',
  'rice,chawal', 'poha,flattened rice,chivda', 'wheat,atta,gehun', 'semolina,suji,sooji,rava,rawa', 'refined flour,maida', 'broken wheat,dalia,daliya',
  'gram flour,besan', 'kidney beans,rajma,rajmah', 'chickpeas,chana,chole,channa,chickpea', 'arhar,toor,tur', 'soya,soy,soybean,soyabean,nutrela', 'peanuts,moongphali,mungfali,groundnut',
  'milk,doodh', 'curd,dahi,yogurt,yoghurt', 'butter,makhan', 'cream,malai', 'egg,anda,ande', 'chicken,murgh,murg', 'mutton,gosht,lamb,goat', 'fish,machli,machhli,macchi',
  'prawn,jhinga,shrimp', 'coconut,nariyal', 'mustard,sarson,rai', 'sesame,til,tahini', 'mushroom,khumbi', 'cashew,cashewnut,kaju', 'almond,badam', 'walnut,akhrot',
];

const plural = w => w.length <= 3 ? w
  : w.replace(/^chill?i(e?s)?$/, 'chilli').replace(/oes$/, 'o').replace(/([sc]h)es$/, '$1').replace(/^(cook|brown|smooth)ies$/, '$1ie').replace(/ies$/, 'y').replace(/([^s])s$/, '$1');
/** Lower-case words with plurals removed, padded so that ' egg ' never matches 'eggplant'. */
export const norm = s => ' ' + String(s ?? '').toLowerCase().normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().split(' ').map(plural).join(' ') + ' ';

const GROUPS = SYNONYMS.map(l => l.split(',').map(norm));
const sameAs = term => { const t = norm(term); const g = GROUPS.find(g => g.includes(t)); return g ?? [t]; };
const has = (hay, term) => sameAs(term).some(t => hay.includes(t));
const words = s => s.split(',');

const MEAT = words('chicken,mutton,beef,pork,bacon,ham,salami,sausage,pepperoni,keema,kheema,meat,turkey,duck,liver,kaleji,gelatin,gelatine,seekh,lard,quail,venison,rabbit,veal,chorizo,pancetta,prosciutto,mince meat');
const FISH = words('fish,rohu,surmai,pomfret,salmon,tuna,hilsa,ilish,bangda,mackerel,sardine,anchovy,singhara fish,katla,basa,worcestershire,caviar,roe,trout,cod,haddock,tilapia,bombil,bombay duck,surimi,worcester');
const SHELLFISH = words('prawn,crab,lobster,shellfish,squid,oyster,clam,mussel,calamari,octopus,cuttlefish,scampi,scallop,crayfish');
const EGG = words('egg,mayonnaise,mayo,omelette,omelet');
const ROOTS = words('onion,garlic,potato,ginger,carrot,radish,beetroot,turnip,yam,colocasia,sweet potato,spring onion,leek,scallion,tapioca,sago,sabudana,cassava,lotus stem');
// Not roots, but strict Jain cooking leaves these out too. Ready-made refried beans and patties usually hold onion or garlic.
const JAIN_ALSO = words('mushroom,honey,refried bean,patty');
export const ALLERGENS = {
  dairy: ['Milk and dairy', words('milk,curd,ghee,butter,paneer,cheese,cream,khoya,mawa,lassi,chaas,buttermilk,whey,condensed milk,rabri,raita,khoa,chhena,chocolate,mozzarella,parmesan,cheddar,feta,ricotta,mascarpone,halloumi,brie,shrikhand,kulfi,rabdi,custard,milkshake,ice cream,kefir,malai,peda,barfi,burfi,kheer,pesto')],
  gluten: ['Gluten', words('wheat,semolina,refined flour,broken wheat,bread,noodle,macaroni,pasta,spaghetti,vermicelli,seviyan,barley,jau,oat,cornflake,couscous,bulgur,pita,tortilla,burrito,ramen,pizza,pizza base,pav,bun,naan,kulcha,rusk,chapati,roti,paratha,parantha,soya sauce,soy sauce,asafoetida,biscuit,cookie,cake,pastry,samosa,rye,maggi,seitan,spelt,semiya,filo,croissant,lasagna,lasagne,brownie,muffin,bagel,macroni,breadcrumb,crouton,farro,malt,teriyaki,miso')],
  peanut: ['Peanuts', words('peanut,peanut butter')],
  nuts: ['Tree nuts', words('cashew,almond,walnut,pistachio,pista,hazelnut,pecan,macadamia,pesto,nut,dry fruit')],
  soy: ['Soya', words('soya,soyabean,tofu,edamame,tempeh,miso,teriyaki')],
  egg: ['Egg', EGG],
  fish: ['Fish', FISH],
  shellfish: ['Shellfish', SHELLFISH],
  sesame: ['Sesame', words('sesame,gingelly,hummus')],
  mustard: ['Mustard', words('mustard')],
  coconut: ['Coconut', words('coconut,copra')],
};
// Names that contain another food's word without containing that food.
const NOT_REALLY = [/ egg plant /g, / (coconut|soya|soy|almond|oat|rice) milk /g, / (peanut|almond|cashew|cocoa|shea) butter /g, / cream of tartar /g, / butter bean /g, / water chestnut /g, / corn tortilla /g, / tortilla chip /g];
const KEEP = [' brinjal ', ' $1 ', ' $1 ', ' ', ' bean ', ' ', ' corn ', ' corn '];

export const DIETS = { veg: 'Veg', egg: 'Egg', nonveg: 'Non-veg' };
const RANK = { veg: 0, egg: 1, nonveg: 2 };

/** Allergens that cooking steps mention but the dish doesn't list, as when the steps were written for another version of it. */
export const alsoIn = (steps, dish) => { const said = tag({ name: '', ingredients: [{ name: steps.join(' , ') }], roles: [] }); return said.allergens.filter(a => !dish.allergens.includes(a)); };

/** Kinds of snack, so each can be found and planned separately. */
export const KINDS = { snack: 'Snack', soup: 'Soup', drink: 'Drink', sweet: 'Sweet' };
const SOUP = /\b(soup|shorba|consomm|rasam|broth|gazpacho|borscht|chowder|bouillabaisse|pho\b)/, DRINK = /\b(coffee|punch|cooler|milkshake|sharbat|kehwa|smoothie|lassi|juice|cocoa)\b/;
const SWEET = /\b(kheer|halwa|ladoo|laddu|burfi|barfi|gujiya|malpua|cakes?|cheesecake|biscuits?|cookies?|pitha|unniyappam|shakarpara|chikki|ice cream|pudding|custard|mousse|payasam|popsicle|date and nut roll|stewed|souffl|lavang latika)/, SAVOURY = /mushroom|savoury/, SUGAR = /sugar|jaggery|honey|chocolate|syrup|milk powder/i;
/** What kind of snack a dish is: what the user said, or a guess from its name, unit and ingredients. */
function kindsOf(dish) {
  if (!dish.roles.includes('snack')) return [];
  if (dish.kinds?.length) return dish.kinds.filter(k => Object.hasOwn(KINDS, k));
  const name = dish.name.toLowerCase(), sugar = dish.ingredients.some(i => SUGAR.test(i.name));
  if (SOUP.test(name)) return ['soup'];
  if (SWEET.test(name) && (sugar || dish.treat) && !SAVOURY.test(name)) return ['sweet'];
  if (/\b(glass|cup|mug)\b/.test(dish.unit) || DRINK.test(name)) return ['drink'];
  return [sugar && dish.treat && !dish.fried && !SAVOURY.test(name) ? 'sweet' : 'snack'];
}

/** Work out diet, Jain and allergens. A dish may declare stricter tags of its own, never looser ones. */
export function tag(dish) {
  let food = ' ' + dish.ingredients.map(i => norm(i.name).trim()).join(' , ') + ' ';
  NOT_REALLY.forEach((rx, i) => { food = food.replace(rx, KEEP[i]); });
  // A user's dish may have no ingredients typed in, so its name counts too.
  if (dish.custom) { let n = norm(dish.name); NOT_REALLY.forEach((rx, i) => { n = n.replace(rx, KEEP[i]); }); food += ',' + n; }
  const any = list => list.some(w => has(food, w));
  let diet = any(MEAT) || any(FISH) || any(SHELLFISH) ? 'nonveg' : any(EGG) ? 'egg' : 'veg';
  const said = dish.contains ?? [];
  if (said.includes('fish') || said.includes('shellfish')) diet = 'nonveg';
  else if (said.includes('egg') && diet === 'veg') diet = 'egg';
  if (RANK[dish.diet] > RANK[diet]) diet = dish.diet;
  const allergens = Object.keys(ALLERGENS).filter(k => any(ALLERGENS[k][1]) || dish.contains?.includes(k));
  const kinds = kindsOf(dish);
  return { ...dish, diet, allergens, kinds, types: [...dish.roles.filter(r => r !== 'snack'), ...kinds], jain: dish.jain !== false && diet === 'veg' && !any(ROOTS) && !any(JAIN_ALSO), hay: norm(`${dish.name} ${dish.hi ?? ''} ${dish.alt ?? ''}`) + ',' + food };
}

/** The ingredients that stop a dish from being Jain. */
export const notJain = names => names.filter(name => !tag({ name: '', ingredients: [{ name }], roles: [] }).jain);

/** Allergens a diet already rules out: a veg dish never has egg, fish or shellfish. */
export const RULED_OUT = { veg: ['egg', 'fish', 'shellfish'], egg: ['fish', 'shellfish'], nonveg: [] };

/** Cuisines: full name and short name. A dish with any other region (a user's own) is always planned. */
export const CUISINES = {
  north: ['North Indian', 'North'], west: ['Gujarati, Marathi and Goan', 'West'], east: ['Bengali, Odia and North-East', 'East'], south: ['South Indian', 'South'],
  chinese: ['Indo-Chinese', 'Chinese'], asian: ['Japanese and East Asian', 'East Asian'], italian: ['Italian', 'Italian'], mexican: ['Mexican', 'Mexican'],
  mideast: ['Middle Eastern and Mediterranean', 'Mediterranean'], african: ['African and Caribbean', 'African'], world: ['European and American', 'Western'],
};

export const DEFAULT_RULES = { diet: 'nonveg', jain: false, allergens: [], avoid: [], vegDays: [], regions: ['north', 'west'], treats: false };

/** Does this dish contain, or is it called, this word? Whole words and known other names only. */
export const mentions = (dish, term) => norm(term).trim() !== '' && has(dish.hay, term);

/** Why a dish is not allowed on a day (0 = Monday), or null if it is fine. Without a day, day rules are skipped. */
export function whyNot(dish, rules, day = null) {
  if (RANK[dish.diet] > RANK[rules.diet]) return dish.diet === 'egg' ? 'contains egg' : 'is non-veg';
  if (rules.jain && !dish.jain) return 'is not Jain';
  const a = dish.allergens.find(a => rules.allergens.includes(a));
  if (a) return `contains ${ALLERGENS[a][0].toLowerCase()}`;
  const t = rules.avoid.find(t => mentions(dish, t));
  if (t) return `matches "${t}"`;
  if (day !== null && rules.vegDays.includes(day) && dish.diet !== 'veg') return 'is not allowed on a veg-only day';
  return null;
}

/** Dishes the app never plans by itself: chutneys and pickles, and sweets and fried dishes unless the rules ask for them. */
export const byHandOnly = (dish, rules) => dish.roles.every(r => r === 'extra') ? 'extra' : dish.treat && !rules.treats ? 'treat' : null;

/** Search box: every typed word must start a word in the name, Hindi name, other names or ingredients. */
export function search(dish, query) {
  return norm(query).trim().split(' ').every(w => !w || dish.hay.includes(' ' + w) || sameAs(w).some(t => dish.hay.includes(t)));
}
