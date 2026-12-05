// popup.js - Settings for Friction-Pay (MV3 popups can't use inline scripts)

const DEFAULT_SETTINGS = {
    enabled: true,
    nightOnly: true,
    startHour: 23,
    endHour: 6
};

const $ = (id) => document.getElementById(id);

function hourLabel(h) {
    const suffix = h < 12 ? "AM" : "PM";
    return `${h % 12 === 0 ? 12 : h % 12} ${suffix}`;
}

for (const id of ["startHour", "endHour"]) {
    for (let h = 0; h < 24; h++) {
        $(id).append(new Option(hourLabel(h), h));
    }
}

function render(s) {
    $("enabled").checked = s.enabled;
    $("nightOnly").checked = s.nightOnly;
    $("startHour").value = s.startHour;
    $("endHour").value = s.endHour;
    $("hours").classList.toggle("disabled", !s.nightOnly);

    if (!s.enabled) {
        $("status").textContent = "Protection is off.";
    } else if (s.nightOnly && Number(s.startHour) === Number(s.endHour)) {
        // Same start and end hour: Friction-Pay treats that as the whole day.
        $("status").textContent = "Active all day and night (start and end are the same hour).";
    } else if (s.nightOnly) {
        $("status").textContent = `Active from ${hourLabel(Number(s.startHour))} to ${hourLabel(Number(s.endHour))}.`;
    } else {
        $("status").textContent = "Active all the time.";
    }
}

async function save() {
    const settings = {
        enabled: $("enabled").checked,
        nightOnly: $("nightOnly").checked,
        startHour: Number($("startHour").value),
        endHour: Number($("endHour").value)
    };
    await chrome.storage.sync.set(settings);
    render(settings);
}

chrome.storage.sync.get(DEFAULT_SETTINGS).then(render);

for (const id of ["enabled", "nightOnly", "startHour", "endHour"]) {
    $(id).addEventListener("change", save);
}

// Clear every "unlocked for 10 minutes" pass.
$("relock").addEventListener("click", async () => {
    const all = await chrome.storage.local.get(null);
    const keys = Object.keys(all).filter((k) => k.startsWith("unlock:") || k.startsWith("fp-result:"));
    await chrome.storage.local.remove(keys);
    $("relock").textContent = "Locked ✔";
    setTimeout(() => ($("relock").textContent = "Lock everything again"), 1500);
});
