# 🌙 Friction-Pay

> **Sleep on it. Then buy it.**

Friction-Pay is a free browser extension that stops late-night impulse shopping. Click **"Proceed to pay"** at night on any shopping website, and before anything happens it asks you one question: **why do you really need this?** A real reason lets your purchase continue. A weak one gets a "Give a valid reason" popup.

### 🌐 Website: [anushka374-cmyk.github.io/friction-pay](https://anushka374-cmyk.github.io/friction-pay/)

## ✨ How it works

1. **You click "Proceed to pay"** (or Proceed, Place order, Pay now, Pay ₹…, Buy now, Checkout, Continue to payment, Book now and many more, including Hindi labels) on any shopping site between 11 PM and 6 AM.
2. **Friction-Pay steps in** and asks what you're buying and why you need it.
3. **Your reason is checked.** It must be at least 40 words and 3 real sentences, mention the product, explain the need, say why it can't wait (or what you use now), and talk about your budget. "Just want it", "bored" and "on sale" reasons don't count, and copy-paste is blocked.
4. **Valid → your purchase continues automatically**, and that site stays unlocked for 10 minutes so the payment and OTP pages aren't interrupted.
5. **Not valid → "Give a valid reason"** lists exactly what's missing, so you can try again or decide you don't need it.

## 📥 Install

1. [Download the zip](https://github.com/Anushka374-cmyk/friction-pay/archive/refs/heads/main.zip) and unzip it.
2. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `friction-pay-main` folder.
4. Updating from v1.3.1 or older? Reload your open shopping tabs once (or restart the browser).
5. Pin the 🌙 icon. Click it to change your night hours or turn Friction-Pay off.

Works in Chrome, Edge, Brave and Opera on laptops and desktops. Phones and shopping apps don't support browser extensions.

## 🔒 Privacy

Friction-Pay has no servers, accounts or tracking. Your reason is checked inside your browser and never sent anywhere. Only your settings and the 10-minute unlock are saved, on your own device.

## 🛠️ Built with

- JavaScript (Chrome Extensions, **Manifest V3**)
- HTML & CSS (dark glassmorphism popup)

## 📁 Project structure

```
friction-pay/
├── manifest.json   # Extension config (Manifest V3)
├── content.js      # Finds pay buttons, stops the click, continues after a valid reason
├── overlay.js      # The popup: reason, "Give a valid reason", accepted
├── validator.js    # Decides whether a reason is valid
├── blocker.css     # Popup styling
├── background.js   # Sets default settings on install
├── popup.html/js   # Settings (night hours, on/off, re-lock)
├── icon*.png       # Extension icons
└── index.html      # The public website (uses the same popup and validator)
```

## 📝 Changelog

**v1.4.0**
- Purchases now always continue after a valid reason, including on shops that place the order on button press/release instead of a click.
- The popup sits in its own sealed Shadow DOM: shop styles can't break it, shop scripts can't read your reason, and shop keyboard shortcuts and focus traps no longer interfere with typing.
- Pay buttons inside iframes (payment widgets) are caught too, and their popup opens full-size in the main page.
- The 10-minute unlock now carries over to the payment gateway and bank OTP pages a shop sends you to (Razorpay, Paytm, PayU, PhonePe, Stripe, PayPal and more).
- Reasons written in Hindi (or Hinglish) are accepted. Short product names like "TV" or "AC" work, "Rs. 1,299.50" no longer breaks sentence counting, and "headphones" matches "headphone".
- Picking the same start and end hour now means "always on" instead of silently turning protection off.
- Fewer false alarms: product-review pages, shipping-policy pages and "Next" buttons near a price are no longer stopped.
- Escape on the "Reason accepted" screen can't cancel a purchase that's already going ahead.
- Much lighter on big shops: only new or changed parts of a page are re-checked.
- Keeps working after the extension updates, and starts in already-open tabs right after install.

**v1.3.1**
- Fixed the popup showing huge, unreadable text on shops that change the page's base font size (like Savana).

**v1.3.0**
- Catches far more checkout buttons: "Proceed to Buy", "Click to pay", "Pay with UPI/PhonePe", "Use this payment method", "Secure checkout", "Confirm & pay", "Book tickets", "Cash on delivery", Hindi labels like "भुगतान करें", and more.
- Vague buttons like a plain "Proceed" or "Continue" are caught when they sit next to a price total (for example Nykaa's bag panel) or on a checkout page, but not on ordinary forms.
- Works with shops that build buttons from plain divs and spans (Flipkart, Myntra and other React sites).

**v1.2.0**
- Works on any shopping site: catches "Proceed to pay", "Pay ₹…", "Place order", "Buy now" even outside checkout pages.
- Simpler flow: one reason box, a "Give a valid reason" popup with exactly what's missing, and automatic continue after a valid reason.
- New public website with a live demo, install guide and privacy policy.
- New icon. Removed the coding challenge and the test page.

**v1.1.0**
- Fixed unlocks re-locking instantly, the hardcoded product, fake-able coding answers, Enter-key and duplicate-button bypasses, and dead Back buttons. Added the settings popup.

---

<p align="center">Made with 💜 by <a href="https://github.com/Anushka374-cmyk">Anushka Patil</a></p>
