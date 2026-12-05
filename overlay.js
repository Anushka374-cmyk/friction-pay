// overlay.js - The Friction-Pay popup: ask for a reason, check it, and either
// allow the purchase or ask for a valid reason.
// Shared by the extension (content.js) and the website demo (index.html).
// Needs validator.js to be loaded first.
//
// The popup lives inside a closed Shadow DOM, so a shop's CSS can't change how
// it looks (the old "huge text on Savana" kind of bug) and the shop's scripts
// can't read what you type. Keyboard and focus events from the popup are kept
// away from the shop, so its shortcuts and focus traps can't interfere.

// Assigned (not "const") so the extension can re-inject this file safely.
globalThis.FrictionPayOverlay = (() => {
    const STYLES = `
        :host { all: initial !important; }
        * { box-sizing: border-box; }
        .backdrop {
            position: fixed; inset: 0;
            display: flex; align-items: center; justify-content: center;
            padding: 16px;
            background: rgba(10, 8, 20, 0.82);
            backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
            font: 400 16px/1.5 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", Helvetica, Arial, sans-serif;
            color: #ffffff; text-align: left; letter-spacing: normal; text-transform: none;
            animation: fp-fade 0.2s ease-out;
        }
        @keyframes fp-fade { from { opacity: 0; } to { opacity: 1; } }
        @keyframes fp-rise { from { opacity: 0; transform: translateY(12px) scale(0.98); } to { opacity: 1; transform: none; } }
        .box {
            background: rgba(24, 20, 38, 0.96);
            border: 1px solid rgba(168, 85, 247, 0.35);
            box-shadow: 0 25px 60px -12px rgba(0, 0, 0, 0.7), 0 0 60px rgba(168, 85, 247, 0.15);
            border-radius: 18px; padding: 32px;
            width: 100%; max-width: 520px; max-height: 92vh; overflow-y: auto;
            display: flex; flex-direction: column; gap: 14px;
            animation: fp-rise 0.25s ease-out;
        }
        .box > *, .actions > * { flex-shrink: 0; }
        h1, h2 { margin: 0; font-size: 25.6px; font-weight: 700; line-height: 1.25; color: #ffffff; letter-spacing: -0.4px; }
        p { margin: 0; font-size: 15.7px; line-height: 1.55; color: #c4bdd6; }
        input, textarea {
            display: block; width: 100%; margin: 0;
            background: #120f1d; color: #ffffff;
            border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 10px;
            padding: 12px 14px; font: inherit; font-size: 15.2px; line-height: 1.5;
        }
        textarea { height: 150px; min-height: 150px; resize: vertical; }
        input::placeholder, textarea::placeholder { color: #7d7592; }
        input:focus, textarea:focus { outline: none; border-color: #a855f7; box-shadow: 0 0 0 3px rgba(168, 85, 247, 0.25); }
        .count { text-align: right; font-size: 13.1px; color: #9a91b0; margin-top: -6px; }
        .count.ok { color: #4ade80; }
        .msg { font-size: 14.1px; }
        .msg:empty { display: none; }
        .msg.error { color: #f87171; }
        .actions { display: flex; gap: 10px; margin-top: 4px; }
        button {
            flex: 1; margin: 0; padding: 13px 16px; border-radius: 10px;
            font: inherit; font-size: 15.2px; font-weight: 600; line-height: 1.2;
            cursor: pointer; transition: transform 0.15s ease, background 0.15s ease;
        }
        button:hover { transform: translateY(-1px); }
        button:focus-visible { outline: 2px solid #c084fc; outline-offset: 2px; }
        .primary { background: linear-gradient(135deg, #7c3aed, #db2777); color: #ffffff; border: none; }
        .secondary { background: transparent; color: #f87171; border: 1px solid rgba(248, 113, 113, 0.4); }
        .secondary:hover { background: rgba(248, 113, 113, 0.1); }
        .icon { font-size: 38.4px; line-height: 1; }
        .problems {
            margin: 0; padding: 14px 16px 14px 34px;
            background: rgba(248, 113, 113, 0.08); border: 1px solid rgba(248, 113, 113, 0.25);
            border-radius: 10px; font-size: 14.7px; line-height: 1.5;
        }
        .problems li { margin: 4px 0; color: #fecaca; }
        .toast {
            display: block; max-width: 90vw;
            background: #1e1b4b; color: #ffffff; border: 1px solid #7c3aed; border-radius: 12px;
            padding: 12px 20px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
            font: 400 15.2px/1.4 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Devanagari", sans-serif;
        }
        @media (max-width: 480px) {
            .box { padding: 22px; }
            .actions { flex-direction: column-reverse; }
        }
    `;
    // The outer element's own position. Inline + !important beats shop CSS.
    const HOST_STYLE = "all: initial !important; display: block !important; position: fixed !important; " +
        "inset: 0 !important; z-index: 2147483647 !important; visibility: visible !important; opacity: 1 !important;";

    let host = null;      // <friction-pay-overlay> element in the page
    let root = null;      // its closed shadow root
    let box = null;
    let draft = { product: "", reason: "" };
    let callbacks = {};
    let accepted = false; // true during the "Reason accepted" screen
    let acceptTimer = null;
    let lastFocus = null;

    // Build elements with textContent (never innerHTML), so nothing typed or
    // taken from a web page can inject HTML into the popup.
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

    function shadowHost(tag, extraStyle = "") {
        const el = document.createElement(tag);
        el.setAttribute("style", HOST_STYLE + extraStyle);
        const shadow = el.attachShadow({ mode: "closed" });
        shadow.append(h("style", {}, STYLES));
        return { el, shadow };
    }

    // --- Keep the shop out of the popup ---
    // These listeners are added when this file loads, which in the extension is
    // before any of the shop's own scripts run, so they go first.
    function fromPopup(event) {
        return host !== null && event.composedPath().includes(host);
    }

    for (const type of ["keydown", "keyup", "keypress"]) {
        window.addEventListener(type, (event) => {
            if (!host) return;
            if (type === "keydown" && event.key === "Escape") {
                event.preventDefault();
                event.stopImmediatePropagation();
                cancel();
                return;
            }
            // Typing in the popup must not trigger the shop's keyboard shortcuts.
            // (Only the event's journey is stopped; the letters still get typed.)
            if (fromPopup(event)) event.stopImmediatePropagation();
        }, true);
    }

    // Presses inside the popup must not count as "clicked outside" for the shop's
    // own dialogs (that would close its checkout drawer behind our popup).
    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend"]) {
        window.addEventListener(type, (event) => {
            if (fromPopup(event)) event.stopImmediatePropagation();
        }, { capture: true, passive: true });
    }

    // Shops with a "focus trap" pull focus back into their own dialog. Hide our
    // focus changes from them, and take focus back if something steals it.
    window.addEventListener("focusin", (event) => {
        if (!host) return;
        event.stopImmediatePropagation();
        if (fromPopup(event)) {
            lastFocus = root.activeElement;
        } else {
            const target = lastFocus?.isConnected ? lastFocus : box.querySelector("input, textarea, button");
            target?.focus();
        }
    }, true);

    window.addEventListener("focusout", (event) => {
        if (host && (fromPopup(event) || event.relatedTarget === host)) event.stopImmediatePropagation();
    }, true);

    // --- Opening and closing ---

    function open(options = {}) {
        callbacks = options;
        draft = { product: "", reason: "" };
        accepted = false;
        clearTimeout(acceptTimer);
        if (!host) {
            const made = shadowHost("friction-pay-overlay");
            host = made.el;
            host.id = "friction-pay-overlay";
            root = made.shadow;
            box = h("div", { class: "box", role: "dialog", "aria-modal": "true", "aria-labelledby": "fpTitle" });
            root.append(h("div", { class: "backdrop" }, box));
            // Clicks inside the popup don't bubble out to the shop.
            host.addEventListener("click", (event) => event.stopPropagation());
            (options.container || document.documentElement).append(host);
        }
        renderReason();
    }

    function close() {
        clearTimeout(acceptTimer);
        acceptTimer = null;
        host?.remove();
        host = root = box = lastFocus = null;
    }

    function cancel() {
        // Once a reason is accepted, the purchase is going ahead: Escape can't undo it.
        if (!host || accepted) return;
        const done = callbacks.onCancel;
        close();
        done?.();
    }

    function setView(...children) {
        box.replaceChildren(...children);
    }

    function blockPasting(field, messageEl) {
        const stop = (event) => {
            event.preventDefault();
            messageEl.textContent = "Copy-paste is off. Type your reason yourself.";
            messageEl.className = "msg error";
        };
        field.addEventListener("paste", stop);
        field.addEventListener("drop", stop);
        field.addEventListener("beforeinput", (event) => {
            if (event.inputType === "insertFromPaste" || event.inputType === "insertFromDrop" ||
                event.inputType === "insertFromPasteAsQuotation") stop(event);
        });
    }

    // --- View 1: write your reason ---
    function renderReason() {
        const product = h("input", {
            type: "text", id: "fpProduct", autocomplete: "off",
            "aria-label": "What are you buying?",
            placeholder: "What are you buying?"
        });
        product.value = draft.product;

        const reason = h("textarea", {
            id: "fpReason",
            "aria-label": "Why do you need it?",
            placeholder: "Why do you need this right now? What problem does it solve, what do you use today, and how does it fit your budget?"
        });
        reason.value = draft.reason;

        const count = h("p", { id: "fpCount", class: "count" });
        const message = h("p", { id: "fpMessage", class: "msg", "aria-live": "polite" });
        const updateCount = () => {
            const n = globalThis.FrictionPayValidator.words(reason.value).length;
            count.textContent = `${n} / ${globalThis.FrictionPayValidator.MIN_WORDS} words`;
            count.classList.toggle("ok", n >= globalThis.FrictionPayValidator.MIN_WORDS);
        };
        reason.addEventListener("input", updateCount);
        updateCount();
        blockPasting(reason, message);

        const submit = () => {
            draft = { product: product.value, reason: reason.value };
            const result = globalThis.FrictionPayValidator.check(draft.product, draft.reason);
            if (result.valid) renderAccepted();
            else renderInvalid(result.problems);
        };

        setView(
            h("h1", { id: "fpTitle" }, "🌙 Wait a moment"),
            h("p", {}, callbacks.subtitle || "It's late. Tell your future self why you need this before you pay."),
            product,
            reason,
            count,
            message,
            h("div", { class: "actions" },
                h("button", { id: "fpCancel", type: "button", class: "secondary", onclick: cancel }, "Cancel purchase"),
                h("button", { id: "fpSubmit", type: "button", class: "primary", onclick: submit }, "Submit reason")
            )
        );
        (draft.product ? reason : product).focus();
    }

    // --- View 2: the reason wasn't good enough ---
    function renderInvalid(problems) {
        const retry = h("button", { id: "fpRetry", type: "button", class: "primary", onclick: renderReason }, "Try again");
        setView(
            h("div", { class: "icon" }, "⚠️"),
            h("h2", { id: "fpTitle" }, "Give a valid reason"),
            h("p", {}, "Your reason didn't convince Friction-Pay yet. Fix these and try again:"),
            h("ul", { class: "problems" }, ...problems.map(p => h("li", {}, p))),
            h("div", { class: "actions" },
                h("button", { id: "fpGiveUp", type: "button", class: "secondary", onclick: cancel }, "I don't need it"),
                retry
            )
        );
        retry.focus();
    }

    // --- View 3: accepted ---
    function renderAccepted() {
        accepted = true;
        setView(
            h("div", { class: "icon" }, "✅"),
            h("h2", { id: "fpTitle" }, "Reason accepted"),
            h("p", {}, "Okay, that sounds like a real need. Continuing your purchase…")
        );
        const done = callbacks.onAllow;
        const reason = { ...draft };
        acceptTimer = setTimeout(() => {
            close();
            done?.(reason);
        }, 1200);
    }

    // --- Small message at the bottom of the page ---
    function toast(text) {
        const { el, shadow } = shadowHost("friction-pay-toast",
            "inset: auto !important; bottom: 24px !important; left: 50% !important; transform: translateX(-50%) !important;");
        shadow.append(h("div", { class: "toast", role: "status" }, text));
        document.documentElement.append(el);
        setTimeout(() => el.remove(), 5000);
    }

    return { open, close, toast, isOpen: () => host !== null };
})();
