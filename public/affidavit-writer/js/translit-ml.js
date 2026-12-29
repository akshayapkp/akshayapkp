/* English -> Malayalam transliteration, fully client-side.
 *
 * Privacy: customer names/addresses typed in the Affidavit Writer must
 * never leave the browser. This module replaces the old flow that sent
 * every typed word to Google Input Tools and, on failure, to
 * akshayaapp.com. It makes NO network calls: suggestions come from a
 * built-in dictionary of common Kerala Muslim/Hindu/Christian names,
 * Malappuram-area place names and house-name suffixes, plus a
 * rule-based phonetic converter (promoted from the old offline
 * fallback in affidavit-generator.js) that also produces spelling
 * variants (long o/e, ഷ/ശ, ട്ട/ത്ത, റ/ര, ഞ്ഞ/ഞ്ച ...) so staff can
 * pick the spelling that matches the customer's documents, exactly
 * like the old suggestion popup.
 *
 * Browser: window.AFF_TRANSLIT = { suggest(word) -> [ml, ...], convert(word) }
 * Node (tests): module.exports = same object.
 */
(function (root, factory) {
	'use strict';
	var api = factory();
	if (typeof module !== 'undefined' && module.exports) module.exports = api;
	root.AFF_TRANSLIT = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
	'use strict';

	/* ---- dictionary: common names / places / words (first = best) ---- */
	var DICT = {
		/* Muslim names */
		abdul: ['അബ്ദുൽ'], rahman: ['റഹ്മാൻ'], rahim: ['റഹീം'], muhammed: ['മുഹമ്മദ്'],
		mohammed: ['മുഹമ്മദ്'], muhammad: ['മുഹമ്മദ്'], mohamed: ['മുഹമ്മദ്'], muhamad: ['മുഹമ്മദ്'],
		fathima: ['ഫാത്തിമ'], fatima: ['ഫാത്തിമ'], aisha: ['ആയിഷ', 'ഐഷ'], ayisha: ['ആയിഷ', 'ഐഷ'],
		khadeeja: ['ഖദീജ'], khadija: ['ഖദീജ'], zainab: ['സൈനബ്'], sainaba: ['സൈനബ'],
		ibrahim: ['ഇബ്രാഹിം'], ibraheem: ['ഇബ്രാഹിം'], ismail: ['ഇസ്മായിൽ'], ismayil: ['ഇസ്മായിൽ'],
		yusuf: ['യൂസുഫ്'], yoosuf: ['യൂസുഫ്'], sulaiman: ['സുലൈമാൻ'], suliman: ['സുലൈമാൻ'],
		kareem: ['കരീം'], karim: ['കരീം'], hameed: ['ഹമീദ്'], hamid: ['ഹമീദ്'],
		rasheed: ['റഷീദ്'], rashid: ['റഷീദ്'], shameer: ['ശമീർ'], shamir: ['ശമീർ'],
		nabeel: ['നബീൽ'], nabil: ['നബീൽ'], saleem: ['സലീം'], salim: ['സലീം'],
		jameela: ['ജമീല'], jamila: ['ജമീല'], safiya: ['സഫിയ'], safia: ['സഫിയ'],
		mariyam: ['മറിയം'], mariam: ['മറിയം'], maryam: ['മറിയം'], kunju: ['കുഞ്ഞു'],
		moideen: ['മൊയ്തീൻ'], moidheen: ['മൊയ്തീൻ'], koya: ['കോയ'], haji: ['ഹാജി'],
		ummer: ['ഉമ്മർ'], umar: ['ഉമർ'], ali: ['അലി'], aboobacker: ['അബൂബക്കർ'],
		abubacker: ['അബൂബക്കർ'], siddique: ['സിദ്ദീഖ്'], sidique: ['സിദ്ദീഖ്'],
		ashraf: ['അഷ്റഫ്'], anvar: ['അൻവർ'], anwar: ['അൻവർ'], noushad: ['നൗഷാദ്'],
		naushad: ['നൗഷാദ്'], riyas: ['റിയാസ്'], firoz: ['ഫിറോസ്'], feroz: ['ഫിറോസ്'],
		haris: ['ഹാരിസ്'], hariz: ['ഹാരിസ്'], thajudeen: ['താജുദ്ദീൻ'], tajudeen: ['താജുദ്ദീൻ'],
		irfan: ['ഇർഫാൻ'], irshad: ['ഇർഷാദ്'], shahid: ['ഷാഹിദ്'], shahida: ['ഷാഹിദ'],
		shaheed: ['ഷഹീദ്'], nasar: ['നാസർ'], nazar: ['നാസർ'], basheer: ['ബഷീർ'],
		bashir: ['ബഷീർ'], majeed: ['മജീദ്'], majid: ['മജീദ്'], rafeeq: ['റഫീഖ്'],
		rafique: ['റഫീഖ്'], shafi: ['ഷാഫി'], shafeeq: ['ഷഫീഖ്'], haneefa: ['ഹനീഫ'],
		hanifa: ['ഹനീഫ'], latheef: ['ലത്തീഫ്'], latif: ['ലത്തീഫ്'], muneer: ['മുനീർ'],
		munir: ['മുനീർ'], naseer: ['നസീർ'], nasir: ['നസീർ'], shakeel: ['ഷക്കീൽ'],
		sameer: ['സമീർ'], samir: ['സമീർ'], jaleel: ['ജലീൽ'], jalil: ['ജലീൽ'],
		khalid: ['ഖാലിദ്'], khaleel: ['ഖലീൽ'], usman: ['ഉസ്മാൻ'], uthman: ['ഉസ്മാൻ'],
		hamza: ['ഹംസ'], hamsa: ['ഹംസ'], bilal: ['ബിലാൽ'], faisal: ['ഫൈസൽ'],
		anees: ['അനീസ്'], anis: ['അനീസ്'], jaseela: ['ജസീല'], raseena: ['റസീന'],
		ruksana: ['റുക്സാന'], shabeena: ['ഷബീന'], sabeena: ['സബീന'], naseema: ['നസീമ'],
		haseena: ['ഹസീന'], rameesa: ['റമീസ'], shahina: ['ഷാഹിന'], farzana: ['ഫർസാന'],
		ayub: ['അയ്യൂബ്'], ayyoob: ['അയ്യൂബ്'], yakub: ['യാക്കൂബ്'], yacoob: ['യാക്കൂബ്'],
		ismath: ['ഇസ്മത്'], ismat: ['ഇസ്മത്'], allah: ['അല്ലാഹ്'], musliyar: ['മുസ്ലിയാർ'],
		moulavi: ['മൗലവി'], usthad: ['ഉസ്താദ്'], thangal: ['തങ്ങൾ'], bava: ['ബാവ'],
		saidalavi: ['സൈദലവി'], alavi: ['അലവി'], hydru: ['ഹൈദ്രു'], hyder: ['ഹൈദർ'],
		pocker: ['പോക്കർ'], pokker: ['പോക്കർ'], mammu: ['മമ്മു'], mamu: ['മാമു'],
		kunhali: ['കുഞ്ഞാലി'], kunhammed: ['കുഞ്ഞഹമ്മദ്'], kunjimon: ['കുഞ്ഞിമോൻ'],
		/* Hindu / Christian names */
		rajan: ['രാജൻ'], kumar: ['കുമാർ'], suresh: ['സുരേഷ്'], ramesh: ['രമേഷ്'],
		ganesh: ['ഗണേഷ്'], mahesh: ['മഹേഷ്'], rajesh: ['രാജേഷ്'], krishna: ['കൃഷ്ണ'],
		krishnan: ['കൃഷ്ണൻ'], lakshmi: ['ലക്ഷ്മി'], devi: ['ദേവി'], anitha: ['അനിത'],
		anita: ['അനിത'], sunitha: ['സുനിത'], geetha: ['ഗീത'], seetha: ['സീത'],
		radha: ['രാധ'], gopalan: ['ഗോപാലൻ'], gopal: ['ഗോപാൽ'], narayanan: ['നാരായണൻ'],
		bhaskaran: ['ഭാസ്കരൻ'], damodaran: ['ദാമോദരൻ'], vasudevan: ['വാസുദേവൻ'],
		sankaran: ['ശങ്കരൻ'], shankaran: ['ശങ്കരൻ'], balan: ['ബാലൻ'], mohanan: ['മോഹനൻ'],
		sudhakaran: ['സുധാകരൻ'], vijayan: ['വിജയൻ'], vijay: ['വിജയ്'], ajith: ['അജിത്'],
		ajit: ['അജിത്'], sreejith: ['ശ്രീജിത്ത്'], renjith: ['രഞ്ജിത്ത്'], ranjith: ['രഞ്ജിത്ത്'],
		manoj: ['മനോജ്'], santhosh: ['സന്തോഷ്'], santosh: ['സന്തോഷ്'], satheesh: ['സതീഷ്'],
		ratheesh: ['രതീഷ്'], pradeep: ['പ്രദീപ്'], deepak: ['ദീപക്'], anil: ['അനിൽ'],
		sunil: ['സുനിൽ'], saji: ['സജി'], shaji: ['ഷാജി'], kalyan: ['കല്യാൺ'], puthan: ['പുത്തൻ'], puthen: ['പുത്തൻ'], thazhe: ['താഴെ'], sajin: ['സജിൻ'], biju: ['ബിജു'], babu: ['ബാബു'],
		raju: ['രാജു'], saju: ['സാജു', 'സജു'], shaju: ['ഷാജു'], jose: ['ജോസ്'],
		joseph: ['ജോസഫ്'], thomas: ['തോമസ്'], george: ['ജോർജ്'], john: ['ജോൺ'],
		mathew: ['മാത്യു'], matthew: ['മാത്യു'], antony: ['ആന്റണി'], anthony: ['ആന്റണി'],
		francis: ['ഫ്രാൻസിസ്'], sebastian: ['സെബാസ്റ്റ്യൻ'], varghese: ['വർഗീസ്'],
		kurian: ['കുര്യൻ'], chacko: ['ചാക്കോ'], ouseph: ['ഔസേപ്പ്'], devassia: ['ദേവസ്യ'],
		mary: ['മേരി'], annamma: ['അന്നമ്മ'], sosamma: ['ശോശാമ്മ'], elizabeth: ['എലിസബത്ത്'],
		nair: ['നായർ'], menon: ['മേനോൻ'], pillai: ['പിള്ള'], panicker: ['പണിക്കർ'],
		namboothiri: ['നമ്പൂതിരി'], nambiar: ['നമ്പ്യാർ'], iyer: ['അയ്യർ'], varma: ['വർമ'],
		swamy: ['സ്വാമി'], das: ['ദാസ്'], lal: ['ലാൽ'], chandran: ['ചന്ദ്രൻ'],
		/* places (Malappuram / Kerala) */
		pookiparamb: ['പൂക്കിപ്പറമ്പ്'], pookiparambu: ['പൂക്കിപ്പറമ്പ്'], pookkiparamb: ['പൂക്കിപ്പറമ്പ്'],
		malappuram: ['മലപ്പുറം'], kozhikode: ['കോഴിക്കോട്'], palakkad: ['പാലക്കാട്'],
		thrissur: ['തൃശൂർ'], ernakulam: ['എറണാകുളം'], kottayam: ['കോട്ടയം'],
		alappuzha: ['ആലപ്പുഴ'], kannur: ['കണ്ണൂർ'], kasaragod: ['കാസർഗോഡ്'],
		wayanad: ['വയനാട്'], idukki: ['ഇടുക്കി'], pathanamthitta: ['പത്തനംതിട്ട'],
		thiruvananthapuram: ['തിരുവനന്തപുരം'], kollam: ['കൊല്ലം'], vengara: ['വേങ്ങര'],
		tirur: ['തിരൂർ'], manjeri: ['മഞ്ചേരി'], perinthalmanna: ['പെരിന്തൽമണ്ണ'],
		ponnani: ['പൊന്നാനി'], kottakkal: ['കോട്ടക്കൽ'], tanur: ['താനൂർ'],
		parappanangadi: ['പരപ്പനങ്ങാടി'], kondotty: ['കൊണ്ടോട്ടി'], nilambur: ['നിലമ്പൂർ'],
		wandoor: ['വണ്ടൂർ'], edappal: ['എടപ്പാൾ'], valanchery: ['വളാഞ്ചേരി'],
		kuttippuram: ['കുറ്റിപ്പുറം'], angadippuram: ['അങ്ങാടിപ്പുറം'], mankada: ['മങ്കട'],
		melattur: ['മേലാറ്റൂർ'], pandikkad: ['പാണ്ടിക്കാട്'], areekode: ['അരീക്കോട്'],
		vazhakkad: ['വാഴക്കാട്'], chemmad: ['ചെമ്മാട്'], thenhipalam: ['തേഞ്ഞിപ്പലം'],
		feroke: ['ഫറോക്ക്'], ramanattukara: ['രാമനാട്ടുകര'], beypore: ['ബേപ്പൂർ'],
		chaliyam: ['ചാലിയം'], kerala: ['കേരളം'], india: ['ഇന്ത്യ'], parambil: ['പറമ്പിൽ'],
		/* common affidavit words */
		veedu: ['വീട്'], ward: ['വാർഡ്'], panchayat: ['പഞ്ചായത്ത്'], panchayath: ['പഞ്ചായത്ത്'],
		village: ['വില്ലേജ്'], taluk: ['താലൂക്ക്'], district: ['ജില്ല'], post: ['പോസ്റ്റ്'],
		house: ['ഹൗസ്'], father: ['അച്ഛൻ'], mother: ['അമ്മ'], husband: ['ഭർത്താവ്'],
		wife: ['ഭാര്യ'], son: ['മകൻ'], daughter: ['മകൾ'], brother: ['സഹോദരൻ'],
		sister: ['സഹോദരി'], muslim: ['മുസ്ലിം'], hindu: ['ഹിന്ദു'], christian: ['ക്രിസ്ത്യൻ'],
		islam: ['ഇസ്ലാം'], ration: ['റേഷൻ'], aadhaar: ['ആധാർ'], aadhar: ['ആധാർ'],
		passport: ['പാസ്പോർട്ട്'], certificate: ['സർട്ടിഫിക്കറ്റ്'], school: ['സ്കൂൾ'],
		college: ['കോളേജ്'], hospital: ['ആശുപത്രി', 'ഹോസ്പിറ്റൽ'], police: ['പോലീസ്'],
		station: ['സ്റ്റേഷൻ'], office: ['ഓഫീസ്'], bank: ['ബാങ്ക്'], road: ['റോഡ്'],
		junction: ['ജംഗ്ഷൻ'], town: ['ടൗൺ'], market: ['മാർക്കറ്റ്'], masjid: ['മസ്ജിദ്'],
		church: ['ചർച്ച്', 'പള്ളി'], temple: ['അമ്പലം', 'ക്ഷേത്രം'], mosque: ['പള്ളി', 'മസ്ജിദ്']
	};

	/* suffixes that join onto a name/house name typed as one word */
	var SUFFIX = [
		['parambil', 'പറമ്പിൽ'], ['veettil', 'വീട്ടിൽ'], ['purayil', 'പുരയിൽ'],
		['kandathil', 'കണ്ടത്തിൽ'], ['thodiyil', 'തൊടിയിൽ'], ['kulathil', 'കുളത്തിൽ'],
		['mannil', 'മണ്ണിൽ'], ['chalil', 'ചാലിൽ'], ['poyil', 'പൊയിൽ'],
		['kunnath', 'കുന്നത്ത്'], ['meethal', 'മീത്തൽ'], ['thil', 'ത്തിൽ'],
		['kutty', 'കുട്ടി'], ['kunju', 'കുഞ്ഞു'], ['amma', 'അമ്മ'], ['achan', 'അച്ചൻ'],
		['udeen', 'ഉദ്ദീൻ'], ['uddin', 'ഉദ്ദീൻ'], ['ulla', 'ഉള്ള'], ['bhai', 'ഭായ്'],
		['ikka', 'ഇക്ക'], ['itha', 'ഇത്ത'], ['umma', 'ഉമ്മ'], ['appan', 'അപ്പൻ'],
		['chettan', 'ചേട്ടൻ'], ['ettan', 'ഏട്ടൻ'], ['nair', 'നായർ'], ['menon', 'മേനോൻ'],
		['pillai', 'പിള്ള'], ['thangal', 'തങ്ങൾ'], ['musliyar', 'മുസ്ലിയാർ'],
		['moulavi', 'മൗലവി'], ['koya', 'കോയ'], ['haji', 'ഹാജി'], ['kumar', 'കുമാർ'],
		['das', 'ദാസ്'], ['raj', 'രാജ്'], ['lal', 'ലാൽ'], ['man', 'മാൻ'], ['deen', 'ദീൻ'], ['yil', 'യിൽ']
	];
	/* prefixes typed joined to the next name, e.g. abdulrahman */
	var PREFIX = [
		['abdul', 'അബ്ദുൽ'], ['muhammed', 'മുഹമ്മദ്'], ['mohammed', 'മുഹമ്മദ്']
	];

	var IND = { a: 'അ', aa: 'ആ', i: 'ഇ', ee: 'ഈ', u: 'ഉ', oo: 'ഊ', e: 'എ', ae: 'ഏ', ai: 'ഐ', o: 'ഒ', oa: 'ഓ', au: 'ഔ' };
	var MAT = { a: '', aa: 'ാ', i: 'ി', ee: 'ീ', u: 'ു', oo: 'ൂ', e: 'െ', ae: 'േ', ai: 'ൈ', o: 'ൊ', oa: 'ോ', au: 'ൗ' };
	var VOW = ['aa', 'ee', 'oo', 'ii', 'uu', 'ae', 'ai', 'oa', 'au', 'ou', 'ea', 'a', 'i', 'u', 'e', 'o'];
	var VOW_NORM = { ii: 'ee', uu: 'oo', ou: 'au', ea: 'ee' };
	var CHILLU = { 'ന': 'ൻ', 'ല': 'ൽ', 'ര': 'ർ', 'ണ': 'ൺ', 'ള': 'ൾ' };

	function consonants(opts) {
		return {
			'chh': 'ഛ', 'ksh': 'ക്ഷ', 'nj': opts.nja ? 'ഞ്ഞ' : 'ഞ്ച', 'ng': 'ങ്ങ',
			'ch': 'ച', 'kh': 'ഖ', 'gh': 'ഘ', 'jh': 'ഝ', 'th': opts.tha ? 'ഥ' : 'ത',
			'dh': 'ധ', 'bh': 'ഭ', 'ph': 'ഫ', 'zh': 'ഴ', 'sh': opts.sha ? 'ഷ' : 'ശ',
			'nk': 'ങ്ക', 'mb': 'മ്പ', 'mp': 'മ്പ', 'nd': opts.nda ? 'ന്ദ' : 'ണ്ട',
			'nt': opts.nta ? 'ന്ത' : 'ന്റ', 'nch': 'ഞ്ച', 'nth': 'ന്ത', 'ndh': 'ന്ധ',
			'k': 'ക', 'g': 'ഗ', 'c': opts.ca ? 'സ' : 'ക', 'j': 'ജ',
			'T': 'ട', 't': opts.retroT ? 'ട' : 'ത', 'D': 'ഡ', 'd': opts.retroD ? 'ഡ' : 'ദ',
			'N': 'ണ', 'n': opts.retroN ? 'ണ' : 'ന', 'p': 'പ', 'f': 'ഫ',
			'b': 'ബ', 'm': 'മ', 'y': 'യ', 'r': opts.ra ? 'റ' : 'ര', 'R': 'റ',
			'l': 'ല', 'L': 'ള', 'v': 'വ', 'w': 'വ', 'S': 'ഷ', 's': 'സ',
			'h': 'ഹ', 'q': opts.qa ? 'ഖ' : 'ക', 'x': 'ക്സ', 'z': opts.za ? 'ഷ' : 'സ'
		};
	}

	function convert(word, opts) {
		opts = opts || {};
		var CON = consonants(opts);
		var CONK = Object.keys(CON).sort(function (a, b) { return b.length - a.length; });
		var w = String(word || '');
		var out = '', i = 0, lastCon = false;

		function vowelAt(pos) {
			var low = w.substr(pos).toLowerCase();
			for (var j = 0; j < VOW.length; j++) {
				if (low.indexOf(VOW[j]) === 0) {
					var v = VOW_NORM[VOW[j]] || VOW[j];
					if (v === 'o' && opts.longO) v = 'oa';
					if (v === 'e' && opts.longE) v = 'ae';
					if (v === 'a' && opts.longA) v = 'aa';
					return { key: v, len: VOW[j].length };
				}
			}
			return null;
		}
		function consAt(pos) {
			for (var k = 0; k < CONK.length; k++) {
				var seg = w.substr(pos, CONK[k].length);
				if (pos === 0 && CONK[k].length === 1 && CONK[k] !== CONK[k].toLowerCase()) continue;
				if (seg === CONK[k] || seg.toLowerCase() === CONK[k]) {
					/* 'ng'/'nj'/'nk' clusters only bind before a vowel;
					   word-finally they are ങ്/ഞ്ച്/ങ്ക്, handled below. */
					return { key: CONK[k], ch: CON[CONK[k]] };
				}
			}
			return null;
		}

		while (i < w.length) {
			var v = vowelAt(i);
			if (v) {
				out += lastCon ? MAT[v.key] : IND[v.key];
				lastCon = false;
				i += v.len;
				continue;
			}
			var c = consAt(i);
			if (!c) { out += w[i]; i++; lastCon = false; continue; }
			var after = i + c.key.length;
			var nv = vowelAt(after);
			var final = !nv && after >= w.length;

			/* anusvara: m/n before another consonant (hamza -> ഹംസ) */
			if ((c.key === 'm' || c.key === 'n') && !nv && after < w.length) {
				var nc = consAt(after);
				var anusvara = c.key === 'm'
					? (nc && 'bmpm'.indexOf(nc.key) === -1 && nc.key.length === 1)
					: (nc && (nc.key === 's' || nc.key === 'z' || nc.key === 'sh'));
				if (anusvara) {
					if (lastCon) out += '്';
					out += 'ം';
					i = after;
					lastCon = false;
					continue;
				}
			}
			if (lastCon) out += '്';
			i = after;
			if (final) {
				if (c.key === 'ng') out += 'ങ്';
				else if (CHILLU[c.ch]) out += CHILLU[c.ch];
				else if (c.ch === 'മ') out += 'ം';
				else out += c.ch + '്';
				lastCon = false;
			} else {
				out += c.ch;
				lastCon = true;
			}
		}
		return out;
	}

	function suggest(word) {
		var raw = String(word || '');
		var low = raw.toLowerCase();
		var list = [];
		function push(x) { if (x && list.indexOf(x) === -1 && list.length < 4) list.push(x); }

		if (DICT[low]) DICT[low].forEach(push);

		/* joined suffix / prefix names: abdulkutty, karimparambil ... */
		for (var s = 0; s < SUFFIX.length; s++) {
			var suf = SUFFIX[s][0];
			var minHead = /^(itha|ikka|umma|appan|ettan|thil)$/.test(suf) ? 3 : 2;
			if (low.length >= suf.length + minHead && low.slice(-suf.length) === suf) {
				var head = low.slice(0, -suf.length);
				push((DICT[head] ? DICT[head][0] : convert(head)) + SUFFIX[s][1]);
				break;
			}
		}
		for (var p = 0; p < PREFIX.length; p++) {
			var pre = PREFIX[p][0];
			if (low.length > pre.length + 2 && low.indexOf(pre) === 0) {
				var tail = low.slice(pre.length);
				push(PREFIX[p][1] + (DICT[tail] ? DICT[tail][0] : convert(tail)));
				break;
			}
		}

		/* rule-based spellings + variants, best first */
		push(convert(raw));
		if (/[oe]/i.test(raw)) push(convert(raw, { longO: true, longE: true }));
		if (/sh/i.test(raw)) push(convert(raw, { sha: true }));
		if (/tt/i.test(raw)) push(convert(raw, { retroT: true }));
		if (/nn/i.test(raw)) push(convert(raw, { retroN: true }));
		if (/d(?!h)/i.test(raw)) push(convert(raw, { retroD: true }));
		if (/nj|nd|nt/i.test(raw)) push(convert(raw, { nja: true, nda: true, nta: true }));
		if (/r/i.test(raw)) push(convert(raw, { ra: true }));
		if (/a/i.test(raw)) push(convert(raw, { longA: true }));
		return list;
	}

	return { suggest: suggest, convert: convert, _dictSize: Object.keys(DICT).length };
});
