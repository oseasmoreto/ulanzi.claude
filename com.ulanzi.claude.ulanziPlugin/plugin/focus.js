// Botão "Focar terminal": traz o Windows Terminal para a frente e, se souber o nome da sessão, seleciona a ABA dela
// (UI Automation: o WT titula cada aba com o session_name do Claude Code; CU_TAB = dicas separadas por '|').
import { spawn as nodeSpawn } from 'node:child_process';

// AppActivate costuma furar o bloqueio de foco do Windows; antes, restaura se estiver minimizada.
export const FOCUS_SCRIPT = `
$p = Get-Process WindowsTerminal -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { exit 2 }
$tabFound = $false
$hints = @("$env:CU_TAB".Split('|') | Where-Object { $_.Trim().Length -ge 2 })
if ($hints.Count -gt 0) {
  try {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $root = [Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
    $cond = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::ControlTypeProperty, [Windows.Automation.ControlType]::TabItem)
    $tabs = @($root.FindAll([Windows.Automation.TreeScope]::Descendants, $cond))
    foreach ($h in $hints) {
      $t = $tabs | Where-Object { $_.Current.Name.IndexOf($h, [StringComparison]::OrdinalIgnoreCase) -ge 0 } | Select-Object -First 1
      if ($t) { $t.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); $tabFound = $true; break }
    }
  } catch {}
}
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);'
if ([W.U]::IsIconic($p.MainWindowHandle)) { [void][W.U]::ShowWindow($p.MainWindowHandle, 9) }
if ((New-Object -ComObject WScript.Shell).AppActivate($p.Id)) { if ($hints.Count -gt 0 -and -not $tabFound) { exit 5 } else { exit 0 } } else { exit 3 }
`;

/**
 * @param tab dicas do nome da aba (nome da sessão, projeto…), na ordem de preferência
 * @returns Promise<{ok, code, tab}>  code: 0 ok | 5 janela focada mas aba não achada | 2 sem Windows Terminal | 3 foco recusado
 */
export function focusTerminal({ spawn = nodeSpawn, platform = process.platform, tab = [] } = {}) {
  return new Promise((resolve) => {
    if (platform !== 'win32') return resolve({ ok: false, code: -1 });
    let done = false; const end = (r) => { if (!done) { done = true; resolve(r); } };
    try {
      const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', FOCUS_SCRIPT], { windowsHide: true, stdio: 'ignore', env: { ...process.env, CU_TAB: tab.filter(Boolean).join('|') } });
      c.on('error', () => end({ ok: false, code: -2 }));
      c.on('exit', (code) => end({ ok: code === 0 || code === 5, code, tab: code === 0 && tab.length > 0 }));
      setTimeout(() => { try { c.kill(); } catch {} end({ ok: false, code: -3 }); }, 5000).unref?.();
    } catch { end({ ok: false, code: -2 }); }
  });
}
