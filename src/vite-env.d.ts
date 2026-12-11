declare module '*.md?raw' {
  const content: string;
  export default content;
}

// Vite's import.meta.glob (subset used by this project) — tsconfig sets
// "types": [], so vite/client's ambient declaration is not loaded.
interface ImportMeta {
  glob(
    pattern: string,
    options: { eager: true; query?: string; import?: string },
  ): Record<string, unknown>;
}
