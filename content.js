// content.js - Friction-Pay
// Locks "Place order" / "Buy now" buttons on checkout pages and makes you
// earn the purchase with a written justification or a coding challenge.

(() => {
if (window.__frictionPayLoaded) return;
window.__frictionPayLoaded = true;

// --- 1. SETTINGS & STATE ---

const DEFAULT_SETTINGS = {
    enabled: true,
    nightOnly: true,   // only between startHour and endHour
    startHour: 23,     // 11 PM
    endHour: 6         // 6 AM
};
const UNLOCK_MINUTES = 10;
const UNLOCK_KEY = "unlock:" + location.hostname;

let settings = { ...DEFAULT_SETTINGS };
let unlockedUntil = 0;

chrome.storage.sync.get(DEFAULT_SETTINGS).then((saved) => {
    settings = saved;
    scheduleRefresh();
});

chrome.storage.local.get(UNLOCK_KEY).then((saved) => {
    unlockedUntil = saved[UNLOCK_KEY] || 0;
    scheduleRefresh();
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync") {
        for (const [key, { newValue }] of Object.entries(changes)) {
            if (key in DEFAULT_SETTINGS) settings[key] = newValue;
        }
    }
    if (area === "local" && UNLOCK_KEY in changes) {
        unlockedUntil = changes[UNLOCK_KEY].newValue || 0;
    }
    scheduleRefresh();
});

// --- 2. DETECTION LOGIC ---

function isNightTime() {
    const hour = new Date().getHours();
    const { startHour, endHour } = settings;
    // Handles ranges that cross midnight (23 -> 6) and ones that don't (1 -> 5).
    return startHour > endHour
        ? hour >= startHour || hour < endHour
        : hour >= startHour && hour < endHour;
}

function isCheckoutPage() {
    // Checked on every click, so single-page apps that change the URL are covered.
    const url = (location.pathname + location.search + location.hash).toLowerCase();
    return /check-?out|payment|place-?order|\bcart\b|\bbasket\b|\/buy\b/.test(url);
}

function shouldAddFriction() {
    if (!settings.enabled) return false;
    if (settings.nightOnly && !isNightTime()) return false;
    if (Date.now() < unlockedUntil) return false;
    return isCheckoutPage();
}

// Amazon's place-order buttons, plus a text-based fallback for other sites.
const KNOWN_BUY_BUTTONS =
    "#placeYourOrder, #submitOrderButtonId, #bottomSubmitOrderButtonId, " +
    "input[name='placeYourOrder1'], #buy-now-button";
const CLICKABLE = "button, input[type='submit'], input[type='button'], [role='button'], a";
const PURCHASE_PHRASES = [
    /\bplace (your )?order\b/,
    /\bbuy( it)? now\b/,
    /\bpurchase\b/,
    /^pay\b/,
    /\bcomplete (order|purchase|payment)\b/,
    /\bconfirm (order|purchase|payment)\b/,
    /\bproceed to (checkout|payment|pay)\b/,
    /\bcheck ?out\b/
];

function buttonText(el) {
    // textContent (not innerText) avoids forcing a page re-layout on every scan.
    return (el.textContent || el.value || el.getAttribute("aria-label") || "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

function isPurchaseElement(el) {
    if (el.matches(KNOWN_BUY_BUTTONS)) return true;
    const text = buttonText(el);
    // Long text means a big container, not a button label.
    return text.length > 0 && text.length <= 40 && PURCHASE_PHRASES.some(p => p.test(text));
}

function findPurchaseTarget(node) {
    if (!(node instanceof Element)) return null;
    if (node.closest("#friction-pay-overlay")) return null;

    const known = node.closest(KNOWN_BUY_BUTTONS);
    if (known) return known;

    const clickable = node.closest(CLICKABLE);
    return clickable && isPurchaseElement(clickable) ? clickable : null;
}

// --- 3. BLOCKING LOGIC ---
// Listeners sit on window in the capture phase and are added at document_start,
// so they run before the shop's own click handlers. That also covers buttons
// that appear later, every duplicate "Place order" button, and keyboard clicks.

function guardPointer(event) {
    if (!shouldAddFriction() || !findPurchaseTarget(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "click") showFrictionPopup();
}

for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
    window.addEventListener(type, guardPointer, true);
}

// Pressing Enter inside the checkout form submits it without a click.
window.addEventListener("submit", (event) => {
    if (!shouldAddFriction()) return;
    const form = event.target;
    const submitter = event.submitter;
    const isPurchase = submitter
        ? findPurchaseTarget(submitter)
        : [...form.querySelectorAll(CLICKABLE)].some(isPurchaseElement);
    if (!isPurchase) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    showFrictionPopup();
}, true);

// Dim locked buttons so it's obvious they're blocked.
function refreshButtons() {
    const locked = shouldAddFriction();
    document.querySelectorAll(".friction-pay-locked").forEach((el) => {
        if (!locked || !isPurchaseElement(el)) el.classList.remove("friction-pay-locked");
    });
    if (!locked) return;
    document.querySelectorAll(KNOWN_BUY_BUTTONS + ", " + CLICKABLE).forEach((el) => {
        if (!el.closest("#friction-pay-overlay") && isPurchaseElement(el)) {
            el.classList.add("friction-pay-locked");
        }
    });
}

// Pages change constantly, so rescan at most a few times a second.
let refreshTimer = null;
function scheduleRefresh() {
    if (refreshTimer) return;
    refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (document.body) refreshButtons();
    }, 300);
}

function startWatching() {
    new MutationObserver(scheduleRefresh).observe(document.body, { childList: true, subtree: true });
    setInterval(scheduleRefresh, 60 * 1000); // night window starts/ends, unlock expires
    scheduleRefresh();
}

if (document.body) startWatching();
else document.addEventListener("DOMContentLoaded", startWatching);

// --- 4. UI HELPERS ---
// Elements are built with textContent instead of innerHTML, so nothing typed
// or taken from the page can inject HTML into the overlay.

function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (key === "class") el.className = value;
        else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
        else el.setAttribute(key, value);
    }
    for (const child of children) {
        if (child != null) el.append(child);
    }
    return el;
}

let overlay = null;
let box = null;

function showFrictionPopup() {
    if (!overlay) {
        box = h("div", { class: "friction-pay-box", role: "dialog", "aria-modal": "true" });
        overlay = h("div", { id: "friction-pay-overlay" }, box);
        document.documentElement.append(overlay);
        document.addEventListener("keydown", onEscape, true);
    }
    renderMainView();
}

function closePopup() {
    removeSandbox();
    overlay?.remove();
    overlay = box = null;
    document.removeEventListener("keydown", onEscape, true);
}

function onEscape(event) {
    if (event.key === "Escape") closePopup();
}

function setView(...children) {
    box.replaceChildren(...children);
}

function blockPasting(field, messageEl) {
    const stop = (event) => {
        event.preventDefault();
        messageEl.textContent = "Nice try. Copying and pasting is disabled.";
        messageEl.style.color = "#ef4444";
    };
    field.addEventListener("paste", stop);
    field.addEventListener("drop", stop);
    field.addEventListener("beforeinput", (event) => {
        if (event.inputType === "insertFromPaste" || event.inputType === "insertFromDrop") stop(event);
    });
}

function renderMainView() {
    setView(
        h("h1", {}, "🌙 Friction-Pay"),
        h("p", {}, settings.nightOnly
            ? "It's late. Slow down before making this purchase."
            : "Slow down before making this purchase."),
        h("div", { class: "friction-options" },
            h("button", { id: "justifyBtn", onclick: renderJustificationView }, "Write 300 words"),
            h("button", { id: "codeBtn", onclick: renderCodingView }, "Solve 2 coding problems")
        ),
        h("button", { id: "cancelBtn", onclick: closePopup }, "Cancel")
    );
}

// --- 5. THE 300 WORD ESSAY ---

const REQUIRED_WORDS = 300;

function renderJustificationView() {
    const productInput = h("input", { type: "text", id: "fpProduct", placeholder: "What are you buying?", autocomplete: "off" });
    const priceInput = h("input", { type: "text", id: "fpPrice", placeholder: "How much does it cost?", autocomplete: "off" });
    const textarea = h("textarea", { id: "justification", placeholder: "Write your justification..." });
    const wordCount = h("p", { id: "wordCount" }, `0 / ${REQUIRED_WORDS} words`);
    const message = h("p", { id: "validationMessage" });

    blockPasting(textarea, message);

    textarea.addEventListener("input", () => {
        wordCount.textContent = `${getWords(textarea.value).length} / ${REQUIRED_WORDS} words`;
    });

    const submit = () => {
        const result = validateJustification(textarea.value, productInput.value, priceInput.value);
        message.textContent = result.reason;
        message.style.color = result.valid ? "#22c55e" : "#ef4444";
        if (result.valid) setTimeout(unlockPurchase, 800);
    };

    setView(
        h("h2", {}, "Convince Your Future Self"),
        h("div", { class: "fp-fields" }, productInput, priceInput),
        h("div", { class: "questions" },
            h("p", {}, "Explain:"),
            h("ol", {},
                h("li", {}, "Why do you need this item?"),
                h("li", {}, "What problem will it solve?"),
                h("li", {}, "Do you already own something similar?"),
                h("li", {}, "Why do you need it tonight?"),
                h("li", {}, "How will this affect your budget?")
            )
        ),
        textarea,
        wordCount,
        message,
        h("button", { id: "submitJustification", onclick: submit }, "Submit"),
        h("button", { id: "backButton", onclick: renderMainView }, "Back")
    );
    productInput.focus();
}

function getWords(text) {
    return text.toLowerCase().match(/[a-z0-9₹$€£]+/g) || [];
}

function mentions(text, pattern) {
    return pattern.test(text.toLowerCase());
}

function validateJustification(text, product, price) {
    const productWords = getWords(product).filter(w => w.length > 2);
    if (productWords.length === 0) {
        return { valid: false, reason: "Write what you are buying in the first box." };
    }
    if (!/\d/.test(price)) {
        return { valid: false, reason: "Write how much it costs (a number) in the second box." };
    }

    const words = getWords(text);
    if (words.length < REQUIRED_WORDS) {
        return { valid: false, reason: `You have ${words.length} words. You need at least ${REQUIRED_WORDS}.` };
    }

    const counts = {};
    for (const w of words) counts[w] = (counts[w] || 0) + 1;
    const mostRepeated = Math.max(...Object.values(counts));
    if (Object.keys(counts).length < 80 || mostRepeated > words.length * 0.2) {
        return { valid: false, reason: "Your explanation contains too much repetition." };
    }

    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 10);
    if (sentences.length < 5) {
        return { valid: false, reason: "Please write at least 5 proper sentences." };
    }

    const wordSet = new Set(words);
    if (!productWords.some(w => wordSet.has(w))) {
        return { valid: false, reason: "Mention the item you are purchasing." };
    }
    // \b word boundaries: "now" no longer matches inside "know".
    if (!mentions(text, /\b(need|needs|needed|necessary|useful|require[sd]?|problem|solves?|help(s|ful)?)\b/)) {
        return { valid: false, reason: "Explain why you need this item." };
    }
    if (!mentions(text, /\b(currently|already|alternative|instead|current|using|own|have)\b/)) {
        return { valid: false, reason: "Explain what you currently use or own." };
    }
    if (!mentions(text, /\b(tonight|today|now|tomorrow|wait|late|night|urgent)\b/)) {
        return { valid: false, reason: "Explain why you want to buy it tonight." };
    }
    if (!mentions(text, /\b(money|budget|cost|costs|price|expensive|afford|rupees|saving|savings|salary|income|spend|spending)\b|[₹$€£]/)) {
        return { valid: false, reason: "Explain how this affects your budget." };
    }

    return { valid: true, reason: "Your justification passed." };
}

// --- 6. THE CODING CHALLENGE ---
// Answers really run against test cases in a sandboxed extension page
// (sandbox.html). Two problems are picked at random each time.

const PROBLEMS = {
    reverseString: { signature: "reverseString(str)", task: "returns the string reversed." },
    sumArray: { signature: "sumArray(arr)", task: "returns the sum of an array of numbers (0 for an empty array)." },
    countVowels: { signature: "countVowels(str)", task: "returns how many vowels (a, e, i, o, u, any case) are in the string." },
    findMax: { signature: "findMax(arr)", task: "returns the largest number in a non-empty array." },
    isPalindrome: { signature: "isPalindrome(str)", task: "returns true if the string reads the same backwards, ignoring case." }
};

let sandboxFrame = null;
let sandboxReady = null;

function getSandbox() {
    if (!sandboxFrame) {
        sandboxFrame = h("iframe", { src: chrome.runtime.getURL("sandbox.html"), class: "fp-sandbox", tabindex: "-1" });
        sandboxReady = new Promise((resolve) => sandboxFrame.addEventListener("load", resolve, { once: true }));
        overlay.append(sandboxFrame);
    }
    return sandboxReady;
}

function removeSandbox() {
    sandboxFrame?.remove();
    sandboxFrame = sandboxReady = null;
}

async function runInSandbox(code, names) {
    await getSandbox();
    const frame = sandboxFrame;
    const id = Math.random().toString(36).slice(2);

    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            window.removeEventListener("message", onMessage);
            removeSandbox(); // also stops code stuck in an infinite loop
            resolve({ passed: false, message: "Your code took too long (infinite loop?). Try again." });
        }, 4000);

        function onMessage(event) {
            // Only trust replies that really come from the sandbox frame.
            if (event.source !== frame.contentWindow) return;
            if (!event.data || event.data.type !== "friction-pay-result" || event.data.id !== id) return;
            clearTimeout(timer);
            window.removeEventListener("message", onMessage);
            resolve(event.data);
        }

        window.addEventListener("message", onMessage);
        frame.contentWindow.postMessage({ type: "friction-pay-run", id, code, names }, "*");
    });
}

function renderCodingView() {
    const names = Object.keys(PROBLEMS).sort(() => Math.random() - 0.5).slice(0, 2);
    const starter = names
        .map(n => `function ${PROBLEMS[n].signature} {\n  \n}`)
        .join("\n\n");

    const editor = h("textarea", { id: "codeEditor", spellcheck: "false" });
    editor.value = starter;
    const message = h("p", { id: "codeValidationMessage" });
    blockPasting(editor, message);

    // Tab inserts spaces instead of leaving the editor.
    editor.addEventListener("keydown", (event) => {
        if (event.key !== "Tab") return;
        event.preventDefault();
        editor.setRangeText("  ", editor.selectionStart, editor.selectionEnd, "end");
    });

    const runBtn = h("button", { id: "runCodeBtn" }, "Run Code & Submit");
    runBtn.addEventListener("click", async () => {
        runBtn.disabled = true;
        message.textContent = "Running tests...";
        message.style.color = "#a0a0a0";
        const result = await runInSandbox(editor.value, names);
        message.textContent = (result.passed ? "✅ " : "❌ ") + result.message;
        message.style.color = result.passed ? "#22c55e" : "#ef4444";
        runBtn.disabled = false;
        if (result.passed) setTimeout(unlockPurchase, 1000);
    });

    setView(
        h("h2", {}, "Coding Challenge 👩‍💻"),
        h("p", {}, "Solve these 2 problems in JavaScript to unlock your purchase."),
        h("div", { class: "questions" },
            ...names.flatMap((n, i) => [
                h("p", { class: "fp-problem-title" }, `Problem ${i + 1}:`),
                h("p", {}, "Write a function ", h("code", {}, PROBLEMS[n].signature), " that " + PROBLEMS[n].task)
            ])
        ),
        editor,
        message,
        runBtn,
        h("button", { id: "backButtonCode", onclick: () => { removeSandbox(); renderMainView(); } }, "Back")
    );
    getSandbox();
    editor.focus();
}

// --- 7. UNLOCKING ---

function unlockPurchase() {
    unlockedUntil = Date.now() + UNLOCK_MINUTES * 60 * 1000;
    // Saved per site, so it lasts through the rest of the checkout pages.
    chrome.storage.local.set({ [UNLOCK_KEY]: unlockedUntil });
    closePopup();
    refreshButtons();
    showToast(`🌙 Purchase unlocked for ${UNLOCK_MINUTES} minutes. Click the button again to continue.`);
}

function showToast(text) {
    const toast = h("div", { id: "friction-pay-toast" }, text);
    document.documentElement.append(toast);
    setTimeout(() => toast.remove(), 5000);
}

})();
