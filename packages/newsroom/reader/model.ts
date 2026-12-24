/**
 * The one embedding model, shared with Search by meaning. The head and the room vectors are made with exactly this
 * file, so a change here means running train-reader again, and a test fails until that is done.
 */
export const MODEL = {
  name: 'Xenova/all-MiniLM-L6-v2',
  revision: '751bff37182d3f1213fa05d7196b954e230abad9',
  dtype: 'q8',
  /** Shown before the download starts. */
  bytes: 22_972_370,
  licence: 'Apache-2.0',
  size: 384,
} as const;
