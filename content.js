// content.js - Friction-Pay
// At night, stops "Proceed to pay" / "Place order" / "Pay now" clicks on any
// website and asks for a reason first (popup lives in overlay.js, the
// reason check in validator.js). A valid reason continues the purchase.
// Runs in every frame: pay buttons inside iframes (payment widgets) are caught
// too, and the popup for them is shown full-size in the main page.

(() => {
// If an older copy of this script is still running in this tab (the extension
// was updated or reloaded), switch it off so only this copy works.
try { window.__frictionPayStop?.(); } catch { /* old copy already gone */ }

const cleanups = [];
function on(target, type, fn, options) {
    target.addEventListener(type, fn, options);
    cleanups.push(() => target.removeEventListener(type, fn, options));
}
window.__frictionPayStop = () => cleanups.splice(0).forEach((fn) => fn());

// --- 1. SETTINGS & STATE ---

const DEFAULT_SETTINGS = {
    enabled: true,
    nightOnly: true,   // only between startHour and endHour
    startHour: 23,     // 11 PM
    endHour: 6         // 6 AM
};
const UNLOCK_MINUTES = 10;
const PENDING_MAX_AGE = 15 * 60 * 1000; // never replay a click older than this
const GATEWAY_KEY = "unlock:@payment-gateways";
const RESULT_PREFIX = "fp-result:";
const IS_TOP = window === window.top;

// Payment pages that shops send you to. A valid reason on any shop unlocks
// these too, so the payment and OTP steps aren't stopped a second time.
const PAYMENT_GATEWAYS = /(^|\.)(razorpay\.com|paytm\.com|paytm\.in|payu\.in|payumoney\.com|phonepe\.com|ccavenue\.com|billdesk\.com|juspay\.in|cashfree\.com|instamojo\.com|easebuzz\.in|mobikwik\.com|airpay\.co\.in|paykun\.com|stripe\.com|paypal\.com|checkout\.com|adyen\.com|braintreegateway\.com|pay\.google\.com|amazonpay\.in|klarna\.com|afterpay\.com|shop\.app|npci\.org\.in)$/i;

function hostOf(url) {
    try { return new URL(url).hostname.toLowerCase(); } catch { return ""; }
}

// This page's host, plus the page that sent us here (shop → payment page →
// bank OTP page) and, inside an iframe, the pages around it. An unlock on any
// of them carries over to this page.
const MY_HOSTS = [...new Set([
    location.hostname.toLowerCase(),
    hostOf(document.referrer),
    ...[...(location.ancestorOrigins || [])].map(hostOf)
].filter(Boolean))];
const UNLOCK_KEYS = MY_HOSTS.map((h) => "unlock:" + h);
if (PAYMENT_GATEWAYS.test(location.hostname)) UNLOCK_KEYS.push(GATEWAY_KEY);
const OWN_KEY = "unlock:" + location.hostname.toLowerCase();

let settings = { ...DEFAULT_SETTINGS };
const unlocks = {};   // storage key -> time the unlock ends
let localUnlock = 0;  // used if saving to storage fails
let pending = null;   // the click or form submit we stopped, to replay after a valid reason
let frameRequestId = null; // inside an iframe: the question we asked the main page

// After the extension is updated or removed, this copy can no longer talk to
// Chrome. Every chrome.* call goes through here so that never breaks a page.
function extensionAlive() {
    try { return Boolean(chrome.runtime?.id); } catch { return false; }
}
async function safely(fn, fallback) {
    if (!extensionAlive()) return fallback;
    try { return await fn(); } catch { return fallback; }
}

function unlockedUntil() {
    return Math.max(localUnlock, ...UNLOCK_KEYS.map((k) => unlocks[k] || 0));
}

safely(() => chrome.storage.sync.get(DEFAULT_SETTINGS)).then((saved) => {
    if (saved) settings = { ...DEFAULT_SETTINGS, ...saved };
    scheduleRefresh();
});

safely(() => chrome.storage.local.get(UNLOCK_KEYS)).then((saved) => {
    Object.assign(unlocks, saved || {});
    // Came here from an unlocked page? Remember the unlock for this site too,
    // so the next page in the checkout (opened from here) carries it on.
    const until = unlockedUntil();
    if (until > Date.now() && (unlocks[OWN_KEY] || 0) < until) {
        unlocks[OWN_KEY] = until;
        safely(() => chrome.storage.local.set({ [OWN_KEY]: until }));
    }
    scheduleRefresh();
});

if (extensionAlive()) {
    const onStorage = (changes, area) => {
        if (area === "sync") {
            for (const [key, { newValue }] of Object.entries(changes)) {
                if (key in DEFAULT_SETTINGS) settings[key] = newValue ?? DEFAULT_SETTINGS[key];
            }
        }
        if (area === "local") {
            for (const key of UNLOCK_KEYS) {
                if (key in changes) {
                    unlocks[key] = changes[key].newValue || 0;
                    // "Lock everything again" in the settings also ends this page's local unlock.
                    if (!changes[key].newValue) localUnlock = 0;
                }
            }
            if (frameRequestId && (RESULT_PREFIX + frameRequestId) in changes) {
                const answer = changes[RESULT_PREFIX + frameRequestId].newValue;
                if (answer) onFrameAnswer(answer);
            }
        }
        scheduleRefresh(true);
    };
    try {
        chrome.storage.onChanged.addListener(onStorage);
        cleanups.push(() => safely(() => chrome.storage.onChanged.removeListener(onStorage)));
    } catch { /* extension is gone */ }
}

// --- 2. WHEN TO STEP IN ---

function isNightTime() {
    const hour = new Date().getHours();
    const startHour = Number(settings.startHour);
    const endHour = Number(settings.endHour);
    // Same start and end hour means "all day and night".
    if (startHour === endHour) return true;
    // Handles ranges that cross midnight (23 -> 6) and ones that don't (1 -> 5).
    return startHour > endHour
        ? hour >= startHour || hour < endHour
        : hour >= startHour && hour < endHour;
}

function isActive() {
    if (!settings.enabled) return false;
    if (settings.nightOnly && !isNightTime()) return false;
    return Date.now() >= unlockedUntil();
}

// Checkout steps are recognised by whole parts of the address
// (shop.com/checkout/address, /cart, /gp/buy/spc), not by any word inside it,
// so pages like /product/review or /shipping-policy don't count.
const CHECKOUT_PART = /^(check-?outs?|viewcheckout|cart|carts|basket|bag|shopping-?bag|trolley|payments?|pay|billing|buy|spc|place-?order|order-?(summary|review|confirm|confirmation)|secure-?checkout)$|^(check-?outs?|cart|basket|payments?)-/;
const CHECKOUT_HOST_PART = /^(checkout|checkouts|pay|payment|payments|cart)$/;

function isCheckoutPage() {
    if (PAYMENT_GATEWAYS.test(location.hostname)) return true;
    if (location.hostname.toLowerCase().split(".").some((p) => CHECKOUT_HOST_PART.test(p))) return true;
    const parts = (location.pathname + "/" + location.hash)
        .toLowerCase()
        .replace(/_/g, "-")
        .split(/[\/#?&=.;]+/)
        .filter(Boolean);
    return parts.some((p) => CHECKOUT_PART.test(p));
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

// Vague labels. On a checkout page, all of these count.
const CHECKOUT_PAGE_PHRASES = [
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
// Off checkout pages, only these few count, and only right next to a price
// total (bag/cart side panels like Nykaa's). Words like "Next" or "Submit"
// near a price are too common (carousels, review forms) to stop.
const NEAR_TOTAL_PHRASES = [
    /^proceed( securely| now| further| ahead)?$/,
    /^continue( securely| now)?$/,
    /^continue as (a )?guest$/,
    /^(checkout|check out|buy|order|pay|place order|make payment|pay securely)$/,
    /^(view bag and )?check ?out\b/
];

// "Total" (or similar) followed closely by an amount.
const TOTAL_WITH_AMOUNT = /(grand total|order total|cart total|bag total|basket total|total amount|total payable|amount payable|net payable|amount to pay|to pay|you pay|you'll pay|total price|final amount|subtotal|sub total|item total|\btotal\b)[^\d₹$€£]{0,25}([₹$€£]|\brs\.?|\binr\b|\busd\b)\s*\d/;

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
const IGNORE = "#friction-pay-overlay, friction-pay-toast, [data-friction-pay-ignore]";

function clean(text) {
    return (text || "")
        .toLowerCase()
        .replace(/[→›»⟶➔➜➝>←‹«✓✔🔒]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function labelOf(el) {
    // textContent (not innerText) avoids forcing a page re-layout on every scan.
    // Icon-only buttons have blank text, so fall back to their other labels.
    return clean(el.textContent) ||
        clean(el.value) ||
        clean(el.getAttribute("aria-label")) ||
        clean(el.getAttribute("title")) ||
        clean(el.getAttribute("alt"));
}

function withoutPrice(label) {
    return label.replace(/([₹$€£]|\brs\.?|\binr\b)\s*[\d,.]+/g, " ").replace(/[|·\-–—:()]/g, " ").replace(/\s+/g, " ").trim();
}

// True when the button sits inside a block that shows a price total.
// `cache` remembers answers for blocks already checked during one scan.
function nearPriceTotal(el, cache) {
    let node = el.parentElement;
    const seen = [];
    let found = false;
    for (let i = 0; node && i < 8; i++, node = node.parentElement) {
        if (cache?.has(node)) { found = cache.get(node); break; }
        seen.push(node);
        const text = node.textContent || "";
        if (text.length > 4000) break; // reached a big part of the page
        if (TOTAL_WITH_AMOUNT.test(text.toLowerCase())) { found = true; break; }
    }
    // Every block between the button and the total also "contains" that total.
    if (cache && found) seen.forEach((n) => cache.set(n, true));
    return found;
}

function isPayButton(el, cache) {
    if (el.matches(KNOWN_BUY_BUTTONS)) return true;
    // A huge container is not a button: don't even read all its text.
    if (el.childElementCount > 25) return false;
    const label = labelOf(el);
    // Long text means a big container, not a button label.
    if (!label || label.length > 50) return false;
    if (PAY_PHRASES.some((p) => p.test(label))) return true;
    const bare = withoutPrice(label);
    if (!bare) return false;
    if (isCheckoutPage()) return CHECKOUT_PAGE_PHRASES.some((p) => p.test(bare));
    return NEAR_TOTAL_PHRASES.some((p) => p.test(bare)) && nearPriceTotal(el, cache);
}

// The element and everything around it, crossing into and out of shadow DOM
// (some shops build their checkout from web components).
function pathOf(node) {
    const path = [];
    while (node) {
        path.push(node);
        node = node.assignedSlot || node.parentElement || node.parentNode?.host || null;
    }
    return path;
}

function findPayButton(path) {
    const els = path.filter((n) => n instanceof Element);
    // Our own popup, and buttons a page marks as off-limits (the website's demo).
    if (els.some((el) => el.matches(IGNORE))) return null;
    const known = els.find((el) => el.matches(KNOWN_BUY_BUTTONS));
    if (known) return known;
    // Check button-like elements from the click target up (an icon inside a
    // button, a label span inside a styled div, and so on).
    let checked = 0;
    for (const el of els) {
        if (checked >= 5) break;
        if (!el.matches(CLICKABLE)) continue;
        checked++;
        if (isPayButton(el)) return el;
    }
    // Plain divs/spans with scrambled class names (Flipkart and other React
    // shops): accept the element clicked, or a parent, if its own short text is
    // a clear pay phrase.
    for (const el of els.slice(0, 4)) {
        if (el.childElementCount > 25) break;
        const label = labelOf(el);
        if (label.length > 50) break;
        if (label && PAY_PHRASES.some((p) => p.test(label))) return el;
    }
    return null;
}

// --- 4. STOPPING THE CLICK ---
// Capture-phase listeners on window, added at document_start, run before the
// shop's own handlers. They also cover buttons that appear later and
// duplicate "Place order" buttons.

let replaying = false; // true while we press the button for you after a valid reason

function guard(event) {
    if (replaying || !isActive()) return;
    const button = findPayButton(event.composedPath());
    if (!button) return;
    // Touch events: only hide them from the shop. The click that follows is
    // what opens the popup (stopping the touch itself would cancel that click).
    if (event.type.startsWith("touch")) {
        event.stopImmediatePropagation();
        return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === "click") ask({ type: "click", button });
}

for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "auxclick", "touchstart", "touchend"]) {
    on(window, type, guard, { capture: true, passive: false });
}

// Keyboard: Enter/Space on a focused pay button (some shops act on the key
// itself instead of the click it normally causes).
on(window, "keydown", (event) => {
    if (replaying || !isActive()) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    const target = event.composedPath()[0];
    // Typing in a text box is not pressing a button (Enter in a form is handled below).
    if (target instanceof Element && target.matches("input:not([type='submit']):not([type='button']):not([type='image']), textarea, select, [contenteditable='true'], [contenteditable='']")) return;
    const button = findPayButton(event.composedPath());
    if (!button) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    ask({ type: "click", button });
}, true);

on(window, "keyup", (event) => {
    if (replaying || !isActive() || (event.key !== "Enter" && event.key !== " ")) return;
    if (findPayButton(event.composedPath())) {
        event.preventDefault();
        event.stopImmediatePropagation();
    }
}, true);

// Pressing Enter in a checkout form submits it without a click.
on(window, "submit", (event) => {
    if (replaying || !isActive()) return;
    const form = event.target;
    const submitter = event.submitter;
    const isPay = submitter
        ? findPayButton(pathOf(submitter))
        : [...form.querySelectorAll(CLICKABLE)].some((el) => !el.closest(IGNORE) && isPayButton(el));
    if (!isPay) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    ask({ type: "submit", form, submitter });
}, true);

function subtitle() {
    return settings.nightOnly
        ? "It's late. Tell your future self why you need this before you pay."
        : "Tell your future self why you need this before you pay.";
}

function ask(action) {
    pending = { ...action, at: Date.now() };
    if (IS_TOP) {
        waitForReason({
            id: "self",
            allow() {
                saveUnlock(MY_HOSTS);
                globalThis.FrictionPayOverlay.toast(continuePending()
                    ? "✅ Reason accepted. Continuing your purchase…"
                    : "✅ Reason accepted. Click the pay button again to continue.");
            },
            cancel() { pending = null; }
        });
    } else {
        askMainPage();
    }
}

// --- 5. THE POPUP (always in the main page, never squeezed into an iframe) ---

let waiters = []; // everyone waiting for the answer to the popup that's open

function waitForReason(waiter) {
    if (!waiters.some((w) => w.id === waiter.id)) waiters.push(waiter);
    if (globalThis.FrictionPayOverlay.isOpen()) return;
    globalThis.FrictionPayOverlay.open({
        subtitle: subtitle(),
        onAllow: () => { const list = waiters; waiters = []; list.forEach((w) => w.allow()); },
        onCancel: () => { const list = waiters; waiters = []; list.forEach((w) => w.cancel()); }
    });
}

function saveUnlock(hosts, extra = {}) {
    const until = Date.now() + UNLOCK_MINUTES * 60 * 1000;
    localUnlock = until;
    // Unlock this site, the pages around it, and the payment pages it may send you to.
    const data = { [GATEWAY_KEY]: until, ...extra };
    for (const host of hosts) data["unlock:" + host] = until;
    Object.assign(unlocks, data);
    safely(() => chrome.storage.local.set(data));
    scheduleRefresh(true);
}

// Press the stopped button (or send the stopped form) for you, the same way a
// real click would: shops that act on press/release events get those too.
function continuePending() {
    const action = pending;
    pending = null;
    if (!action || Date.now() - action.at > PENDING_MAX_AGE) return false;
    replaying = true;
    try {
        if (action.type === "click" && action.button.isConnected) {
            const el = action.button;
            const rect = el.getBoundingClientRect();
            const base = {
                bubbles: true, cancelable: true, composed: true, view: window, button: 0,
                clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2
            };
            const pointer = { ...base, pointerId: 1, pointerType: "mouse", isPrimary: true };
            el.dispatchEvent(new PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
            el.dispatchEvent(new MouseEvent("mousedown", { ...base, buttons: 1 }));
            el.dispatchEvent(new PointerEvent("pointerup", pointer));
            el.dispatchEvent(new MouseEvent("mouseup", base));
            el.click();
            return true;
        }
        if (action.type === "submit" && action.form.isConnected) {
            if (action.submitter?.isConnected && action.submitter.form === action.form) {
                action.form.requestSubmit(action.submitter);
            } else {
                action.form.requestSubmit();
            }
            return true;
        }
        return false;
    } finally {
        replaying = false;
    }
}

// Inside an iframe: ask the main page to show the popup, then wait for the answer.
// (Kept for up to 15 minutes; after that a new click asks again.)
let frameRequestAt = 0;

function askMainPage() {
    if (frameRequestId && Date.now() - frameRequestAt < PENDING_MAX_AGE) return; // already asked
    const id = crypto.randomUUID?.() || String(Math.random()).slice(2);
    frameRequestId = id;
    frameRequestAt = Date.now();
    safely(() => chrome.runtime.sendMessage({ type: "fp-ask", id, hosts: MY_HOSTS }), "failed").then((answer) => {
        // Can't reach the extension at all: ask right here instead.
        if (answer === "failed" && frameRequestId === id) askInThisFrame();
    });
}

function askInThisFrame() {
    frameRequestId = null;
    waitForReason({
        id: "self",
        allow() { saveUnlock(MY_HOSTS); continuePending(); },
        cancel() { pending = null; }
    });
}

function onFrameAnswer(answer) {
    const id = frameRequestId;
    frameRequestId = null;
    safely(() => chrome.storage.local.remove(RESULT_PREFIX + id));
    if (answer === "allow") {
        localUnlock = Math.max(localUnlock, Date.now() + UNLOCK_MINUTES * 60 * 1000);
        continuePending();
    } else {
        pending = null;
    }
}

if (extensionAlive()) {
    const onMessage = (message, sender, reply) => {
        if (message?.type === "fp-ask-yourself" && message.id === frameRequestId) {
            askInThisFrame();
        } else if (message?.type === "fp-ask" && IS_TOP) {
            // An iframe in this tab found a pay button: show the popup here.
            reply?.({ ok: true });
            const result = RESULT_PREFIX + message.id;
            waitForReason({
                id: message.id,
                allow() {
                    saveUnlock([...MY_HOSTS, ...(message.hosts || [])], { [result]: "allow" });
                    globalThis.FrictionPayOverlay.toast("✅ Reason accepted. Continuing your purchase…");
                },
                cancel() { safely(() => chrome.storage.local.set({ [result]: "cancel" })); }
            });
        }
    };
    try {
        chrome.runtime.onMessage.addListener(onMessage);
        cleanups.push(() => safely(() => chrome.runtime.onMessage.removeListener(onMessage)));
    } catch { /* extension is gone */ }
}

// --- 6. DIM PAY BUTTONS WHILE ACTIVE ---
// Only new or changed parts of the page are re-checked, so big shops stay fast.

const SCAN = KNOWN_BUY_BUTTONS + ", " + CLICKABLE;
let wasActive = false;
let fullScan = true;
const added = new Set();   // new elements: check them and everything inside
const touched = new Set(); // elements whose text changed: check them and the buttons around them

function mark(el, cache) {
    const pay = !el.closest(IGNORE) && isPayButton(el, cache);
    if (el.classList.contains("friction-pay-locked") !== pay) el.classList.toggle("friction-pay-locked", pay);
}

function refreshButtons() {
    const active = isActive();
    if (!active) {
        if (wasActive) {
            document.querySelectorAll(".friction-pay-locked").forEach((el) => el.classList.remove("friction-pay-locked"));
        }
        wasActive = false;
        added.clear();
        touched.clear();
        return;
    }
    if (!wasActive) fullScan = true;
    wasActive = true;
    const cache = new Map();

    if (fullScan || added.size + touched.size > 300) {
        fullScan = false;
        added.clear();
        touched.clear();
        document.querySelectorAll(".friction-pay-locked").forEach((el) => mark(el, cache));
        document.querySelectorAll(SCAN).forEach((el) => mark(el, cache));
        return;
    }
    for (const node of added) {
        if (!node.isConnected) continue;
        if (node.matches(SCAN)) mark(node, cache);
        node.querySelectorAll(SCAN).forEach((el) => mark(el, cache));
        touched.add(node);
    }
    for (const node of touched) {
        // The button around a changed label may have become (or stopped being) a pay button.
        let up = node;
        for (let i = 0; up && i < 5; i++, up = up.parentElement) {
            if (up.isConnected && up.matches(SCAN)) mark(up, cache);
        }
    }
    added.clear();
    touched.clear();
}

// Rescan at most a few times a second.
let refreshTimer = null;
function scheduleRefresh(full = false) {
    if (full) fullScan = true;
    if (refreshTimer) return;
    refreshTimer = setTimeout(() => {
        refreshTimer = null;
        if (document.body) refreshButtons();
    }, 300);
}

function startWatching() {
    const observer = new MutationObserver((mutations) => {
        if (!wasActive) return; // nothing is dimmed: a full scan happens when it turns on
        for (const m of mutations) {
            if (m.type === "characterData") {
                if (m.target.parentElement) touched.add(m.target.parentElement);
                continue;
            }
            for (const n of m.addedNodes) {
                if (n instanceof Element) added.add(n);
                else if (n.parentElement) touched.add(n.parentElement);
            }
            if (m.removedNodes.length && m.target instanceof Element) touched.add(m.target);
        }
        if (added.size || touched.size) scheduleRefresh();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    const timer = setInterval(() => scheduleRefresh(true), 60 * 1000); // night starts/ends, unlock expires
    cleanups.push(() => observer.disconnect(), () => clearInterval(timer), () => {
        document.querySelectorAll(".friction-pay-locked").forEach((el) => el.classList.remove("friction-pay-locked"));
    });
    scheduleRefresh(true);
}

if (document.documentElement) startWatching();
else on(document, "DOMContentLoaded", startWatching, { once: true });

})();
