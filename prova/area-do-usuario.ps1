# Guarda e devolve a área de transferência de quem está usando o computador (texto, HTML, imagem, lista de arquivos).
# Nunca imprime o conteúdo. Uso: powershell -STA -File area-do-usuario.ps1 -Acao guardar|devolver|descartar -Pasta <pasta> [-Aceitar <texto>]
# "devolver" só devolve se a área ainda tiver o que o TESTE deixou (um dos textos de -Aceitar, separados por |); se o usuário
# copiou outra coisa no meio do teste, não sobrescreve.
param([ValidateSet('guardar','devolver','descartar')][string]$Acao, [string]$Pasta, [string]$Aceitar = '')
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$meta = Join-Path $Pasta 'meta.json'
function Tentar($bloco) { for ($i = 0; $i -lt 10; $i++) { try { return (& $bloco) } catch { Start-Sleep -Milliseconds 100 } } return $null }
if ($Acao -eq 'guardar') {
  New-Item -ItemType Directory -Force -Path $Pasta | Out-Null
  $d = Tentar { [Windows.Forms.Clipboard]::GetDataObject() }
  $m = @{ texto = $false; html = $false; imagem = $false; arquivos = $false; vazio = $true }
  if ($d) {
    if ($d.GetDataPresent([Windows.Forms.DataFormats]::UnicodeText)) { [IO.File]::WriteAllText((Join-Path $Pasta 'texto.txt'), [string]$d.GetData([Windows.Forms.DataFormats]::UnicodeText), [Text.UTF8Encoding]::new($false)); $m.texto = $true; $m.vazio = $false }
    if ($d.GetDataPresent([Windows.Forms.DataFormats]::Html)) { [IO.File]::WriteAllText((Join-Path $Pasta 'html.txt'), [string]$d.GetData([Windows.Forms.DataFormats]::Html), [Text.UTF8Encoding]::new($false)); $m.html = $true; $m.vazio = $false }
    if ($d.GetDataPresent([Windows.Forms.DataFormats]::Bitmap)) { $img = $d.GetData([Windows.Forms.DataFormats]::Bitmap); if ($img) { $img.Save((Join-Path $Pasta 'imagem.png'), [Drawing.Imaging.ImageFormat]::Png); $m.imagem = $true; $m.vazio = $false } }
    if ($d.GetDataPresent([Windows.Forms.DataFormats]::FileDrop)) { [IO.File]::WriteAllLines((Join-Path $Pasta 'arquivos.txt'), [string[]]$d.GetData([Windows.Forms.DataFormats]::FileDrop)); $m.arquivos = $true; $m.vazio = $false }
  }
  $m | ConvertTo-Json -Compress | Set-Content $meta
  Write-Output ('guardado: ' + ($m.GetEnumerator() | Where-Object { $_.Value -eq $true -and $_.Key -ne 'vazio' } | ForEach-Object { $_.Key }) -join ',')
  exit 0
}
if (-not (Test-Path $meta)) { Write-Output 'nada guardado'; exit 0 }
if ($Acao -eq 'devolver') {
  $atual = Tentar { if ([Windows.Forms.Clipboard]::ContainsText()) { [Windows.Forms.Clipboard]::GetText() } else { '' } }
  $filesAtual = Tentar { [Windows.Forms.Clipboard]::ContainsFileDropList() }
  $aceitos = @($Aceitar -split '\|' | Where-Object { $_ })
  $podeDevolver = ($aceitos -contains $atual) -or ($atual -eq '' -and -not $filesAtual -and -not [Windows.Forms.Clipboard]::ContainsImage())
  if (-not $podeDevolver) { Write-Output 'NAO devolvido: a área mudou por fora do teste'; exit 0 }
  $m = Get-Content $meta -Raw | ConvertFrom-Json
  if ($m.vazio) { Tentar { [Windows.Forms.Clipboard]::Clear() } | Out-Null }
  else {
    $o = New-Object Windows.Forms.DataObject
    if ($m.texto) { $o.SetText([IO.File]::ReadAllText((Join-Path $Pasta 'texto.txt')), [Windows.Forms.TextDataFormat]::UnicodeText) }
    if ($m.html) { $o.SetText([IO.File]::ReadAllText((Join-Path $Pasta 'html.txt')), [Windows.Forms.TextDataFormat]::Html) }
    if ($m.imagem) { $img = [Drawing.Image]::FromFile((Join-Path $Pasta 'imagem.png')); $o.SetImage($img) }
    if ($m.arquivos) { $l = New-Object Collections.Specialized.StringCollection; foreach ($a in [IO.File]::ReadAllLines((Join-Path $Pasta 'arquivos.txt'))) { [void]$l.Add($a) }; $o.SetFileDropList($l) }
    Tentar { [Windows.Forms.Clipboard]::SetDataObject($o, $true) } | Out-Null
  }
  Write-Output 'devolvido'
}
# descartar (e depois de devolver): apaga a cópia guardada
Remove-Item -Recurse -Force $Pasta -ErrorAction SilentlyContinue
