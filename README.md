# 🌙 Friction-Pay

> **It's 2 AM. Do you *really* need those headphones?**

Friction-Pay is a Chrome extension that fights late-night impulse shopping. When you reach a checkout page, it locks the "Place order" / "Buy now" button and makes you earn your purchase first, either by writing a real justification or by solving a couple of coding problems.

## ✨ How it works

1. **Detects checkout pages:** watches the URL for words like `checkout`, `payment`, `cart` and `place-order`, including on single-page shops where the URL changes without a reload.
2. **Locks every buy button:** *Place order*, *Buy now*, *Pay*, *Complete purchase* and Amazon's own order buttons are dimmed and blocked, including duplicates and buttons that load late. Pressing Enter in the checkout form is blocked too.
3. **Adds friction:** a full-screen overlay gives you two ways to unlock the purchase:

| Option | What you have to do |
|--------|---------------------|
| ✍️ **Write 300 words** | Say what you're buying and what it costs, then convince your future self: why you need it, what you already own, why it has to be tonight, and how it affects your budget. Copy-paste is disabled, and answers are checked for length, repetition, full sentences and real reasoning. |
| 👩‍💻 **Solve 2 coding problems** | Two random JavaScript problems (from reverse a string, sum an array, count vowels, find the max, check a palindrome). Your code is **actually run against test cases** in a sandbox, so it has to work. |

4. **Unlocks for 10 minutes:** pass either challenge and that site stays unlocked for 10 minutes, long enough to finish checking out.

## 🕚 Night mode & settings

Click the extension icon to open the settings popup:

- **Protection on/off**
- **Only at night:** active only during your night hours (default **11 PM to 6 AM**). Turn it off to test Friction-Pay during the day.
- **Night hours:** choose your own start and end time.
- **Lock everything again:** cancels any 10-minute unlocks.

## 🛠️ Built with

- JavaScript (Chrome Extensions, **Manifest V3**)
- HTML & CSS (dark, glassmorphism-style overlay)
- A sandboxed extension page to safely run the coding-challenge answers

## 🚀 Try it locally

1. Clone or download this repo.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the project folder.
4. In the Friction-Pay popup, turn off **Only at night**.
5. Open the test page: **[anushka374-cmyk.github.io/friction-pay/test-checkout.html](https://anushka374-cmyk.github.io/friction-pay/test-checkout.html)** and try every way of placing the order.

## 📁 Project structure

```
friction-pay/
├── manifest.json      # Extension config (Manifest V3)
├── content.js         # Detects checkout pages, locks buy buttons, shows the challenges
├── blocker.css        # Overlay styling
├── sandbox.html       # Sandboxed page that runs coding-challenge answers
├── sandbox.js         # Test cases for the coding problems
├── background.js      # Service worker: sets default settings on install
├── popup.html         # Settings popup
├── popup.js           # Saves settings
└── test-checkout.html # Fake checkout page for testing
```

## 📝 Changelog

**v1.1.0**
- Fixed: unlocking a purchase re-locked the button instantly.
- Fixed: the essay only worked for one hardcoded product (Sony headphones).
- Fixed: the coding challenge could be passed with empty functions; answers now run against real tests.
- Fixed: Enter-key submits, second "Place order" buttons and early click handlers could skip the lock.
- Fixed: "Back" buttons did nothing.
- Fixed: newer code was sitting in the service worker, where it could never run.
- Added: settings popup with night mode, custom hours and re-lock.
- Added: paste blocking, a 10-minute unlock, a real test checkout page, and faster page scanning.

---

<p align="center">Made with 💜 by <a href="https://github.com/Anushka374-cmyk">Anushka Patil</a></p>
