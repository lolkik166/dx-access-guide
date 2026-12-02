const form = document.querySelector("#admin-form");
const notice = document.querySelector("#admin-notice");
const result = document.querySelector("#admin-result");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  notice.textContent = "Создаю коды…";
  result.replaceChildren();
  try {
    const response = await fetch("/api/admin/issue", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${document.querySelector("#admin-password").value}`
      },
      body: JSON.stringify({ count: document.querySelector("#code-count").value })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Не удалось создать коды.");
    document.querySelector("#admin-password").value = "";
    notice.textContent = "Готово. Скопируй каждый код в сообщение авто-выдачи.";
    data.codes.forEach((code) => {
      const row = document.createElement("div");
      row.className = "issued-code";
      const value = document.createElement("span");
      value.textContent = code;
      const copy = document.createElement("button");
      copy.className = "copy-code";
      copy.type = "button";
      copy.textContent = "Копировать";
      copy.addEventListener("click", async () => {
        await navigator.clipboard.writeText(code);
        copy.textContent = "Скопировано";
        setTimeout(() => { copy.textContent = "Копировать"; }, 1400);
      });
      row.append(value, copy);
      result.append(row);
    });
  } catch (error) {
    notice.textContent = error.message || "Нет связи с сервером.";
  }
});
