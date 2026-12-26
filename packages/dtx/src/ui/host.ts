/** A page inside another site's page may not start a download, and has no address of its own to send to anyone. */
export const alone = ((): boolean => { try { return top === self || !!top?.location.href; } catch { return false; } })();
