# Janela de teste própria: caixa de texto + barra de menus. Simula Alt+1 (segurar) e registra o que aconteceu.
param([string]$Saida, [string]$FocoArq, [int]$Segura = 600, [int]$Espera = 2500, [switch]$SoAlt, [switch]$AltAntes, [ValidateSet('segurar','travado','dois-toques','cancelar')][string]$Roteiro = 'segurar', [int]$Gravar = 5000, [string]$Plano = '', [string]$AlvoArq = '', [int]$OciosoMs = 1500, [int]$OciosoMax = 20000)
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class W32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool f);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool f);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, uint d, UIntPtr e);
  public static void Trazer(IntPtr h) {
    mouse_event(1, 0, 0, 0, UIntPtr.Zero); // movimento nulo do mouse: o Windows passa a aceitar o pedido de foco
    uint fg = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero); uint eu = GetCurrentThreadId();
    AttachThreadInput(eu, fg, true); BringWindowToTop(h); SetForegroundWindow(h); AttachThreadInput(eu, fg, false);
    if (GetForegroundWindow() != h) SwitchToThisWindow(h, true);
  }
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out PT p);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(PT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LII p);
  [DllImport("kernel32.dll")] public static extern uint GetTickCount();
  [StructLayout(LayoutKind.Sequential)] public struct PT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct LII { public uint cbSize; public uint dwTime; }
  public static uint OciosoMs() { LII l = new LII(); l.cbSize = (uint)Marshal.SizeOf(typeof(LII)); GetLastInputInfo(ref l); return GetTickCount() - l.dwTime; }
  public static uint PidDaJanelaEm(int x, int y) { PT p = new PT(); p.X = x; p.Y = y; IntPtr h = GetAncestor(WindowFromPoint(p), 2); uint pid; GetWindowThreadProcessId(h, out pid); return pid; }
}
"@
[void][W32]::SetProcessDPIAware()
# Cortesia com quem está usando o computador: espera ficar parado por um instante antes de pedir o foco (no máximo $OciosoMax ms).
$esperaIni = [Diagnostics.Stopwatch]::StartNew()
while ([W32]::OciosoMs() -lt $OciosoMs -and $esperaIni.ElapsedMilliseconds -lt $OciosoMax) { Start-Sleep -Milliseconds 200 }
$form = New-Object System.Windows.Forms.Form
$form.Text = 'MarcType - janela de teste'; $form.Width = 520; $form.Height = 260; $form.StartPosition = 'CenterScreen'; $form.TopMost = $true
$menu = New-Object System.Windows.Forms.MenuStrip
$null = $menu.Items.Add('&Arquivo')
$form.MainMenuStrip = $menu; $form.Controls.Add($menu)
$box = New-Object System.Windows.Forms.TextBox
$box.Multiline = $true; $box.Dock = 'Fill'; $form.Controls.Add($box); $box.BringToFront()
$idiomaAntes = [Windows.Forms.InputLanguage]::CurrentInputLanguage.Culture.Name
$script:esperaFim = -1; $script:fechando = 0; $script:menus = 0; $script:abortou = ''; $script:cliques = @(); $script:ativ = 0; $script:desativ = 0; $script:abaixo = @{}; $script:fgLog = @(); $script:ultFg = [IntPtr]::Zero
$menu.add_MenuActivate({ $script:menus++ })
$form.add_Activated({ $script:ativ++; Set-Content -Path $FocoArq -Value '1' -NoNewline })
$form.add_Deactivate({ $script:desativ++; Set-Content -Path $FocoArq -Value '0' -NoNewline })
$emFoco = { [W32]::GetForegroundWindow() -eq $form.Handle }
$tecla = { param($vk, $sobe) if ($sobe) { $script:abaixo.Remove([int]$vk) } else { $script:abaixo[[int]$vk] = $true }; [W32]::keybd_event([byte]$vk, 0, $(if ($sobe) { 2 } else { 0 }), [UIntPtr]::Zero) }
$soltarTudo = { foreach ($k in @($script:abaixo.Keys)) { & $tecla $k $true } }
# agenda: tempo (ms) e ação. Cada ação com tecla confere antes se a janela está em foco.
$ag = @(
  @{ t = 0;   a = 'alt-baixo' }, @{ t = 40; a = 'um-baixo' }, @{ t = 140; a = 'um-baixo' }, @{ t = 240; a = 'um-baixo' },
  @{ t = $Segura; a = 'um-cima' }, @{ t = $Segura + 60; a = 'alt-cima' },
  @{ t = $Segura + 300; a = 'fim' }
)
function Toque($t) { @(@{ t = $t; a = 'alt-baixo' }, @{ t = $t + 40; a = 'um-baixo' }, @{ t = $t + 140; a = 'um-cima' }, @{ t = $t + 200; a = 'alt-cima' }) }
if ($Roteiro -eq 'travado') { $ag = @(Toque 0) + @(Toque 400) + @(Toque (600 + $Gravar)) + @(@{ t = 600 + $Gravar + 300; a = 'fim' }) }
if ($Roteiro -eq 'dois-toques') { $ag = @(Toque 0) + @(Toque 400) + @(@{ t = 1500; a = 'fim' }) }
if ($Roteiro -eq 'cancelar') { $ag = @(Toque 0) + @(Toque 400) + @(@{ t = 1500; a = 'esc' }, @{ t = 1900; a = 'fim' }) }
if ($AltAntes) { $ag = @(@{ t = 0; a = 'alt-baixo' }, @{ t = 40; a = 'um-baixo' }, @{ t = 140; a = 'um-baixo' }, @{ t = 240; a = 'um-baixo' }, @{ t = $Segura; a = 'alt-cima' }, @{ t = $Segura + 60; a = 'um-cima' }, @{ t = $Segura + $Espera; a = 'fim' }) }
if ($SoAlt) { $ag = @(@{ t = 0; a = 'alt-baixo' }, @{ t = 150; a = 'alt-cima' }, @{ t = 700; a = 'fim' }) }
if ($Plano) { $planoJson = Get-Content $Plano -Raw | ConvertFrom-Json; $ag = @(foreach ($x in $planoJson) { @{ t = [int]$x.t; a = [string]$x.a } }) }
$i = 0; $sw = [Diagnostics.Stopwatch]::StartNew(); $pronto = $false
$timer = New-Object System.Windows.Forms.Timer; $timer.Interval = 15
$timer.add_Tick({ try {
  $fg = [W32]::GetForegroundWindow()
  if ($fg -ne $script:ultFg) { $script:ultFg = $fg; $script:fgLog += , @{ ms = $sw.ElapsedMilliseconds; eu = ($fg -eq $form.Handle); quem = $(if ($fg -eq $form.Handle) { 'janela de teste' } else { 'outro programa' }) } }
  if (-not $script:pronto) {
    if (& $emFoco) { $script:pronto = $true; $script:sw.Restart() } 
    elseif ($script:sw.ElapsedMilliseconds -gt 10000) { $script:abortou = 'sem-foco-inicial'; $form.Close() }
    else { [W32]::Trazer($form.Handle) }
    return
  }
  if ($script:esperaFim -ge 0 -and ($box.TextLength -gt 0 -or $sw.ElapsedMilliseconds - $script:esperaFim -gt $Espera)) {
    if (-not $script:fechando) { $script:fechando = $sw.ElapsedMilliseconds }
    if ($sw.ElapsedMilliseconds - $script:fechando -gt 700) { $form.Close(); return }
  }
  while ($script:i -lt $ag.Count -and $sw.ElapsedMilliseconds -ge $ag[$script:i].t) {
    $a = $ag[$script:i].a; $script:i++
    if ($a -eq 'fim') { $script:esperaFim = $sw.ElapsedMilliseconds; continue }
    if ($script:abortou) { continue }
    if (-not (& $emFoco)) { & $soltarTudo; $script:abortou = "sem-foco em $a; em foco: outro programa"; continue }
    switch ($a) {
      'alt-baixo' { & $tecla 0x12 $false }
      'um-baixo'  { & $tecla 0x31 $false }
      'um-cima'   { & $tecla 0x31 $true }
      'alt-cima'  { & $tecla 0x12 $true }
      'esc'       { & $tecla 0x1B $false; & $tecla 0x1B $true }
      'shift-baixo' { & $tecla 0x10 $false }
      'shift-cima'  { & $tecla 0x10 $true }
      'clicar' {
        # Clique de verdade na barrinha. Só clica se o ponto for mesmo uma janela do MarcType (pid conferido) e a janela de teste estiver em foco.
        $c = @{ feito = $false; motivo = ''; focoMantido = $false; ativacoes = 0 }
        $alvo = $null
        for ($n = 0; $n -lt 40 -and -not $alvo; $n++) { if ($AlvoArq -and (Test-Path $AlvoArq)) { try { $alvo = Get-Content $AlvoArq -Raw | ConvertFrom-Json } catch {} } if (-not $alvo) { Start-Sleep -Milliseconds 100 } }
        if (-not $alvo) { $c.motivo = 'sem-alvo' }
        else {
          $fgAntes = [W32]::GetForegroundWindow(); $ativ0 = $script:ativ; $desat0 = $script:desativ
          $orig = New-Object W32+PT; [void][W32]::GetCursorPos([ref]$orig)
          [void][W32]::SetCursorPos([int]$alvo.x, [int]$alvo.y); Start-Sleep -Milliseconds 250
          $pidSob = [W32]::PidDaJanelaEm([int]$alvo.x, [int]$alvo.y)
          if ($pidSob -eq [int]$alvo.pid) {
            [W32]::mouse_event(1, 1, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 120; [W32]::mouse_event(1, -1, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 200
            [W32]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [W32]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
            Start-Sleep -Milliseconds 300; [W32]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [W32]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
            $c.feito = $true; Start-Sleep -Milliseconds 400
          } else { $c.motivo = "pid-diferente $pidSob" }
          [void][W32]::SetCursorPos($orig.X, $orig.Y)
          $c.focoMantido = ([W32]::GetForegroundWindow() -eq $fgAntes) -and ($script:desativ -eq $desat0)
          $c.ativacoes = $script:ativ - $ativ0
        }
        $script:cliques += $c
      }
    }
  }
} catch { Add-Content -Path ($Saida + '.err') -Value ($_ | Out-String) } })
$form.add_Shown({ $form.Activate(); $box.Focus(); $timer.Start() })
$form.add_FormClosed({
  $timer.Stop(); & $soltarTudo
  @{ texto = $box.Text; menus = $script:menus; abortou = $script:abortou; cliques = @($script:cliques); ativacoes = $script:ativ; desativacoes = $script:desativ; focoLog = @($script:fgLog); idiomaAntes = $idiomaAntes; idiomaDepois = [Windows.Forms.InputLanguage]::CurrentInputLanguage.Culture.Name } | ConvertTo-Json -Compress -Depth 4 | Set-Content -Path $Saida -Encoding UTF8
})
[void]$form.ShowDialog()
