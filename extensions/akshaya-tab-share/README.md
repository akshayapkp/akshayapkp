# AKSHAYA Tab Share — Firefox Extension (ഒരു Tab മാത്രം)

AKSHAYA POOKIPARAMB **Customer Screen Share** tool-ൽ, Mozilla Firefox-ൽ
കുറേ tab open ആയിരുന്നാലും **തിരഞ്ഞെടുത്ത ഒരു tab മാത്രം** customer-ന്
കാണാൻ share ചെയ്യാനുള്ള ചെറിയ extension.

Firefox-ന്റെ തന്നെ നിയമം കാരണം website-ന് ഒരു tab മാത്രം select ചെയ്യാൻ
പറ്റില്ല (window / full screen മാത്രം). ഈ extension Firefox-ന്റെ
`tabs.captureTab(tabId)` ഉപയോഗിച്ച് തിരഞ്ഞെടുത്ത tab മാത്രം capture ചെയ്ത്,
tool page-ലേക്ക് frame-കൾ കൊടുക്കുന്നു. അവിടെ നിന്ന് പഴയ അതേ view-only
link വഴി customer mobile-ലേക്ക് പോകും.

## സുരക്ഷ / Privacy

- **ഒരു tab മാത്രം** — മറ്റ് tab-കളും window-കളും desktop-ഉം ഒരിക്കലും
  capture ചെയ്യില്ല. Tab മാറ്റിയാലും മറ്റ് tab leak ആവില്ല.
- Capture തുടങ്ങുന്നത് staff tool-ൽ tab select ചെയ്ത് Start അമർത്തുമ്പോൾ
  മാത്രം. **Stop / tab close / സമയം കഴിഞ്ഞാൽ ഉടനെ നിൽക്കും.**
- Recording ഇല്ല, server-ൽ ഒന്നും save ആകില്ല. Frame-കൾ customer-ലേക്കുള്ള
  peer-to-peer video-യിൽ മാത്രം.
- Customer link page-ന് (`/share-view`) capture തുടങ്ങാൻ പറ്റില്ല —
  extension പ്രവർത്തിക്കുന്നത് staff tool page-ൽ (`/customer-screen-share`)
  മാത്രം, അതും AKSHAYA site-കളിൽ മാത്രം.
- ⚠️ **OTP / password / payment page ഒരിക്കലും share ചെയ്യരുത്.**
  Customer-ന് screenshot എടുക്കാൻ പറ്റും — data check-ന് മാത്രം share ചെയ്യൂ.

### Permissions എന്തുകൊണ്ട്?

| Permission | കാരണം |
|---|---|
| `tabs` | Open tab-കളുടെ പേരും icon-ഉം list-ൽ കാണിക്കാൻ (full URL page-ലേക്ക് അയക്കില്ല, domain മാത്രം) |
| `<all_urls>` (host) | Firefox-ൽ `tabs.captureTab()`-ന് ഇത് നിർബന്ധമാണ് — service tab ഏത് സർക്കാർ portal-ഉം ആവാം. Capture staff തിരഞ്ഞെടുക്കുന്ന tab-ൽ മാത്രം, tool page-ൽ നിന്ന് മാത്രം തുടങ്ങും |

Data collection declaration: `websiteContent` + `browsingActivity`
(തിരഞ്ഞെടുത്ത tab-ലെ ഉള്ളടക്കം customer-ലേക്ക് പോകുന്നതുകൊണ്ട്, Mozilla
നിയമപ്രകാരം declare ചെയ്തിരിക്കുന്നു).

---

## Install ചെയ്യാൻ — ആദ്യം test (Temporary)

Release Firefox-ൽ unsigned extension സ്ഥിരമായി install ചെയ്യാൻ Mozilla
സമ്മതിക്കില്ല. ആദ്യം test ചെയ്യാൻ temporary ആയി load ചെയ്യാം:

1. Website-ൽ **Customer Screen Share** tool തുറന്ന്
   **"Extension Download ചെയ്യൂ"** button അമർത്തി
   `akshaya-tab-share-firefox.zip` download ചെയ്ത് unzip ചെയ്യൂ.
   (Site-ൽ നിന്ന് തന്നെ കിട്ടും — വേറെ file അയക്കേണ്ടതില്ല.)
2. Firefox address bar-ൽ `about:debugging` എന്ന് type ചെയ്ത് Enter.
3. ഇടത് വശത്ത് **This Firefox** click ചെയ്യൂ.
4. **Load Temporary Add-on…** അമർത്തി, unzip ചെയ്ത folder-ലെ
   `manifest.json` select ചെയ്യൂ.
5. Toolbar-ൽ AKSHAYA Tab Share icon വരും. Website-ൽ
   **Customer Screen Share** tool തുറന്നാൽ "ഒരു Tab മാത്രം Share ചെയ്യൂ
   (Extension)" എന്ന ഭാഗത്ത് tab list കാണാം.

> ⚠️ Temporary add-on **Firefox close ചെയ്താൽ പോകും.** ഓരോ തവണയും
> വീണ്ടും load ചെയ്യേണ്ടി വരും. Test-ന് മാത്രം ഈ രീതി.

## സ്ഥിരമായി install ചെയ്യാൻ — Mozilla signing (സൗജന്യം)

സ്ഥിരം install-ന് extension Mozilla sign ചെയ്യണം. Public ആയി publish
ചെയ്യാതെ, നമ്മുടെ centre computer-കൾക്ക് മാത്രമായി sign ചെയ്യാം
(**unlisted / self-distribution**):

1. https://addons.mozilla.org -ൽ ഒരു free Mozilla account ഉണ്ടാക്കൂ
   (two-factor authentication ON ആക്കണം).
2. Developer Hub → **Submit a New Add-on** → **On your own**
   (unlisted / self-distribution) തിരഞ്ഞെടുക്കൂ.
3. ഈ extension-ന്റെ zip file upload ചെയ്യൂ. Automatic check കഴിഞ്ഞ്
   **signed `.xpi` file** download ചെയ്യാം. Store-ൽ public ആയി വരില്ല.
4. ആ signed `.xpi` file ഓരോ centre computer-ലും Firefox-ൽ തുറന്നാൽ
   (drag ചെയ്ത് ഇട്ടാൽ) **സ്ഥിരമായി install** ആവും. Restart ചെയ്താലും പോകില്ല.
5. പുതിയ version വരുമ്പോൾ version number കൂട്ടി വീണ്ടും sign ചെയ്ത്
   install ചെയ്താൽ മതി.

Command line വഴിയും ചെയ്യാം: `web-ext sign --channel=unlisted`
(AMO API key/secret വേണം — അത് secret ആണ്, chat/screenshot-ൽ അയക്കരുത്).

## Test ചെയ്യേണ്ടത് (preview)

1. Extension temporary load ചെയ്യൂ (മുകളിലെ steps).
2. Firefox-ൽ കുറേ tab തുറക്കൂ — അതിലൊന്ന് dummy service page
   (ശരിക്കുള്ള customer data വെച്ച് ആദ്യം test ചെയ്യരുത്).
3. Customer Screen Share tool-ൽ ആ ഒരു tab select ചെയ്ത് share തുടങ്ങൂ,
   30 minute വെച്ച് link സ്വന്തം phone-ൽ (mobile data) തുറക്കൂ.
4. Phone-ൽ **ആ ഒരു tab മാത്രം** കാണണം. Firefox-ൽ മറ്റ് tab-കളിലേക്ക്
   മാറി നോക്കൂ — phone-ൽ മറ്റൊന്നും വരരുത്.
5. Stop അമർത്തൂ — capture ഉടനെ നിൽക്കണം, link ചാകണം.

## Files

- `manifest.json` — MV3, gecko id `tab-share@akshayapookiparamb.in`
- `background.js` — tab list + `tabs.captureTab` frame loop (~8 fps JPEG)
- `content.js` — tool page ↔ extension bridge (AKSHAYA origins മാത്രം)
- `popup.html` / `popup.js` — status, warning, emergency Stop
- `icons/` — original icons

Version: 1.0.0
