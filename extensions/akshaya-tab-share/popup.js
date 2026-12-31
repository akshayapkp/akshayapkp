"use strict";

const statusEl = document.getElementById("status");
const stopBtn = document.getElementById("stop");

async function refresh() {
  try {
    const res = await browser.runtime.sendMessage({
      protocol: 1,
      type: "popup-status",
    });
    if (res && res.sharing) {
      statusEl.style.display = "block";
      statusEl.textContent = `● ഇപ്പോൾ share ചെയ്യുന്നു: ${res.title || "തിരഞ്ഞെടുത്ത tab"}`;
      stopBtn.style.display = "block";
    } else {
      statusEl.style.display = "none";
      stopBtn.style.display = "none";
    }
  } catch {
    statusEl.style.display = "none";
    stopBtn.style.display = "none";
  }
}

document.getElementById("open").addEventListener("click", () => {
  void browser.tabs.create({
    url: "https://akshayapkp.vercel.app/customer-screen-share",
  });
  window.close();
});

stopBtn.addEventListener("click", async () => {
  await browser.runtime
    .sendMessage({ protocol: 1, type: "popup-stop" })
    .catch(() => {});
  await refresh();
});

void refresh();
