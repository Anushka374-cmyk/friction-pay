// overlay.js - The Friction-Pay popup: ask for a reason, check it, and either
// allow the purchase or ask for a valid reason.
// Shared by the extension (content.js) and the website demo (index.html).
// Needs validator.js to be loaded first.

const FrictionPayOverlay = (() => {
    let overlay = null;
    let box = null;
    let draft = { product: "", reason: "" };
    let callbacks = {};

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

    function open(options = {}) {
        callbacks = options;
        draft = { product: "", reason: "" };
        if (!overlay) {
            box = h("div", { class: "friction-pay-box", role: "dialog", "aria-modal": "true" });
            overlay = h("div", { id: "friction-pay-overlay" }, box);
            (options.container || document.documentElement).append(overlay);
            document.addEventListener("keydown", onEscape, true);
        }
        renderReason();
    }

    function close() {
        overlay?.remove();
        overlay = box = null;
        document.removeEventListener("keydown", onEscape, true);
    }

    function cancel() {
        close();
        callbacks.onCancel?.();
    }

    function onEscape(event) {
        if (event.key === "Escape") cancel();
    }

    function setView(...children) {
        box.replaceChildren(...children);
    }

    function blockPasting(field, messageEl) {
        const stop = (event) => {
            event.preventDefault();
            messageEl.textContent = "Copy-paste is off. Type your reason yourself.";
            messageEl.className = "fp-msg fp-error";
        };
        field.addEventListener("paste", stop);
        field.addEventListener("drop", stop);
        field.addEventListener("beforeinput", (event) => {
            if (event.inputType === "insertFromPaste" || event.inputType === "insertFromDrop") stop(event);
        });
    }

    // --- View 1: write your reason ---
    function renderReason() {
        const product = h("input", {
            type: "text", id: "fpProduct", autocomplete: "off",
            placeholder: "What are you buying?"
        });
        product.value = draft.product;

        const reason = h("textarea", {
            id: "fpReason",
            placeholder: "Why do you need this right now? What problem does it solve, what do you use today, and how does it fit your budget?"
        });
        reason.value = draft.reason;

        const count = h("p", { id: "fpCount", class: "fp-count" });
        const message = h("p", { id: "fpMessage", class: "fp-msg" });
        const updateCount = () => {
            const n = FrictionPayValidator.words(reason.value).length;
            count.textContent = `${n} / ${FrictionPayValidator.MIN_WORDS} words`;
            count.classList.toggle("fp-ok", n >= FrictionPayValidator.MIN_WORDS);
        };
        reason.addEventListener("input", updateCount);
        updateCount();
        blockPasting(reason, message);

        const submit = () => {
            draft = { product: product.value, reason: reason.value };
            const result = FrictionPayValidator.check(draft.product, draft.reason);
            if (result.valid) renderAccepted();
            else renderInvalid(result.problems);
        };

        setView(
            h("h1", {}, "🌙 Wait a moment"),
            h("p", {}, callbacks.subtitle || "It's late. Tell your future self why you need this before you pay."),
            product,
            reason,
            count,
            message,
            h("div", { class: "fp-actions" },
                h("button", { id: "fpCancel", class: "fp-secondary", onclick: cancel }, "Cancel purchase"),
                h("button", { id: "fpSubmit", class: "fp-primary", onclick: submit }, "Submit reason")
            )
        );
        (draft.product ? reason : product).focus();
    }

    // --- View 2: the reason wasn't good enough ---
    function renderInvalid(problems) {
        setView(
            h("div", { class: "fp-icon fp-icon-warn" }, "⚠️"),
            h("h2", {}, "Give a valid reason"),
            h("p", {}, "Your reason didn't convince Friction-Pay yet. Fix these and try again:"),
            h("ul", { class: "fp-problems" }, ...problems.map(p => h("li", {}, p))),
            h("div", { class: "fp-actions" },
                h("button", { id: "fpGiveUp", class: "fp-secondary", onclick: cancel }, "I don't need it"),
                h("button", { id: "fpRetry", class: "fp-primary", onclick: renderReason }, "Try again")
            )
        );
        box.querySelector("#fpRetry").focus();
    }

    // --- View 3: accepted ---
    function renderAccepted() {
        setView(
            h("div", { class: "fp-icon fp-icon-ok" }, "✅"),
            h("h2", {}, "Reason accepted"),
            h("p", {}, "Okay, that sounds like a real need. Continuing your purchase…")
        );
        setTimeout(() => {
            close();
            callbacks.onAllow?.({ ...draft });
        }, 1200);
    }

    return { open, close, isOpen: () => overlay !== null };
})();
