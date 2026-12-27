// Image upload to the operator's own S3 (or S3 compatible) bucket. Disabled without S3_BUCKET.
const {randomUUID} = require('crypto');
const fs = require('fs').promises;
const {koaBody} = require('koa-body');
const {S3Client} = require('@aws-sdk/client-s3');
const {Upload} = require('@aws-sdk/lib-storage');
const {unreadableBody} = require('./http');
const {UnavailableError, ValidationError} = require('./errors');
const {imageType} = require('./image_type');
const {isEnabled} = require('./features');

const MAX_FILE_SIZE = 10 * 1024 * 1024;

// Reads a multipart body into ctx.request.files for as long as the request lasts. Use it
// after authentication: nothing else in the application accepts files.
async function receiveFiles(ctx, next) {
    const written = [];
    const parse = koaBody({multipart: true, json: false, urlencoded: false, text: false, onError: unreadableBody, formidable: {
        maxFileSize: MAX_FILE_SIZE,
        onFileBegin: (name, file) => written.push(file.filepath),
    }});
    try {
        await parse(ctx, next);
    } finally {
        await Promise.all(written.map((path) => fs.rm(path, {force: true})));
    }
}

async function uploadFile(file) {
    if (!isEnabled('file_uploads')) {
        throw new UnavailableError('File uploads are not configured on this server');
    }
    const content = await fs.readFile(file.filepath);
    // The type decides how a browser treats the file, so neither it nor the name is the client's word.
    const image = imageType(content);
    if (!image) throw new ValidationError('Please choose an image (JPEG, PNG, GIF, WebP, HEIC or AVIF)');

    // Credentials come from the standard AWS environment variables or instance role.
    const client = new S3Client({
        region: process.env.S3_REGION || process.env.AWS_REGION || 'us-east-1',
        followRegionRedirects: true,
        // S3 compatible services do not all know the checksums that the SDK adds by default.
        requestChecksumCalculation: 'WHEN_REQUIRED',
        ...(process.env.S3_ENDPOINT ? {endpoint: process.env.S3_ENDPOINT, forcePathStyle: true} : {}),
    });
    try {
        return await new Upload({client, params: {
            Bucket: process.env.S3_BUCKET,
            Key: `${randomUUID()}.${image.extension}`,
            Body: content,
            ContentType: image.type,
        }}).done();
    } finally {
        client.destroy();
    }
}

module.exports = {
    receiveFiles,
    uploadFile,
};
