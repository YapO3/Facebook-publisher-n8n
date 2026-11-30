// === public/js/logview.js ===
function appendLogLine(m, c){
  const el = document.getElementById("log"); if (!el) return;
  const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 30;
  el.innerHTML += `<span class="${c || ""}">${m}</span>\n`;
  if (atBottom) el.scrollTop = el.scrollHeight;
}
function clearLog(){ const el = document.getElementById("log"); if (el) el.innerHTML = ""; }

const logEventSource = new EventSource("/logs-stream");
logEventSource.onmessage = e => {
  const line = JSON.parse(e.data);
  let cls = "";
  if (/❌|failed|Error/.test(line)) cls = "err";
  else if (/✅|published|\[switch\]/.test(line)) cls = "ok";
  else if (/⏳|Waiting|Uploading|🔄|🔎|✍️/.test(line)) cls = "wait";
  appendLogLine("🖥️ " + line, cls);
};
