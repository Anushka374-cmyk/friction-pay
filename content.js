// content.js - Friction-Pay
// At night, stops "Proceed to pay" / "Place order" / "Pay now" clicks on any
// website and asks for a reason first (popup lives in overlay.js, the
// reason check in validator.js). A valid reason continues the purchase.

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
let pending = null; // the click or form submit we stopped, to replay after a valid reason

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

// --- 2. WHEN TO STEP IN ---

function isNightTime() {
    const hour = new Date().getHours();
    const { startHour, endHour } = settings;
    // Handles ranges that cross midnight (23 -> 6) and ones that don't (1 -> 5).
    return startHour > endHour
        ? hour >= startHour || hour < endHour
        : hour >= startHour && hour < endHour;
}

function isActive() {
    if (!settings.enabled) return false;
    if (settings.nightOnly && !isNightTime()) return false;
    return Date.now() >= unlockedUntil;
}

function isCheckoutPage() {
    const url = (location.pathname + location.search + location.hash).toLowerCase();
    return /check-?out|payment|place-?order|\bcart\b|\bbasket\b|\/buy\b/.test(url);
}

// --- 3. FINDING PAY BUTTONS ON ANY SITE ---

// Clear "about to pay" labels: stopped on any page.
const PAY_PHRASES = [
    /\bproceed to (pay|payment|checkout|buy)\b/,
    /\bcontinue to (pay|payment|checkout)\b/,
    /\bpay (now|securely|online|₹|rs\.?|\$|€|£|inr|usd)/,
    /^pay\s*[₹$€£]?\s*\d/,
    /\bplace (your )?order\b/,
    /\bconfirm (and pay|order|purchase|payment|booking)\b/,
    /\bcomplete (order|purchase|payment|booking)\b/,
    /\bbuy( it)? now\b/,
    /\bbook now\b/
];
// Vaguer labels: only stopped on checkout/payment pages.
const CHECKOUT_PHRASES = [/^pay$/, /\bcheck ?out\b/, /\bpurchase\b/, /^continue$/, /^make payment$/];

const KNOWN_BUY_BUTTONS =
    "#placeYourOrder, #submitOrderButtonId, #bottomSubmitOrderButtonId, " +
    "input[name='placeYourOrder1'], #buy-now-button";
const CLICKABLE = "button, input[type='submit'], input[type='button'], [role='button'], a";

function labelOf(el) {
    // textContent (not innerText) avoids forcing a page re-layout on every scan.
    return (el.textContent || el.value || el.getAttribute("aria-label") || "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

function isPayButton(el) {
    if (el.matches(KNOWN_BUY_BUTTONS)) return true;
    const label = labelOf(el);
    // Long text means a big container, not a button label.
    if (!label || label.length > 40) return false;
    if (PAY_PHRASES.some(p => p.test(label))) return true;
    return isCheckoutPage() && CHECKOUT_PHRASES.some(p => p.test(label));
}

function findPayButton(node) {
    if (!(node instanceof Element)) return null;
    // Our own popup, and buttons a page marks as off-limits (the website's demo).
    if (node.closest("#friction-pay-overlay, [data-friction-pay-ignore]")) return null;
    const known = node.closest(KNOWN_BUY_BUTTONS);
    if (known) return known;
    const clickable = node.closest(CLICKABLE);
    return clickable && isPayButton(clickable) ? clickable : null;
}

// --- 4. STOPPING THE CLICK ---
// Capture-phase listeners on window, added at document_start, run before the
// shop's own handlers. They also cover buttons that appear later and
// duplicate "Place order" buttons.

function guardPointer(event) {
    if (!isActive()) return;
    const button = findPayButton(event.target);
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "click") ask({ type: "click", button });
}

for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
    window.addEventListener(type, guardPointer, true);
}

// Pressing Enter in a checkout form submits it without a click.
window.addEventListener("submit", (event) => {
    if (!isActive()) return;
    const form = event.target;
    const submitter = event.submitter;
    const isPay = submitter
        ? findPayButton(submitter)
        : [...form.querySelectorAll(CLICKABLE)].some(isPayButton);
    if (!isPay) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    ask({ type: "submit", form, submitter });
}, true);

function ask(action) {
    pending = action;
    if (FrictionPayOverlay.isOpen()) return;
    FrictionPayOverlay.open({
        subtitle: settings.nightOnly
            ? "It's late. Tell your future self why you need this before you pay."
            : "Tell your future self why you need this before you pay.",
        onAllow: allowPurchase,
        onCancel: () => { pending = null; }
    });
}

// --- 5. A VALID REASON: CONTINUE THE PURCHASE ---

function allowPurchase() {
    unlockedUntil = Date.now() + UNLOCK_MINUTES * 60 * 1000;
    // Saved per site, so the rest of this checkout (payment page, OTP page) isn't blocked again.
    chrome.storage.local.set({ [UNLOCK_KEY]: unlockedUntil });
    refreshButtons();

    const action = pending;
    pending = null;
    let continued = false;
    if (action?.type === "click" && action.button.isConnected) {
        action.button.click();
        continued = true;
    } else if (action?.type === "submit" && action.form.isConnected) {
        if (action.submitter?.isConnected) action.form.requestSubmit(action.submitter);
        else action.form.requestSubmit();
        continued = true;
    }
    showToast(continued
        ? "✅ Reason accepted. Continuing your purchase…"
        : "✅ Reason accepted. Click the pay button again to continue.");
}

function showToast(text) {
    const toast = document.createElement("div");
    toast.id = "friction-pay-toast";
    toast.textContent = text;
    document.documentElement.append(toast);
    setTimeout(() => toast.remove(), 5000);
}

// --- 6. DIM PAY BUTTONS WHILE ACTIVE ---

function refreshButtons() {
    const active = isActive();
    document.querySelectorAll(".friction-pay-locked").forEach((el) => {
        if (!active || !isPayButton(el)) el.classList.remove("friction-pay-locked");
    });
    if (!active) return;
    document.querySelectorAll(KNOWN_BUY_BUTTONS + ", " + CLICKABLE).forEach((el) => {
        if (!el.closest("#friction-pay-overlay, [data-friction-pay-ignore]") && isPayButton(el)) {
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
    setInterval(scheduleRefresh, 60 * 1000); // night starts/ends, unlock expires
    scheduleRefresh();
}

if (document.body) startWatching();
else document.addEventListener("DOMContentLoaded", startWatching);

})();
