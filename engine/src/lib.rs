use core::panic;
use std::collections::HashSet;

use fast_image_resize::{PixelType, Resizer, images::Image};
use rayon::prelude::*;
use serde::Serialize;
use wasm_bindgen::prelude::*;

pub use wasm_bindgen_rayon::init_thread_pool;

macro_rules! console_log {
    ($($t:tt)*) => {
        web_sys::console::log_1(&wasm_bindgen::JsValue::from_str(&format!($($t)*)))
    };
}

// Install panic hook (to rais error to browser console)
#[wasm_bindgen(start)]
pub fn start() {
    #[cfg(feature = "console_error_panic_hook")]
    console_error_panic_hook::set_once();
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QrHit {
    pub image_index: usize,
    pub page: usize,
    pub content: String,
}

fn target_dimensions(width: u32, height: u32, max_dimension: u32) -> (u32, u32) {
    let longest = width.max(height);

    if max_dimension == 0 || longest <= max_dimension {
        return (width, height);
    }

    let scale = max_dimension as f64 / longest as f64;
    let new_w = ((width as f64) * scale).round() as u32;
    let new_h = ((height as f64) * scale).round() as u32;
    (new_w.max(1), new_h.max(1))
}

fn downscale_luma(
    luma: Vec<u8>,
    src_w: u32,
    src_h: u32,
    dst_w: u32,
    dst_h: u32,
    resizer: &mut Resizer,
) -> Result<Vec<u8>, String> {
    let src = Image::from_vec_u8(src_w, src_h, luma, PixelType::U8)
        .map_err(|e| format!("Invalid source image buffer: {e}"))?;
    let mut dst = Image::new(dst_w, dst_h, PixelType::U8);

    resizer
        .resize(&src, &mut dst, None)
        .map_err(|e| format!("resize failed: {e}"))?;

    Ok(dst.into_vec())
}

// scan single, and output the first result it found
fn scan_single(
    luma: Vec<u8>,
    width: u32,
    height: u32,
    try_harder: bool,
) -> Option<rxing::RXingResult> {
    let mut hints = rxing::DecodeHints {
        TryHarder: Some(try_harder),
        PossibleFormats: Some(HashSet::from([rxing::BarcodeFormat::QR_CODE])),
        ..Default::default()
    };

    match rxing::helpers::detect_in_luma_with_hints(
        luma,
        width,
        height,
        Some(rxing::BarcodeFormat::QR_CODE),
        &mut hints,
    ) {
        Ok(results) => Some(results),
        Err(_) => None,
    }
}

#[wasm_bindgen]
pub fn scan_qr_batch(
    luma: &[u8],
    widths: &[u32],
    heights: &[u32],
    max_dimension: u32,
    try_harder: Option<bool>,
) -> Result<JsValue, String> {
    assert_eq!(
        widths.len(),
        heights.len(),
        "the number of width and the length must be the same"
    );

    let try_harder = try_harder.unwrap_or(false);
    let image_count = widths.len();

    console_log!(
        "[qr] scan_qr_batch: {} image(s), {} luma bytes, max_dimension={}, try_harder={}",
        image_count,
        luma.len(),
        max_dimension,
        try_harder
    );

    let sum_luma_calculated: usize = widths
        .iter()
        .zip(heights.iter())
        .map(|(&w, &h)| w as usize * h as usize)
        .sum();
    assert_eq!(
        sum_luma_calculated,
        luma.len(),
        "luma length does not match sum of width * height"
    );

    // Precompute the byte offset of each image inside the flat `luma` buffer
    let mut offsets = Vec::with_capacity(image_count);
    let mut offset = 0usize;
    for image_index in 0..image_count {
        let src_w = widths[image_index];
        let src_h = heights[image_index];
        assert_ne!(src_w, 0, "width can't be 0. there is some broken images");
        assert_ne!(src_h, 0, "height can't be 0. there is some broken images");
        offsets.push(offset);
        offset += src_w as usize * src_h as usize;
    }

    // Scan every image in parallel.
    let mut hits: Vec<QrHit> = (0..image_count)
        .into_par_iter()
        .filter_map(|image_index| {
            let src_w = widths[image_index];
            let src_h = heights[image_index];
            let len = src_w as usize * src_h as usize;
            let start = offsets[image_index];
            let slice = &luma[start..start + len];

            let (dst_w, dst_h) = target_dimensions(src_w, src_h, max_dimension);

            let scan_luma = if dst_w == src_w && dst_h == src_h {
                slice.to_vec()
            } else {
                let mut resizer = Resizer::new();

                match downscale_luma(slice.to_vec(), src_w, src_h, dst_w, dst_h, &mut resizer) {
                    Ok(resized) => resized,
                    Err(_) => panic!("Error resizing images in the process. exiting..."),
                }
            };

            let (scan_w, scan_h) = if scan_luma.len() == (dst_w as usize * dst_h as usize) {
                (dst_w, dst_h)
            } else {
                (src_w, src_h)
            };

            scan_single(scan_luma, scan_w, scan_h, try_harder).map(|results| QrHit {
                image_index,
                page: image_index + 1,
                content: results.getText().to_owned(),
            })
        })
        .collect();
    hits.shrink_to_fit();

    console_log!("[qr] scan_qr_batch: {} total hit(s)", hits.len());
    serde_wasm_bindgen::to_value(&hits).map_err(|e| e.to_string())
}
