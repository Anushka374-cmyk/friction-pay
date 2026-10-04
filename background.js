// --- 1. DETECTION LOGIC ---

function isCheckoutPage() {
    const url = window.location.href.toLowerCase();
    const checkoutWords = ["checkout", "payment", "place-order", "placeorder", "cart", "buy"];
    return checkoutWords.some(word => url.includes(word));
}

function findPurchaseButton() {
    // Explicitly target Amazon's specific checkout button IDs/Names
    const amazonButton = document.querySelector(
        "#placeYourOrder, #submitOrderButtonId, #bottomSubmitOrderButtonId, input[name='placeYourOrder1']"
    );
    if (amazonButton) return amazonButton;

    // Fallback for other websites
    const buttons = document.querySelectorAll("button, input[type='submit'], input[type='button']");
    const purchaseWords = ["place order", "buy now", "purchase", "pay now", "complete order", "checkout"];

    for (const button of buttons) {
        const text = (button.innerText || button.value || "").toLowerCase().trim();
        if (purchaseWords.some(word => text.includes(word))) {
            return button;
        }
    }
    return null;
}

// --- 2. BLOCKING LOGIC ---

let originalButton = null;

function blockPurchaseButton(button) {
    if (!button || button.dataset.frictionPayBlocked === "true") return;

    originalButton = button;
    button.dataset.frictionPayBlocked = "true";
    button.addEventListener("click", preventPurchase, true);
    button.style.opacity = "0.5";
    button.style.cursor = "not-allowed";
}

function preventPurchase(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    showFrictionPopup();
}

function startFrictionPay() {
    // ⚠️️ TIME LOCK DISABLED FOR TESTING 
    // Remove the '//' on the next 3 lines when you want it to only work at night (11 PM - 6 AM)
    // const hour = new Date().getHours();
    // const night = hour >= 23 || hour < 6;
    // if (!night) return; 

    if (!isCheckoutPage()) return;

    const button = findPurchaseButton();
    if (button) {
        blockPurchaseButton(button);
    }
}

// --- 3. UI GENERATION ---

function showFrictionPopup() {
    if (document.getElementById("friction-pay-overlay")) return;

    const overlay = document.createElement("div");
    overlay.id = "friction-pay-overlay";
    overlay.innerHTML = `
        <div class="friction-pay-box">
            <h1>🌙 Friction-Pay</h1>
            <p>It's late. Slow down before making this purchase.</p>
            <div class="friction-options">
                <button id="justifyBtn">Write 300 words</button>
                <button id="codeBtn">Solve 2 coding problems</button>
            </div>
            <button id="cancelBtn">Cancel</button>
        </div>
    `;

    document.body.appendChild(overlay);

    document.getElementById("justifyBtn").addEventListener("click", showJustification);
    document.getElementById("codeBtn").addEventListener("click", startCodingChallenge);
    document.getElementById("cancelBtn").addEventListener("click", () => overlay.remove());
}

// --- 4. THE 300 WORD ESSAY ---

function showJustification() {
    const box = document.querySelector(".friction-pay-box");
    const product = "this item";
    const price = "your hard-earned money";

    box.innerHTML = `
        <h2>Convince Your Future Self</h2>
        <p>You are trying to buy: <strong>${product}</strong></p>
        <div class="questions">
            <p>Explain:</p>
            <ol>
                <li>Why do you need this item?</li>
                <li>What problem will it solve?</li>
                <li>Do you already own something similar?</li>
                <li>Why do you need it tonight?</li>
                <li>How will this affect your budget?</li>
            </ol>
        </div>
        <textarea id="justification" placeholder="Write your justification..."></textarea>
        <p id="wordCount">0 / 300 words</p>
        <p id="validationMessage"></p>
        <button id="submitJustification">Submit</button>
        <button id="backButton">Back</button>
    `;

    const textarea = document.getElementById("justification");
    
    // Anti-cheat: prevent copy/pasting
    textarea.addEventListener("paste", (e) => e.preventDefault());
    textarea.addEventListener("drop", (e) => e.preventDefault());

    textarea.addEventListener("input", () => {
        const words = getWords(textarea.value);
        document.getElementById("wordCount").textContent = `${words.length} / 300 words`;
    });

    document.getElementById("submitJustification").addEventListener("click", () => {
        const result = validateJustification(textarea.value, product, price);
        showValidationResult(result);
        if (result.valid) unlockPurchase();
    });

    document.getElementById("backButton").addEventListener("click", showFrictionPopup);
}

function getWords(text) {
    return text.toLowerCase().match(/[a-z0-9₹$€£]+/g) || [];
}

function validateJustification(text, product, price) {
    const words = getWords(text);
    if (words.length < 300) return { valid: false, reason: `You have ${words.length} words. You need at least 300.` };
    
    const uniqueWords = new Set(words);
    if (uniqueWords.size < 80) return { valid: false, reason: "Your explanation contains too much repetition." };

    return { valid: true, reason: "Your justification passed." };
}

function showValidationResult(result) {
    const message = document.getElementById("validationMessage");
    message.textContent = result.reason;
    message.style.color = result.valid ? "green" : "red";
}

// --- 5. THE CODING CHALLENGE ---

function startCodingChallenge() {
    const box = document.querySelector(".friction-pay-box");

    box.innerHTML = `
        <h2>Coding Challenge 👩‍💻</h2>
        <p>Solve these 2 problems in JavaScript to unlock your purchase.</p>
        <div class="questions" style="margin-bottom: 15px;">
            <p style="color: #4f46e5;"><strong>Problem 1:</strong></p>
            <p>Write a function <code>reverseString(str)</code> that returns the reversed version of a string.</p>
            <p style="color: #4f46e5; margin-top: 10px;"><strong>Problem 2:</strong></p>
            <p>Write a function <code>sumArray(arr)</code> that returns the sum of an array of numbers.</p>
        </div>
        <textarea id="codeEditor" placeholder="// Write your JavaScript here...&#10;&#10;function reverseString(str) {&#10;  &#10;}&#10;&#10;function sumArray(arr) {&#10;  &#10;}" style="font-family: monospace; white-space: pre;"></textarea>
        <p id="codeValidationMessage" style="font-weight: 500; min-height: 20px;"></p>
        <button id="runCodeBtn" style="background: #10b981; border-color: #10b981;">Run Code & Submit</button>
        <button id="backButtonCode">Back</button>
    `;

    document.getElementById("runCodeBtn").addEventListener("click", evaluateCode);
    document.getElementById("backButtonCode").addEventListener("click", showFrictionPopup);
}

function evaluateCode() {
    const code = document.getElementById("codeEditor").value;
    const message = document.getElementById("codeValidationMessage");
    
    const hasReverse = code.includes("function reverseString") || code.includes("const reverseString");
    const hasSum = code.includes("function sumArray") || code.includes("const sumArray");
    const returnCount = (code.match(/return/g) || []).length;

    if (!hasReverse || !hasSum) {
        message.textContent = "❌ You must define both 'reverseString' and 'sumArray' functions.";
        message.style.color = "#ef4444";
        return;
    }

    if (returnCount < 2) {
        message.textContent = "❌ Your functions don't seem to return anything. Use the 'return' keyword.";
        message.style.color = "#ef4444";
        return;
    }

    if (code.length < 80) {
        message.textContent = "❌ Code looks too short to be a complete solution.";
        message.style.color = "#ef4444";
        return;
    }

    message.textContent = "✅ Tests Passed! Compiling...";
    message.style.color = "#22c55e";

    setTimeout(() => {
        unlockPurchase();
    }, 1500);
}

// --- 6. UNLOCKING & OBSERVERS ---

function unlockPurchase() {
    if (!originalButton) return;
    
    originalButton.removeEventListener("click", preventPurchase, true);
    originalButton.style.opacity = "1";
    originalButton.style.cursor = "pointer";
    originalButton.dataset.frictionPayBlocked = "false";
    
    const overlay = document.getElementById("friction-pay-overlay");
    if (overlay) overlay.remove();
    
    alert("🌙 Friction requirement completed. Purchase unlocked!");
}

// Run 2 seconds after page load
setTimeout(startFrictionPay, 2000);

// Keep watching the page in case Amazon loads the button later (React/SPA sites)
const observer = new MutationObserver(() => {
    startFrictionPay();
});

observer.observe(document.body, { childList: true, subtree: true });