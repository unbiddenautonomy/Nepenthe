/** Puts a project, a visitor or an email address into a line. The browser uses it too, so it stands alone. */
export const say = (text: string, names: Record<string, string>) => text.replace(/\{(\w+)\}/g, (all, k: string) => names[k] ?? all);
