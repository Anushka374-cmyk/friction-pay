# 🌙 Friction-Pay

> **It's 2 AM. Do you *really* need those headphones?**

Friction-Pay is a Chrome extension that fights late-night impulse shopping. When you reach a checkout page, it locks the "Place order" / "Buy now" button and makes you earn your purchase first, either by writing a real justification or by solving a couple of coding problems.

## ✨ How it works

1. **Detects checkout pages:** watches the URL for words like `checkout`, `payment`, `cart` and `place-order`.
2. **Finds the buy button:** scans the page for buttons such as *Place order*, *Buy now*, *Pay now* or *Complete order*, and keeps watching (with a `MutationObserver`) for buttons that load late on single-page apps.
3. **Locks it:** the button is dimmed and clicks are intercepted.
4. **Adds friction:** a full-screen overlay gives you two ways to unlock the purchase:

| Option | What you have to do |
|--------|---------------------|
| ✍️ **Write 300 words** | Convince your future self: why you need it, what you already own, why it has to be tonight, and how it affects your budget. Answers are checked for length, variety, full sentences and real reasoning. |
| 👩‍💻 **Solve 2 coding problems** | Write `reverseString(str)` and `sumArray(arr)` in JavaScript. |

Pass either challenge and the button unlocks. 🔓

## 🕚 Night mode

The extension is designed to activate only between **11 PM and 6 AM**. That time check is currently commented out in the code for testing, so it runs at any hour. Uncomment the lines in `startFrictionPay()` to turn night mode on.

## 🛠️ Built with

- JavaScript (Chrome Extensions, **Manifest V3**)
- HTML & CSS (dark, glassmorphism-style overlay)

## 🚀 Try it locally

1. Clone or download this repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the project folder.
4. Open `test-checkout.html` (or any checkout page) and try to place an order.

## 📁 Project structure

```
friction-pay/
├── manifest.json      # Extension config (Manifest V3)
├── content.js         # Detects checkout pages, locks the button, runs the challenges
├── background.js      # Service worker
├── blocker.css        # Overlay styling
├── popup.html         # Extension popup
└── test-checkout.html # Demo checkout page for testing
```

---

<p align="center">Made with 💜 by <a href="https://github.com/Anushka374-cmyk">Anushka Patil</a></p>
