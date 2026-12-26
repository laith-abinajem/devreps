import { execFile } from "node:child_process";

export type DesktopTarget = "linux" | "mac" | "windows";

/** Where a notification can reach the user's screen, or undefined on a remote machine. */
export function desktopTarget(platform: NodeJS.Platform, remoteName: string | undefined): DesktopTarget | undefined {
  if (remoteName === "wsl") return "windows";
  if (remoteName !== undefined) return undefined;
  if (platform === "darwin") return "mac";
  if (platform === "win32") return "windows";
  return platform === "linux" ? "linux" : undefined;
}

export function notificationCommand(target: DesktopTarget, title: string, body: string): { file: string; args: string[] } {
  switch (target) {
    case "linux":
      return { file: "notify-send", args: ["--app-name=DevReps", "--", title, body] };
    case "mac":
      return {
        file: "osascript",
        args: [
          "-e", "on run argv",
          "-e", "display notification (item 2 of argv) with title (item 1 of argv)",
          "-e", "end run",
          title, body,
        ],
      };
    case "windows":
      return {
        file: "powershell.exe",
        args: ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(toast(title, body), "utf16le").toString("base64")],
      };
  }
}

/** The text travels as base64, so nothing in it can run as PowerShell. */
function toast(title: string, body: string): string {
  const text = (value: string) =>
    `[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(value, "utf8").toString("base64")}'))`;
  return `
$ErrorActionPreference = 'Stop'
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)
$nodes = $xml.GetElementsByTagName('text')
$null = $nodes.Item(0).AppendChild($xml.CreateTextNode(${text(title)}))
$null = $nodes.Item(1).AppendChild($xml.CreateTextNode(${text(body)}))
$app = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show([Windows.UI.Notifications.ToastNotification]::new($xml))
`;
}

export function showDesktop(target: DesktopTarget, title: string, body: string): Promise<void> {
  const { file, args } = notificationCommand(target, title, body);
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 15_000, windowsHide: true }, (error) => (error ? reject(error) : resolve()));
  });
}
