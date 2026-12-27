// Recognises an image by its first bytes: a name can say anything.

// Brands of the ISO media files that hold a picture rather than a video.
const BRANDS = {heic: 'heic', heix: 'heic', heim: 'heic', heis: 'heic', mif1: 'heif', msf1: 'heif', avif: 'avif', avis: 'avif'};
const TYPES = {jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic',
    heif: 'image/heif', avif: 'image/avif'};

function extensionOf(content) {
    const text = (from, to) => content.toString('latin1', from, to);
    if (text(0, 3) === '\xff\xd8\xff') return 'jpg';
    if (text(0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
    if (['GIF87a', 'GIF89a'].includes(text(0, 6))) return 'gif';
    if (text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') return 'webp';
    if (text(4, 8) === 'ftyp' && Object.hasOwn(BRANDS, text(8, 12))) return BRANDS[text(8, 12)];
    return null;
}

// {extension, type}, or null for anything but an image that browsers show as one. SVG is not
// one of them: it can carry scripts.
function imageType(content) {
    const extension = extensionOf(content);
    return extension && {extension, type: TYPES[extension]};
}

module.exports = {imageType};
