$ErrorActionPreference = "Stop"

Add-Type -AssemblyName System.Drawing

$repoRoot = Split-Path -Parent $PSScriptRoot
$srcPath = Join-Path $repoRoot "app\logo.png"
$outPath = Join-Path $PSScriptRoot "icon.ico"

if (-not (Test-Path $srcPath)) {
    throw "Source logo not found: $srcPath"
}

function New-ResizedBitmap {
    param(
        [System.Drawing.Image]$Source,
        [int]$Size
    )
    $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $gfx = [System.Drawing.Graphics]::FromImage($bmp)
    try {
        $gfx.Clear([System.Drawing.Color]::Transparent)
        $gfx.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $gfx.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $gfx.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $gfx.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
        $gfx.DrawImage($Source, 0, 0, $Size, $Size)
    } finally {
        $gfx.Dispose()
    }
    return $bmp
}

function Convert-BitmapToDibBytes {
    param([System.Drawing.Bitmap]$Bitmap)

    $w = $Bitmap.Width
    $h = $Bitmap.Height

    $ms = New-Object System.IO.MemoryStream
    $bw = New-Object System.IO.BinaryWriter($ms)

    # BITMAPINFOHEADER (40 bytes)
    $bw.Write([Int32]40)           # biSize
    $bw.Write([Int32]$w)           # biWidth
    $bw.Write([Int32]($h * 2))     # biHeight (XOR + AND)
    $bw.Write([UInt16]1)           # biPlanes
    $bw.Write([UInt16]32)          # biBitCount
    $bw.Write([Int32]0)            # biCompression (BI_RGB)
    $bw.Write([Int32]($w * $h * 4)) # biSizeImage
    $bw.Write([Int32]0)            # biXPelsPerMeter
    $bw.Write([Int32]0)            # biYPelsPerMeter
    $bw.Write([Int32]0)            # biClrUsed
    $bw.Write([Int32]0)            # biClrImportant

    $rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
    $bmpData = $Bitmap.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
        $stride = [Math]::Abs($bmpData.Stride)
        $raw = New-Object byte[] ($stride * $h)
        [System.Runtime.InteropServices.Marshal]::Copy($bmpData.Scan0, $raw, 0, $raw.Length)

        # Write bottom-up BGRA rows
        $rowBytes = $w * 4
        for ($y = $h - 1; $y -ge 0; $y--) {
            $bw.Write($raw, $y * $stride, $rowBytes)
        }
    } finally {
        $Bitmap.UnlockBits($bmpData)
    }

    # 1-bit AND mask (zeroed, each row padded to 4 bytes)
    $andRowBytes = [int]([Math]::Floor(($w + 31) / 32) * 4)
    $andMask = New-Object byte[] ($andRowBytes * $h)
    $bw.Write($andMask)

    $bw.Flush()
    [byte[]]$bytes = $ms.ToArray()
    $bw.Dispose()
    $ms.Dispose()
    return ,$bytes
}

function Convert-BitmapToPngBytes {
    param([System.Drawing.Bitmap]$Bitmap)

    $ms = New-Object System.IO.MemoryStream
    try {
        $Bitmap.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        [byte[]]$bytes = $ms.ToArray()
        return ,$bytes
    } finally {
        $ms.Dispose()
    }
}

$srcImage = [System.Drawing.Image]::FromFile($srcPath)
try {
    $entries = @()
    foreach ($size in @(16, 32, 48)) {
        $bmp = New-ResizedBitmap -Source $srcImage -Size $size
        try {
            $data = Convert-BitmapToDibBytes -Bitmap $bmp
            $entries += [PSCustomObject]@{ Size = $size; Data = $data }
        } finally {
            $bmp.Dispose()
        }
    }

    $bmp256 = New-ResizedBitmap -Source $srcImage -Size 256
    try {
        $data256 = Convert-BitmapToPngBytes -Bitmap $bmp256
        $entries += [PSCustomObject]@{ Size = 256; Data = $data256 }
    } finally {
        $bmp256.Dispose()
    }
} finally {
    $srcImage.Dispose()
}

$fs = [System.IO.File]::Open($outPath, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
$writer = New-Object System.IO.BinaryWriter($fs)
try {
    # ICONDIR header
    $writer.Write([UInt16]0)               # idReserved
    $writer.Write([UInt16]1)               # idType (1 = ICO)
    $writer.Write([UInt16]$entries.Count)  # idCount

    $offset = 6 + (16 * $entries.Count)
    foreach ($entry in $entries) {
        $dimByte = if ($entry.Size -ge 256) { [byte]0 } else { [byte]$entry.Size }
        $writer.Write($dimByte)                     # bWidth
        $writer.Write($dimByte)                     # bHeight
        $writer.Write([byte]0)                      # bColorCount
        $writer.Write([byte]0)                      # bReserved
        $writer.Write([UInt16]1)                    # wPlanes
        $writer.Write([UInt16]32)                   # wBitCount
        $writer.Write([UInt32]$entry.Data.Length)   # dwBytesInRes
        $writer.Write([UInt32]$offset)              # dwImageOffset
        $offset += $entry.Data.Length
    }

    foreach ($entry in $entries) {
        $writer.Write([byte[]]$entry.Data)
    }
} finally {
    $writer.Dispose()
    $fs.Dispose()
}

$info = Get-Item $outPath
Write-Host ("Generated {0} ({1} bytes)" -f $info.FullName, $info.Length)
