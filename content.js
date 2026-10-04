function isCheckoutPage() {

    const url =
        window.location.href.toLowerCase();

    const checkoutWords = [
        "checkout",
        "payment",
        "place-order",
        "placeorder",
        "cart"
    ];

    return checkoutWords.some(
        word => url.includes(word)
    );
}
function findPurchaseButton() {

    const buttons =
        document.querySelectorAll(
            "button, input[type='submit'], input[type='button']"
        );

    const purchaseWords = [
        "place order",
        "buy now",
        "purchase",
        "pay now",
        "complete order",
        "checkout"
    ];

    for (const button of buttons) {

        const text = (
            button.innerText ||
            button.value ||
            ""
        ).toLowerCase().trim();

        if (
            purchaseWords.some(
                word => text.includes(word)
            )
        ) {
            return button;
        }
    }

    return null;
}
let originalButton = null;


function blockPurchaseButton(button) {

    if (!button) {
        return;
    }

    if (
        button.dataset.frictionPayBlocked === "true"
    ) {
        return;
    }

    originalButton = button;

    button.dataset.frictionPayBlocked =
        "true";

    button.addEventListener(
        "click",
        preventPurchase,
        true
    );

    button.style.opacity = "0.5";

    button.style.cursor =
        "not-allowed";
}


function preventPurchase(event) {

    event.preventDefault();

    event.stopImmediatePropagation();

    showFrictionPopup();
}
function showFrictionPopup() {

    if (
        document.getElementById(
            "friction-pay-overlay"
        )
    ) {
        return;
    }

    const overlay =
        document.createElement("div");

    overlay.id =
        "friction-pay-overlay";

    overlay.innerHTML = `

        <div class="friction-pay-box">

            <h1>🌙 Friction-Pay</h1>

            <p>
                It's late.
                Slow down before making this purchase.
            </p>

            <div class="friction-options">

                <button id="justifyBtn">
                    Write 300 words
                </button>

                <button id="codeBtn">
                    Solve 2 coding problems
                </button>

            </div>

            <button id="cancelBtn">
                Cancel
            </button>

        </div>
    `;

    document.body.appendChild(overlay);


    document
        .getElementById("justifyBtn")
        .addEventListener(
            "click",
            showJustification
        );


    document
        .getElementById("codeBtn")
        .addEventListener(
            "click",
            startCodingChallenge
        );


    document
        .getElementById("cancelBtn")
        .addEventListener(
            "click",
            () => overlay.remove()
        );
}
function startFrictionPay() {
    // Commenting out the time check for testing!
    // const hour = new Date().getHours();
    // const night = hour >= 23 || hour < 6;
    // if (!night) return;

    if (!isCheckoutPage()) {
        return;
    }

    const button = findPurchaseButton();

    if (button) {
        blockPurchaseButton(button);
    }
}

setTimeout(
    startFrictionPay,
    2000
);
const observer =
    new MutationObserver(() => {

        startFrictionPay();

    });


observer.observe(
    document.body,
    {
        childList: true,
        subtree: true
    }
);
function showJustification() {

    const box =
        document.querySelector(
            ".friction-pay-box"
        );

    const product =
        "Sony WH-1000XM5 Headphones";

    const price =
        "₹29,990";


    box.innerHTML = `

        <h2>
            Convince Your Future Self
        </h2>

        <p>
            You are trying to buy:
            <strong>${product}</strong>
        </p>

        <p>
            Price:
            <strong>${price}</strong>
        </p>

        <div class="questions">

            <p>Explain:</p>

            <ol>

                <li>
                    Why do you need this item?
                </li>

                <li>
                    What problem will it solve?
                </li>

                <li>
                    Do you already own something similar?
                </li>

                <li>
                    Why do you need it tonight?
                </li>

                <li>
                    How will this affect your budget?
                </li>

            </ol>

        </div>


        <textarea
            id="justification"
            placeholder="Write your justification..."
        ></textarea>


        <p id="wordCount">
            0 / 300 words
        </p>


        <p id="validationMessage"></p>


        <button id="submitJustification">
            Submit
        </button>


        <button id="backButton">
            Back
        </button>

    `;


    const textarea =
        document.getElementById(
            "justification"
        );


    textarea.addEventListener(
        "input",
        () => {

            const words =
                getWords(
                    textarea.value
                );

            document.getElementById(
                "wordCount"
            ).textContent =
                `${words.length} / 300 words`;

        }
    );


    document
        .getElementById(
            "submitJustification"
        )
        .addEventListener(
            "click",
            () => {

                const result =
                    validateJustification(
                        textarea.value,
                        product,
                        price
                    );


                showValidationResult(
                    result
                );


                if (result.valid) {

                    unlockPurchase();

                }

            }
        );


    document
        .getElementById("backButton")
        .addEventListener(
            "click",
            showFrictionPopup
        );
}
function getWords(text) {

    return text
        .toLowerCase()
        .match(/[a-z0-9₹$€£]+/g) || [];

}
function validateJustification(
    text,
    product,
    price
) {

    const words =
        getWords(text);


    // 1. Minimum 300 words

    if (words.length < 300) {

        return {
            valid: false,
            reason:
                `You have ${words.length} words. ` +
                `You need at least 300.`
        };

    }


    // 2. Unique vocabulary

    const uniqueWords =
        new Set(words);

    if (uniqueWords.size < 80) {

        return {
            valid: false,
            reason:
                "Your explanation contains too much repetition."
        };

    }


    // 3. At least 5 sentences

    const sentences =
        text
            .split(/[.!?]+/)
            .filter(
                sentence =>
                    sentence.trim().length > 10
            );

    if (sentences.length < 5) {

        return {
            valid: false,
            reason:
                "Please write at least 5 proper sentences."
        };

    }


    const lowerText =
        text.toLowerCase();


    // 4. Product must be mentioned

    const productWords =
        product
            .toLowerCase()
            .split(/\s+/)
            .filter(
                word =>
                    word.length > 3
            );


    const productMentioned =
        productWords.some(
            word =>
                lowerText.includes(word)
        );


    if (!productMentioned) {

        return {
            valid: false,
            reason:
                "Mention the item you are purchasing."
        };

    }


    // 5. Explain why it is needed

    const needWords = [
        "need",
        "necessary",
        "useful",
        "require",
        "problem",
        "solve",
        "help"
    ];


    const hasNeedReason =
        needWords.some(
            word =>
                lowerText.includes(word)
        );


    if (!hasNeedReason) {

        return {
            valid: false,
            reason:
                "Explain why you need this item."
        };

    }


    // 6. Current alternative

    const alternativeWords = [
        "currently",
        "already",
        "alternative",
        "instead",
        "current",
        "using"
    ];


    const hasAlternative =
        alternativeWords.some(
            word =>
                lowerText.includes(word)
        );


    if (!hasAlternative) {

        return {
            valid: false,
            reason:
                "Explain what you currently use or own."
        };

    }


    // 7. Explain tonight's timing

    const timingWords = [
        "tonight",
        "today",
        "now",
        "late",
        "night",
        "urgent"
    ];


    const explainsTiming =
        timingWords.some(
            word =>
                lowerText.includes(word)
        );


    if (!explainsTiming) {

        return {
            valid: false,
            reason:
                "Explain why you want to buy it tonight."
        };

    }


    // 8. Discuss money

    const moneyWords = [
        "money",
        "budget",
        "cost",
        "price",
        "expensive",
        "afford",
        "rupees",
        "saving",
        "salary",
        "income"
    ];


    const discussesMoney =
        moneyWords.some(
            word =>
                lowerText.includes(word)
        );


    if (!discussesMoney) {

        return {
            valid: false,
            reason:
                "Explain how this affects your budget."
        };

    }


    // Everything passed

    return {
        valid: true,
        reason:
            "Your justification passed."
    };

}
function showValidationResult(result) {

    const message =
        document.getElementById(
            "validationMessage"
        );


    message.textContent =
        result.reason;


    message.style.color =
        result.valid
            ? "green"
            : "red";

}
function unlockPurchase() {

    if (!originalButton) {
        return;
    }


    originalButton
        .removeEventListener(
            "click",
            preventPurchase,
            true
        );


    originalButton.style.opacity =
        "1";


    originalButton.style.cursor =
        "pointer";


    originalButton.dataset
        .frictionPayBlocked =
        "false";


    const overlay =
        document.getElementById(
            "friction-pay-overlay"
        );


    if (overlay) {
        overlay.remove();
    }


    alert(
        "🌙 Friction requirement completed. Purchase unlocked!"
    );

}
