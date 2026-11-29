// validator.js - Decides whether a reason for buying something is valid.
// Shared by the extension (content.js) and the website demo (index.html).
// Everything runs locally: no reason ever leaves your browser.

const FrictionPayValidator = (() => {
    const MIN_WORDS = 40;
    const MIN_SENTENCES = 3;

    const NEED = /\b(need|needs|needed|necessary|essential|require[sd]?|problem|solves?|fix(es)?|replace|replacing|broken|broke|stopped working|for (my )?(work|college|class|exam|job|study|studies|health|school))\b/;
    const NOW_OR_ALREADY = /\b(tonight|today|tomorrow|wait|urgent|deadline|already|currently|instead|alternative|own|have|using|old one)\b/;
    const MONEY = /\b(budget|afford|money|cost|costs|price|expensive|cheap|saving|savings|saved|salary|income|spend|spending|rupees|rs)\b|[₹$€£]/;
    const IMPULSE = /\b(bored|just because|why not|looks cool|looked cool|felt like it|just want(ed)?|it'?s on sale|treat myself|everyone has)\b/;

    function words(text) {
        return text.toLowerCase().match(/[a-z0-9₹$€£']+/g) || [];
    }

    // Returns { valid, problems: [..] }. Each problem is a short, friendly sentence.
    function check(product, reason) {
        const problems = [];
        const text = reason.toLowerCase();
        const list = words(reason);
        const productWords = words(product).filter(w => w.length > 2);

        if (productWords.length === 0) {
            problems.push("Say what you're buying in the first box.");
        }

        if (list.length < MIN_WORDS) {
            problems.push(`Write at least ${MIN_WORDS} words. You have ${list.length}.`);
            return { valid: false, problems };
        }

        const unique = new Set(list).size;
        const noVowel = list.filter(w => /[a-z]/.test(w) && !/[aeiouy]/.test(w)).length;
        if (unique < list.length * 0.45 || noVowel > list.length * 0.25) {
            problems.push("Your reason looks like random or repeated text. Write it properly.");
            return { valid: false, problems };
        }

        const sentences = reason.split(/[.!?]+/).filter(s => s.trim().split(/\s+/).length >= 4);
        if (sentences.length < MIN_SENTENCES) {
            problems.push(`Write at least ${MIN_SENTENCES} full sentences.`);
        }

        if (productWords.length && !productWords.some(w => list.includes(w))) {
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

    return { check, words, MIN_WORDS };
})();
