# Gera trechos de fala com as vozes do Windows (Maria em português, Zira em inglês), 16 kHz mono 16 bits.
param([string]$Pasta)
Add-Type -AssemblyName System.Speech
function Falar($voz, $texto, $arq) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SelectVoice($voz)
  $fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
  $s.SetOutputToWaveFile($arq, $fmt); $s.Speak($texto); $s.Dispose()
}
Falar 'Microsoft Maria Desktop' 'Oi, preciso marcar uma reunião na clínica.' (Join-Path $Pasta 'pt1.wav')
Falar 'Microsoft Zira Desktop' 'Please send the quarterly invoice to marketing before Friday.' (Join-Path $Pasta 'en1.wav')
Falar 'Microsoft Maria Desktop' 'Obrigado, até logo.' (Join-Path $Pasta 'pt2.wav')
