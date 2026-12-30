/* Resume template star (Irfan, 2026-12-30 — Area 10, rule M).
 *
 * Staff star favourite CV models; starred models come to the TOP of
 * the template list in a "★ Favourites" group. Stars are per login:
 * saved server-side via /api/user-preferences (key
 * "resumeTemplateStars", identity from the session cookie), so they
 * follow the staff member across centre computers and never change
 * anyone else's list. localStorage is only an instant-paint cache /
 * offline fallback.
 *
 * Self-contained: creates its own star button next to #templateSelector
 * and only moves <option> nodes (remembering each option's home group
 * so unstarring restores the original list exactly).
 */
(function () {
  "use strict";

  var CACHE_KEY = "resumeTemplateStarred";
  var select = document.getElementById("templateSelector");
  if (!select) return;

  var starred = [];
  try {
    var cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "[]");
    if (Array.isArray(cached)) starred = cached.filter(function (x) { return typeof x === "string"; });
  } catch (e) { /* cache unavailable */ }

  /* Remember every option's home group + position for exact restore. */
  var homes = {};
  Array.prototype.forEach.call(select.querySelectorAll("option"), function (option) {
    var parent = option.parentNode;
    homes[option.value] = {
      parent: parent,
      index: Array.prototype.indexOf.call(parent.children, option),
      label: option.textContent,
    };
  });

  var favGroup = document.createElement("optgroup");
  favGroup.label = "★ Favourites — your starred models";
  favGroup.id = "templateFavouritesGroup";

  /* Star button beside the selector. */
  var button = document.createElement("button");
  button.type = "button";
  button.id = "templateStarBtn";
  button.style.cssText =
    "flex:0 0 auto;width:42px;height:42px;border-radius:11px;border:1.5px solid #cbd5e1;" +
    "background:#fff;color:#cbd5e1;font-size:20px;line-height:1;cursor:pointer;" +
    "display:inline-flex;align-items:center;justify-content:center;transition:all .15s;";
  var picker = select.closest(".template-picker") || select.parentNode;
  if (picker && picker.parentNode) {
    picker.style.display = "flex";
    picker.style.alignItems = "flex-end";
    picker.style.gap = "8px";
    picker.appendChild(button);
  }

  function optionFor(value) {
    return select.querySelector('option[value="' + value + '"]');
  }

  function render() {
    var current = select.value;
    /* Restore every option home first, then lift starred to the top
       group in star order. */
    Object.keys(homes).forEach(function (value) {
      var option = optionFor(value);
      var home = homes[value];
      if (!option || !home) return;
      option.textContent = home.label;
      var ref = home.parent.children[home.index] || null;
      if (option.parentNode !== home.parent || ref !== option) {
        home.parent.insertBefore(option, ref);
      }
    });
    var valid = starred.filter(function (value) { return optionFor(value); });
    if (valid.length) {
      select.insertBefore(favGroup, select.firstChild);
      valid.forEach(function (value) {
        var option = optionFor(value);
        option.textContent = "★ " + homes[value].label;
        favGroup.appendChild(option);
      });
    } else if (favGroup.parentNode) {
      favGroup.parentNode.removeChild(favGroup);
    }
    if (current && optionFor(current)) select.value = current;
    var isStarred = starred.indexOf(select.value) !== -1;
    button.textContent = isStarred ? "★" : "☆";
    button.style.color = isStarred ? "#f59e0b" : "#cbd5e1";
    button.style.borderColor = isStarred ? "#f59e0b" : "#cbd5e1";
    button.style.background = isStarred ? "#fffbeb" : "#fff";
    button.title = isStarred
      ? "Starred — this model stays at the top of your list. Press to unstar."
      : "Star this model — starred models come to the top of your list (only your login).";
    button.setAttribute("aria-pressed", isStarred ? "true" : "false");
    button.setAttribute("aria-label", button.title);
  }

  function persist() {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(starred)); } catch (e) { /* ignore */ }
    fetch("/api/user-preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "resumeTemplateStars", value: { starred: starred }, scope: "own" }),
    }).catch(function () { /* offline: cache keeps it on this computer */ });
  }

  button.addEventListener("click", function () {
    var value = select.value;
    if (!value) return;
    var index = starred.indexOf(value);
    if (index === -1) starred.push(value);
    else starred.splice(index, 1);
    render();
    persist();
  });

  select.addEventListener("change", render);

  render();

  /* Server copy wins over the cache (follows the login across PCs). */
  fetch("/api/user-preferences", { cache: "no-store" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      var server = data && data.effective && data.effective.resumeTemplateStars;
      if (server && Array.isArray(server.starred)) {
        starred = server.starred.filter(function (x) { return typeof x === "string"; });
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(starred)); } catch (e) { /* ignore */ }
        render();
      }
    })
    .catch(function () { /* cache/default list stays */ });
})();
