// validator.js - Decides whether a reason for buying something is valid.
// Shared by the extension (content.js) and the website demo (index.html).
// Everything runs locally: no reason ever leaves your browser.
// Understands English, Hindi (देवनागरी) and common Hinglish words.

// Assigned (not "const") so the extension can safely re-inject this file into
// tabs that were already open when it was installed or updated.
globalThis.FrictionPayValidator = (() => {
    const MIN_WORDS = 40;
    const MIN_SENTENCES = 3;

    // English/Hinglish use word boundaries; Hindi doesn't have \b support in JS
    // regex, so the Devanagari words are matched on their own.
    const NEED = /\b(need|needs|needed|necessary|essential|require[sd]?|problem|solves?|fix(es)?|replace|replacing|broken|broke|stopped working|for (my )?(work|college|class|exam|job|study|studies|health|school)|zaroorat|zarurat|chahiye|kharab|toot gaya|tut gaya)\b|ज़रूरत|जरूरत|आवश्यक|चाहिए|टूट|खराब|ख़राब|बदलना|पढ़ाई|कॉलेज|परीक्षा|नौकरी|काम के लिए/;
    const NOW_OR_ALREADY = /\b(tonight|today|tomorrow|wait|urgent|deadline|already|currently|instead|alternative|own|have|using|old one|aaj|kal|abhi|turant|purana|purani)\b|आज|कल|अभी|तुरंत|पहले से|पुराना|पुरानी|इंतज़ार|इंतजार|फ़िलहाल|फिलहाल/;
    const MONEY = /\b(budget|afford|money|cost|costs|price|expensive|cheap|saving|savings|saved|salary|income|spend|spending|rupees|rupaye|rs|inr|paise|paisa|kharcha|bachat)\b|[₹$€£]|बजट|पैसे|पैसा|कीमत|क़ीमत|दाम|रुपये|रुपए|बचत|खर्च|ख़र्च|सस्ता|महंगा|महँगा|सैलरी|कमाई/;
    // "I don't just want it" is not an impulse, so a "not/don't/never" right
    // before the phrase cancels it.
    const IMPULSE = /(?<!(\bnot|n't|\bnever|\bno) )\b(bored|just because|why not|looks cool|looked cool|felt like it|just want(ed)?|it'?s on sale|treat myself|everyone has|mann kiya|bas aise hi)\b|बोर|बस ऐसे ही|मन किया|सेल में|सेल पर/;

    // Words that say nothing about *what* is being bought.
    const FILLER = new Set(["the", "a", "an", "and", "for", "of", "my", "new", "pair", "set", "with", "to", "in", "on", "one", "buy", "buying"]);

    function words(text) {
        // Letters (any script, with their accent/vowel marks), digits and money symbols.
        return String(text).toLowerCase().match(/[\p{L}\p{M}\p{N}₹$€£']+/gu) || [];
    }

    // Count sentences without being fooled by "Rs. 1,299.50", "e.g." or "etc.".
    function countSentences(text) {
        const cleaned = String(text)
            .replace(/\b(rs|inr|approx|etc|e\.g|i\.e|no|mr|mrs|ms|dr|vs|st)\./gi, "$1")
            .replace(/(\d)\.(\d)/g, "$1$2");
        return cleaned
            .split(/[.!?।]+/)
            .filter(s => s.trim().split(/\s+/).filter(Boolean).length >= 4)
            .length;
    }

    // "headphones" in the product box should match "headphone" in the reason.
    function sameWord(a, b) {
        if (a === b) return true;
        if (a.length < 4 || b.length < 4) return false;
        const stem = Math.max(4, Math.min(a.length, b.length) - 2);
        return a.slice(0, stem) === b.slice(0, stem);
    }

    // Returns { valid, problems: [..] }. Each problem is a short, friendly sentence.
    function check(product, reason) {
        product = String(product ?? "");
        reason = String(reason ?? "");
        const problems = [];
        const text = reason.toLowerCase();
        const list = words(reason);
        // Two-letter products ("TV", "AC") count too.
        const productWords = words(product).filter(w => w.length >= 2 && !FILLER.has(w));

        if (productWords.length === 0) {
            problems.push("Say what you're buying in the first box.");
        }

        if (list.length < MIN_WORDS) {
            problems.push(`Write at least ${MIN_WORDS} words. You have ${list.length}.`);
            return { valid: false, problems };
        }

        const unique = new Set(list).size;
        // Only English-looking words can be "missing vowels"; Hindi words are skipped.
        const latin = list.filter(w => /^[a-z']+$/.test(w));
        const noVowel = latin.filter(w => !/[aeiouy]/.test(w)).length;
        if (unique < list.length * 0.45 || noVowel > list.length * 0.25) {
            problems.push("Your reason looks like random or repeated text. Write it properly.");
            return { valid: false, problems };
        }

        if (countSentences(reason) < MIN_SENTENCES) {
            problems.push(`Write at least ${MIN_SENTENCES} full sentences.`);
        }

        if (productWords.length && !productWords.some(p => list.some(w => sameWord(p, w)))) {
            problems.push(`Mention the product ("${product.trim()}") in your reason.`);
        }

        if (!NEED.test(text)) {
            problems.push("Explain why you actually need it, or what problem it solves.");
        }

        if (!NOW_OR_ALREADY.test(text)) {
            problems.push("Say why it can't wait until tomorrow, or what you use right now instead.");
        }

        if (!MONEY.test(text)) {
            problems.push("Say how this purchase fits your budget.");
        }

        if (IMPULSE.test(text)) {
            problems.push("Parts of this sound like an impulse (\"just want\", \"on sale\", \"bored\"), not a need.");
        }

        return { valid: problems.length === 0, problems };
    }

    return { check, words, countSentences, MIN_WORDS };
})();
