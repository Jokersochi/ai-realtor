[CmdletBinding()]
param(
  [string]$ExecutablePath = "C:\Program Files\Obsidian\Obsidian.exe",
  [string]$Vault,
  [string]$File
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Start-ObsidianProcess {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Target,
    [Parameter(Mandatory = $true)]
    [string]$WorkingDirectory,
    [string]$Argument
  )

  $startInfo = [System.Diagnostics.ProcessStartInfo]::new()
  $startInfo.FileName = $Target
  $startInfo.WorkingDirectory = $WorkingDirectory
  $startInfo.UseShellExecute = $false

  if (-not [string]::IsNullOrWhiteSpace($Argument)) {
    $startInfo.ArgumentList.Add($Argument)
  }

  $process = [System.Diagnostics.Process]::Start($startInfo)

  if ($null -eq $process) {
    throw "Failed to launch Obsidian target: $Target"
  }
}

if (-not (Test-Path -LiteralPath $ExecutablePath -PathType Leaf)) {
  throw "Obsidian executable not found: $ExecutablePath"
}

$workingDirectory = [System.IO.Path]::GetDirectoryName($ExecutablePath)

if ([string]::IsNullOrWhiteSpace($Vault) -and [string]::IsNullOrWhiteSpace($File)) {
  Start-ObsidianProcess -Target $ExecutablePath -WorkingDirectory $workingDirectory
  return
}

if ([string]::IsNullOrWhiteSpace($Vault)) {
  throw "Pass -Vault when opening a specific Obsidian note."
}

$vaultPart = [Uri]::EscapeDataString($Vault)
$uri = "obsidian://open?vault=$vaultPart"

if (-not [string]::IsNullOrWhiteSpace($File)) {
  $filePart = [Uri]::EscapeDataString($File)
  $uri = "$uri&file=$filePart"
}

Start-ObsidianProcess -Target $ExecutablePath -WorkingDirectory $workingDirectory -Argument $uri
