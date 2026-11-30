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
    const url = (location.hostname + location.pathname + location.search + location.hash).toLowerCase();
    return /check-?out|payment|\bpay\b|place-?order|\bcart\b|\bbasket\b|\bbag\b|\btrolley\b|\/buy\b|billing|shipping|delivery-?address|order-?(summary|review|confirm)|\/order\b|\/review\b|\/secure\b|\/gp\/buy\b/.test(url);
}

// --- 3. FINDING PAY BUTTONS ON ANY SITE ---

// Clear "about to pay" labels: stopped on any page.
const PAY_PHRASES = [
    // Proceed / continue / go on to a buying step
    /\b(proceed|continue|go|move|head) (on )?to (pay|payment|payments|checkout|check out|buy|purchase|order|place order|shipping|delivery|billing|address|summary|order summary|secure checkout|review)\b/,
    /\bproceed (&|and) pay\b/,
    /\b(go|proceed|continue) (&|and) checkout\b/,
    // Checkout
    /\b(secure|express|quick|fast|guest) check ?out\b/,
    /\bcheck ?out (now|securely|as guest|with)\b/,
    /^check ?out\s*([₹$€£]|rs\.?|inr)/,
    // Pay
    /\bpay (now|securely|online|here|today|in full|instantly|via|with|using|by|through|on delivery)\b/,
    /\bpay (₹|rs\.?|inr|usd|\$|€|£)/,
    /^pay\s*[₹$€£]?\s*\d/,
    /^(₹|rs\.?|inr|\$|€|£)\s*[\d,.]+\s*(pay|·\s*pay|- pay|\| pay)/,
    /\b(click|tap|slide|swipe|hold) (here )?to (pay|order|buy|confirm)\b/,
    /\b(make|complete|submit|confirm|authori[sz]e|approve) (the )?payment\b/,
    /\bpay (&|and) (place|confirm|complete) (the )?order\b/,
    /\bconfirm (&|and) (pay|order|place order|buy)\b/,
    /\bpay with (upi|gpay|google pay|phonepe|paytm|card|cod|cash|amazon pay|apple pay|paypal|shop pay|wallet|net ?banking|emi)\b/,
    /\b(buy|order|checkout) with (upi|gpay|google pay|phonepe|paytm|amazon pay|apple pay|paypal|shop pay|klarna|afterpay|1-click)\b/,
    /\buse this payment (method|option)\b/,
    /\bcash on delivery\b/,
    // Orders
    /\bplace (your |the |my )?order\b/,
    /\b(place|submit|confirm|complete|finali[sz]e|review (&|and) place) (your |the |my )?(order|purchase|booking|reservation)\b/,
    /\border (now|it now|securely)\b/,
    /\b(complete|finish|finali[sz]e) (the )?(checkout|purchase|payment|booking|transaction)\b/,
    /\bconfirm (order|purchase|payment|booking|reservation|and pay)\b/,
    // Buy / book / subscribe
    /\bbuy( it| this| them)? now\b/,
    /\bbuy (for|at) (₹|rs\.?|\$|€|£)/,
    /\binstant buy\b/,
    /\b1-click (buy|order)\b/,
    /\bbook (now|tickets?|your tickets?|seats?|this)\b/,
    /\b(confirm|complete) (&|and) book\b/,
    /\b(subscribe|upgrade|start (my )?(subscription|plan|membership)) (now|for|at)\b/,
    // Hindi (common on Indian sites)
    /भुगतान/, /ऑर्डर (करें|दें|प्लेस)/, /अभी खरीदें/, /खरीदें/
];

// Vaguer labels: only stopped on a checkout-like page, or when the button
// sits next to a price total (bag/cart side panels on any page, like Nykaa).
const CONTEXT_PHRASES = [
    /^proceed( securely| now| further| ahead)?$/,
    /^continue( securely| now)?$/,
    /^continue as (a )?guest$/,
    /^(save|confirm) (&|and) (continue|proceed)$/,
    /^(deliver|ship) (here|to this address)$/,
    /^use this (address|card|upi|option)$/,
    /^(next|next step|confirm|submit|place|buy|order|purchase|book|pay|checkout|check out|make payment|pay securely)$/,
    /\bcheck ?out\b/,
    /\bpurchase\b/,
    /^(select|choose) payment/,
    /^redeem( now)?$/
];

const TOTAL_WORDS = /(grand total|order total|cart total|bag total|total amount|total payable|amount payable|net payable|to pay|you pay|you'll pay|total price|final amount|subtotal|sub total|item total|total\s*\(|total\s*[₹$€£]|\btotal\b)/;
const MONEY = /([₹$€£]|\brs\.?|\binr\b)\s*[\d,]+/;

const KNOWN_BUY_BUTTONS =
    "#placeYourOrder, #submitOrderButtonId, #bottomSubmitOrderButtonId, " +
    "input[name='placeYourOrder1'], #buy-now-button, #proceedToRetailCheckout, " +
    "input[name='proceedToRetailCheckout'], button[name='checkout'], input[name='checkout'], " +
    "button#checkout, a#checkout, button[data-testid*='place-order' i], " +
    "button[data-testid*='checkout-button' i], button[data-testid*='pay-now' i]";
// Many shops build buttons from divs/spans, so also look at button-like classes.
const CLICKABLE =
    "button, input[type='submit'], input[type='button'], input[type='image'], [role='button'], [role='link'], a, " +
    "[onclick], [class*='btn' i], [class*='button' i], [class*='cta' i]";

function labelOf(el) {
    // textContent (not innerText) avoids forcing a page re-layout on every scan.
    return (el.textContent || el.value || el.getAttribute("aria-label") || el.getAttribute("title") || el.getAttribute("alt") || "")
        .toLowerCase()
        .replace(/[→›»⟶➔➜➝>←‹«✓✔🔒]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function withoutPrice(label) {
    return label.replace(/([₹$€£]|\brs\.?|\binr\b)\s*[\d,.]+/g, " ").replace(/[|·\-–—:()]/g, " ").replace(/\s+/g, " ").trim();
}

// True when the button sits inside a block that shows a price total.
function nearPriceTotal(el) {
    let node = el.parentElement;
    for (let i = 0; node && i < 8; i++, node = node.parentElement) {
        const text = (node.textContent || "").toLowerCase();
        if (text.length > 6000) break; // reached the whole page
        if (TOTAL_WORDS.test(text) && MONEY.test(text)) return true;
    }
    return false;
}

function isPayButton(el) {
    if (el.matches(KNOWN_BUY_BUTTONS)) return true;
    const label = labelOf(el);
    // Long text means a big container, not a button label.
    if (!label || label.length > 50) return false;
    if (PAY_PHRASES.some(p => p.test(label))) return true;
    const bare = withoutPrice(label);
    if (!bare || !CONTEXT_PHRASES.some(p => p.test(bare))) return false;
    return isCheckoutPage() || nearPriceTotal(el);
}

function findPayButton(node) {
    if (!(node instanceof Element)) return null;
    // Our own popup, and buttons a page marks as off-limits (the website's demo).
    if (node.closest("#friction-pay-overlay, [data-friction-pay-ignore]")) return null;
    const known = node.closest(KNOWN_BUY_BUTTONS);
    if (known) return known;
    // Check every button-like element from the click target up (an icon inside
    // a button, a label span inside a styled div, and so on).
    let clickable = node.closest(CLICKABLE);
    for (let i = 0; clickable && i < 5; i++) {
        if (isPayButton(clickable)) return clickable;
        clickable = clickable.parentElement?.closest(CLICKABLE);
    }
    // Plain divs/spans with scrambled class names (Flipkart and other React
    // shops): accept the element clicked, or a parent, if its own short text is
    // a clear pay phrase.
    let el = node;
    for (let i = 0; el && i < 4; i++, el = el.parentElement) {
        const label = labelOf(el);
        if (label.length > 50) break;
        if (label && PAY_PHRASES.some(p => p.test(label))) return el;
    }
    return null;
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
