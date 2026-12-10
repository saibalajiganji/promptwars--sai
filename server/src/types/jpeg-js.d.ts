declare module 'jpeg-js' {
  export function decode(
    jpegData: Uint8Array | Buffer,
    opts?: { useTArray?: boolean; colorTransform?: boolean; formatAsRGBA?: boolean }
  ): { width: number; height: number; data: Uint8Array };
}
