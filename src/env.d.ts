declare const __APP_VERSION__: string;
declare module 'exifr/dist/lite.esm.mjs' { const exifr: { parse(f: Blob, o?: object): Promise<Record<string, unknown> & { DateTimeOriginal?: Date; latitude?: number; longitude?: number } | undefined> }; export default exifr; }
