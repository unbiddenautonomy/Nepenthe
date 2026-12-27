/** Vite hands a file over as text when its name ends in `?raw`. */
declare module '*?raw' { const text: string; export default text; }

/** The WebGPU flags. TypeScript knows the interfaces and not yet these. */
declare const GPUBufferUsage: Record<'MAP_READ' | 'COPY_SRC' | 'COPY_DST' | 'UNIFORM' | 'STORAGE' | 'QUERY_RESOLVE', number>;
declare const GPUMapMode: Record<'READ' | 'WRITE', number>;
declare const GPUTextureUsage: Record<'RENDER_ATTACHMENT', number>;
