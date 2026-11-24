import sharp from 'sharp';
import { fail } from './contracts.ts';

const MAX_BYTES = 2 * 1024 * 1024;
const LADDER: readonly (readonly [edge: number, quality: number])[] = [[1536, 88], [1280, 80], [1024, 72]];

/** Reference images travel inside JSON, so a bounded JPEG copy is produced; the stored asset itself is never rewritten. */
export async function referenceDataUrl(file: string, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    for (const [edge, quality] of LADDER) {
        signal?.throwIfAborted();
        const buffer = await sharp(file, { limitInputPixels: 50_000_000 }).rotate().flatten({ background: '#ffffff' }).resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true }).jpeg({ quality, mozjpeg: true }).toBuffer();
        if (buffer.length <= MAX_BYTES) return `data:image/jpeg;base64,${buffer.toString('base64')}`;
    }
    fail('MEDIA_LIMIT');
}
