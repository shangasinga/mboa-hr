interface Downloads { save(file: { filename: string; data: string }): Promise<unknown> }
interface Host { use(name: "downloads"): Promise<Downloads | null> }
const host = (window as unknown as { claude?: Host }).claude;

/** Printing is blocked inside a shared Claude page, but works on your own site. */
export const canPrint = !host;

/** Saves a file. Sensitive exports never fall back to copying their contents. */
export async function saveFile(filename: string, data: string, options: { mime?: string; sensitive?: boolean } = {}): Promise<string> {
  if (!host) {
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob([data], { type: options.mime ?? "text/csv" }));
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return `Saved ${filename}`;
  }
  const downloads = await Promise.race([host.use("downloads"), new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))]);
  if (downloads) {
    try {
      await downloads.save({ filename, data });
      return `Saved ${filename}`;
    } catch {
      return "The file wasn't saved";
    }
  }
  if (options.sensitive) return "Saving isn't available here. The sensitive file was not copied to the clipboard.";
  return copyText(data, "Saving isn't available on a shared link, so the file's contents were copied. Paste them into a spreadsheet.");
}

export async function copyText(text: string, done: string): Promise<string> {
  try {
    await navigator.clipboard.writeText(text);
    return done;
  } catch {
    return "Your browser blocked copying. Select the text and copy it yourself.";
  }
}
