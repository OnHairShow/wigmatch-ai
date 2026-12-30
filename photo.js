export const IMAGE_LIMITS = Object.freeze({
  maxBytes: 20 * 1024 * 1024,
  maxPixels: 40_000_000,
  maxEdge: 1600,
  minEdge: 160,
});

export function validatePhotoFile(file) {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) {
    throw new Error("Choose a non-empty JPG, PNG or WebP image.");
  }
  if (file.size > IMAGE_LIMITS.maxBytes) {
    throw new Error("This file is over 20 MB. Export a smaller JPG, PNG or WebP image.");
  }
  if (file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type.toLowerCase())) {
    throw new Error("Use a JPG, PNG or WebP image. For HEIC photos, export to JPG first.");
  }
}

export function getResizeDimensions(width, height) {
  if (![width, height].every((value) => Number.isInteger(value) && value > 0)) {
    throw new Error("The image has invalid dimensions.");
  }
  if (width * height > IMAGE_LIMITS.maxPixels) {
    throw new Error("This photo is over 40 megapixels. Export a smaller image and try again.");
  }
  if (Math.min(width, height) < IMAGE_LIMITS.minEdge) {
    throw new Error("This photo is too small. Use an image at least 160 pixels on each side.");
  }
  const scale = Math.min(1, IMAGE_LIMITS.maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// Best-effort header preflight avoids decoding obviously oversized common images.
// Never trust a filename/MIME alone; also validate the actual decoded dimensions.
export function getEncodedPhotoDimensions(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (offset, value) => [...value].every((character, index) => bytes[offset + index] === character.charCodeAt(0));
  if (bytes.length >= 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte) && text(12, "IHDR")) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 3 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      while (bytes[offset] === 0xff) offset += 1;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > bytes.length) break;
      const length = view.getUint16(offset);
      if (length < 2 || offset + length > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 8) {
        return { width: view.getUint16(offset + 5), height: view.getUint16(offset + 3) };
      }
      offset += length;
    }
  }
  if (bytes.length >= 25 && text(0, "RIFF") && text(8, "WEBP")) {
    if (bytes.length >= 30 && text(12, "VP8X")) {
      const uint24 = (offset) => bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
      return { width: uint24(24) + 1, height: uint24(27) + 1 };
    }
    if (text(12, "VP8L") && bytes[20] === 0x2f) {
      return {
        width: ((bytes[21] | (bytes[22] << 8)) & 0x3fff) + 1,
        height: (((bytes[22] >> 6) | (bytes[23] << 2) | (bytes[24] << 10)) & 0x3fff) + 1,
      };
    }
    if (bytes.length >= 30 && text(12, "VP8 ") && bytes[23] === 0x9d && bytes[24] === 1 && bytes[25] === 0x2a) {
      return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    }
  }
  return null; // Unusual/truncated headers are left to the browser's image decoder.
}

export async function preparePhoto(file, decode = globalThis.createImageBitmap) {
  validatePhotoFile(file);
  if (typeof decode !== "function") {
    throw new Error("This browser cannot decode photos locally. Try an up-to-date browser or use manual selection.");
  }
  if (typeof file.slice === "function") {
    let header;
    try {
      header = await file.slice(0, 1_048_576).arrayBuffer();
    } catch {
      throw new Error("Could not read this photo locally. Try another image or use manual selection.");
    }
    const encoded = getEncodedPhotoDimensions(header);
    if (encoded) getResizeDimensions(encoded.width, encoded.height);
  }
  let original;
  try {
    original = await decode(file);
  } catch {
    throw new Error("Could not read this image. Try a JPG, PNG or WebP photo, or use manual selection.");
  }
  try {
    const size = getResizeDimensions(original.width, original.height);
    if (size.width === original.width && size.height === original.height) return original;
    return await decode(original, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: "high" });
  } catch (error) {
    original.close();
    original = null;
    throw error;
  } finally {
    if (original && Math.max(original.width, original.height) > IMAGE_LIMITS.maxEdge) original.close();
  }
}
