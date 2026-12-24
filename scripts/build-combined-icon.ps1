param(
  [string]$SourcePath = "C:\Users\undig\.gemini\antigravity\brain\37c3b21c-dd74-4cc3-a51d-44dbe0046a35\gsmart_flash_icon_fullframe_1798148388952.jpg"
)

Add-Type -AssemblyName System.Drawing

$src = [System.Drawing.Bitmap]::FromFile($SourcePath)
$w = $src.Width
$h = $src.Height

# 1. Detect tight bounding box of non-white badge
$minX = $w; $minY = $h; $maxX = 0; $maxY = 0
for ($y = 0; $y -lt $h; $y++) {
  for ($x = 0; $x -lt $w; $x++) {
    $c = $src.GetPixel($x, $y)
    if ($c.R -lt 240 -or $c.G -lt 240 -or $c.B -lt 240) {
      if ($x -lt $minX) { $minX = $x }
      if ($y -lt $minY) { $minY = $y }
      if ($x -gt $maxX) { $maxX = $x }
      if ($y -gt $maxY) { $maxY = $y }
    }
  }
}

$cropW = $maxX - $minX + 1
$cropH = $maxY - $minY + 1
$side = [Math]::Max($cropW, $cropH)
$cx = [int](($minX + $maxX) / 2)
$cy = [int](($minY + $maxY) / 2)
$startX = [Math]::Max(0, $cx - [int]($side / 2))
$startY = [Math]::Max(0, $cy - [int]($side / 2))
if ($startX + $side -gt $w) { $startX = $w - $side }
if ($startY + $side -gt $h) { $startY = $h - $side }

# 2. Crop to square ARGB bitmap and apply clean rounded-rect alpha mask so outer corners are 100% transparent
$cropped = New-Object System.Drawing.Bitmap($side, $side, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($cropped)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
$g.Clear([System.Drawing.Color]::Transparent)

# Build rounded-rectangle clip matching the badge corner radius (~21% of side)
$radius = [float]($side * 0.215)
$diam = $radius * 2
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$path.AddArc(0, 0, $diam, $diam, 180, 90)
$path.AddArc($side - $diam, 0, $diam, $diam, 270, 90)
$path.AddArc($side - $diam, $side - $diam, $diam, $diam, 0, 90)
$path.AddArc(0, $side - $diam, $diam, $diam, 90, 90)
$path.CloseFigure()

$g.SetClip($path)
$destRect = New-Object System.Drawing.Rectangle(0, 0, $side, $side)
$srcRect = New-Object System.Drawing.Rectangle($startX, $startY, $side, $side)
$g.DrawImage($src, $destRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
$g.Dispose()
$src.Dispose()

function Resize-PngBytes([System.Drawing.Bitmap]$bmp, [int]$targetSize) {
  $out = New-Object System.Drawing.Bitmap($targetSize, $targetSize, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $gr = [System.Drawing.Graphics]::FromImage($out)
  $gr.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $gr.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $gr.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $gr.Clear([System.Drawing.Color]::Transparent)
  $gr.DrawImage($bmp, 0, 0, $targetSize, $targetSize)
  $gr.Dispose()
  $ms = New-Object System.IO.MemoryStream
  $out.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $out.Dispose()
  return ,([byte[]]$ms.ToArray())
}

# 3. Save assets/icon.png (512x512) and src/renderer/assets/icon.png (256x256)
$root = Split-Path -Parent $PSScriptRoot
New-Item -ItemType Directory -Force -Path (Join-Path $root "assets") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $root "build") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $root "src\renderer\assets") | Out-Null

$png512 = Resize-PngBytes $cropped 512
[System.IO.File]::WriteAllBytes((Join-Path $root "assets\icon.png"), $png512)

$png256 = Resize-PngBytes $cropped 256
[System.IO.File]::WriteAllBytes((Join-Path $root "src\renderer\assets\icon.png"), $png256)

# 4. Pack multi-size Windows ICO (16, 32, 48, 64, 128, 256)
$sizes = @(16, 32, 48, 64, 128, 256)
$frames = @()
foreach ($s in $sizes) {
  $frames += @{ size = $s; bytes = (Resize-PngBytes $cropped $s) }
}
$cropped.Dispose()

$icoStream = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($icoStream)
$bw.Write([UInt16]0)             # reserved
$bw.Write([UInt16]1)             # ICO type
$bw.Write([UInt16]$frames.Count) # image count

$offset = 6 + ($frames.Count * 16)
foreach ($f in $frames) {
  $dim = if ($f.size -ge 256) { [byte]0 } else { [byte]$f.size }
  $bw.Write($dim)
  $bw.Write($dim)
  $bw.Write([byte]0)             # palette
  $bw.Write([byte]0)             # reserved
  $bw.Write([UInt16]1)           # color planes
  $bw.Write([UInt16]32)          # bits per pixel
  $bw.Write([UInt32]$f.bytes.Length)
  $bw.Write([UInt32]$offset)
  $offset += $f.bytes.Length
}
foreach ($f in $frames) {
  [byte[]]$data = $f.bytes
  $bw.Write($data)
}
$bw.Flush()
$icoBytes = $icoStream.ToArray()
[System.IO.File]::WriteAllBytes((Join-Path $root "build\icon.ico"), $icoBytes)
$bw.Dispose()

# Validate the generated ICO with .NET System.Drawing.Icon
$checkIco = New-Object System.Drawing.Icon((Join-Path $root "build\icon.ico"))
$icoSize = $checkIco.Size
$checkIco.Dispose()
Write-Output "Generated valid build/icon.ico ($($icoBytes.Length) bytes, validated icon frame $($icoSize.Width)x$($icoSize.Height))."
