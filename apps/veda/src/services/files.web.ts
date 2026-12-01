// Saving and opening the encrypted backup file in the browser.
export async function saveBackupFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function pickBackupFile(): Promise<string | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file"; input.accept = ".veda,.json,application/json";
    input.onchange = async () => { const f = input.files?.[0]; resolve(f ? await f.text() : null); };
    input.click();
  });
}
