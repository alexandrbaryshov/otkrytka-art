import 'express-serve-static-core';

declare module 'express-serve-static-core' {
  interface Request {
    /** SHA-256 digest of the browser's opaque author credential. */
    owner: string;
  }
}

