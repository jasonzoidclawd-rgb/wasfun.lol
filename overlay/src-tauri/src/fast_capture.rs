//! A region of the screen as pixels, copied with GDI straight from the desktop.
//!
//! The capture crate asks the system for the monitor's position and size,
//! several calls each, before every capture; looking at the screen a few dozen
//! times a second spends more time on those questions than on the copy. The
//! caller already knows where the monitor is, so this only copies.

use image::RgbaImage;
use windows::Win32::Foundation::HWND;
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDIBits,
    GetWindowDC, ReleaseDC, SelectObject, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, HBITMAP,
    HDC, SRCCOPY,
};
use windows::Win32::UI::WindowsAndMessaging::GetDesktopWindow;

/// The desktop's device context, released when dropped.
struct DesktopDc {
    window: HWND,
    dc: HDC,
}

impl Drop for DesktopDc {
    fn drop(&mut self) {
        // SAFETY: `dc` came from `GetWindowDC(window)` and is released once.
        unsafe {
            ReleaseDC(Some(self.window), self.dc);
        }
    }
}

struct MemoryDc(HDC);

impl Drop for MemoryDc {
    fn drop(&mut self) {
        // SAFETY: `CreateCompatibleDC` made it and it is deleted once.
        unsafe {
            let _ = DeleteDC(self.0);
        }
    }
}

struct Bitmap(HBITMAP);

impl Drop for Bitmap {
    fn drop(&mut self) {
        // SAFETY: `CreateCompatibleBitmap` made it, and by now it is not selected anywhere.
        unsafe {
            let _ = DeleteObject(self.0.into());
        }
    }
}

/// The `width` x `height` pixels at (`x`, `y`) in virtual-desktop coordinates
/// (physical pixels, as the monitor list reports them).
pub fn region(x: i32, y: i32, width: u32, height: u32) -> Result<RgbaImage, String> {
    if width == 0 || height == 0 || width > 16_384 || height > 16_384 {
        return Err(format!("Capture failed: bad region {width}x{height}"));
    }
    let (w, h) = (width as i32, height as i32);

    // SAFETY: plain GDI calls on handles made here, each released by its guard.
    unsafe {
        let window = GetDesktopWindow();
        let screen = DesktopDc {
            window,
            dc: GetWindowDC(Some(window)),
        };
        if screen.dc.is_invalid() {
            return Err("Capture failed: no desktop device context".to_string());
        }
        let memory = MemoryDc(CreateCompatibleDC(Some(screen.dc)));
        if memory.0.is_invalid() {
            return Err("Capture failed: no memory device context".to_string());
        }
        let bitmap = Bitmap(CreateCompatibleBitmap(screen.dc, w, h));
        if bitmap.0.is_invalid() {
            return Err("Capture failed: no bitmap".to_string());
        }

        let previous = SelectObject(memory.0, bitmap.0.into());
        let copied = BitBlt(memory.0, 0, 0, w, h, Some(screen.dc), x, y, SRCCOPY);
        // The bitmap must not be selected into a device context when it is read.
        SelectObject(memory.0, previous);
        copied.map_err(|error| format!("Capture failed: {error}"))?;

        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: w,
                // Negative: rows from the top down.
                biHeight: -h,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: 0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut pixels = vec![0u8; width as usize * height as usize * 4];
        let lines = GetDIBits(
            memory.0,
            bitmap.0,
            0,
            height,
            Some(pixels.as_mut_ptr().cast()),
            &mut info,
            DIB_RGB_COLORS,
        );
        if lines == 0 {
            return Err("Capture failed: could not read the pixels".to_string());
        }
        // GDI hands back blue, green, red, and no alpha.
        for pixel in pixels.chunks_exact_mut(4) {
            pixel.swap(0, 2);
            pixel[3] = 255;
        }
        RgbaImage::from_raw(width, height, pixels)
            .ok_or_else(|| "Capture failed: unexpected pixel buffer".to_string())
    }
}
